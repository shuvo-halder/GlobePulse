import type { PulseEvent, PulseKind } from "./pulse.ts";
import { rankScore } from "./pulse.ts";

const DAY = 24 * 60 * 60 * 1000;

const NEAR: Record<PulseKind, number> = {
  seismic: 2.2,
  storm: 3,
  wildfire: 1.2,
  volcano: 0.55,
  flood: 1.2,
  other: 1,
};

export function finitePair(lng: unknown, lat: unknown) {
  const lo = Number(lng);
  const la = Number(lat);
  if (!Number.isFinite(lo) || !Number.isFinite(la)) return null;
  if (Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  if (la === 0 && lo === 0) return null;
  return { lat: la, lng: lo };
}

export function pointFromGeometry(coordinates: unknown, type?: string) {
  if (type === "Point" && Array.isArray(coordinates)) {
    return finitePair(coordinates[0], coordinates[1]);
  }
  const ring =
    type === "Polygon" && Array.isArray(coordinates)
      ? coordinates[0]
      : type === "LineString"
        ? coordinates
        : null;
  if (!Array.isArray(ring)) return null;
  let lat = 0;
  let lng = 0;
  let n = 0;
  for (const pair of ring) {
    if (!Array.isArray(pair)) continue;
    const hit = finitePair(pair[0], pair[1]);
    if (!hit) continue;
    lat += hit.lat;
    lng += hit.lng;
    n += 1;
  }
  if (!n) return null;
  return { lat: lat / n, lng: lng / n };
}

export function gdacsUrl(now = Date.now()) {
  const to = new Date(now).toISOString().slice(0, 10);
  const from = new Date(now - 14 * DAY).toISOString().slice(0, 10);
  return `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,WF,EQ&alertlevel=green;orange;red&fromDate=${from}&toDate=${to}&limit=80`;
}

function asUtc(iso: string) {
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(iso)) return new Date(iso);
  return new Date(`${iso}Z`);
}

function recent(iso: string | undefined, now: number, days: number) {
  if (!iso) return false;
  const stamp = asUtc(iso).getTime();
  if (Number.isNaN(stamp)) return false;
  const age = now - stamp;
  return age >= -6 * 60 * 60 * 1000 && age <= days * DAY;
}

function alertScore(level: string | undefined, fallback: number) {
  const name = (level ?? "").toLowerCase();
  if (name === "red") return 8.2;
  if (name === "orange") return 6.6;
  return fallback;
}

function hectares(text?: string) {
  const match = text?.match(/([\d,.]+)\s*ha\b/i);
  if (!match) return null;
  const value = Number(match[1].replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

type UsgsFeed = {
  features?: Array<{
    id: string;
    properties?: {
      mag?: number | null;
      place?: string | null;
      time?: number;
      url?: string;
      title?: string;
      tsunami?: number;
    };
    geometry?: { coordinates?: number[] } | null;
  }>;
};

export function fromUsgs(raw: unknown, floor: number): PulseEvent[] {
  const feed = raw as UsgsFeed;
  const out: PulseEvent[] = [];
  for (const feature of feed?.features ?? []) {
    const mag = feature.properties?.mag;
    const coords = feature.geometry?.coordinates;
    if (mag == null || mag < floor || !Array.isArray(coords)) continue;
    const hit = finitePair(coords[0], coords[1]);
    const time = feature.properties?.time;
    if (!hit || !time) continue;
    const place = feature.properties?.place || "Unknown place";
    const depth = Number(coords[2]);
    const tsunami = feature.properties?.tsunami === 1;
    out.push({
      id: `usgs-${feature.id}`,
      title: feature.properties?.title || `M ${mag.toFixed(1)} — ${place}`,
      place,
      kind: "seismic",
      lat: hit.lat,
      lng: hit.lng,
      severity: Math.round(mag * 10) / 10,
      time: new Date(time).toISOString(),
      source: "USGS",
      url: feature.properties?.url || "https://earthquake.usgs.gov/earthquakes/map/",
      detail: `${mag.toFixed(1)} magnitude${Number.isFinite(depth) ? ` · ${Math.round(depth)} km deep` : ""}${tsunami ? " · tsunami flag" : ""}`,
    });
  }
  return out;
}

type EonetFeed = {
  events?: Array<{
    id: string;
    title?: string;
    description?: string | null;
    link?: string;
    categories?: Array<{ id?: string; title?: string }>;
    geometry?: Array<{
      date?: string;
      type?: string;
      coordinates?: unknown;
      magnitudeValue?: number | null;
      magnitudeUnit?: string | null;
    }>;
  }>;
};

function kindOf(categoryId: string | undefined): PulseKind | "skip" {
  switch (categoryId) {
    case "wildfires":
      return "wildfire";
    case "severeStorms":
      return "storm";
    case "volcanoes":
      return "volcano";
    case "floods":
    case "seaLakeIce":
      return "flood";
    case "earthquakes":
      return "skip";
    default:
      return categoryId ? "other" : "skip";
  }
}

function hazardSeverity(kind: PulseKind, value?: number | null, unit?: string | null) {
  if (kind === "volcano") return 7;
  if (kind === "wildfire") {
    const acres = unit?.toLowerCase().includes("acre") ? (value ?? 0) : (value ?? 0) * 247;
    if (acres >= 10_000) return 7.5;
    if (acres >= 1_000) return 6;
    if (acres >= 100) return 4.5;
    return 3.6;
  }
  if (kind === "storm" || kind === "flood") return 5.6;
  return 4;
}

export function fromEonet(raw: unknown): PulseEvent[] {
  const feed = raw as EonetFeed;
  const out: PulseEvent[] = [];
  for (const event of feed?.events ?? []) {
    const category = event.categories?.[0];
    const kind = kindOf(category?.id);
    if (kind === "skip") continue;
    if (kind === "wildfire" && /^prescribed fire/i.test(event.title ?? "")) continue;
    const geometries = [...(event.geometry ?? [])].sort((a, b) => {
      return new Date(b.date ?? 0).getTime() - new Date(a.date ?? 0).getTime();
    });
    const latest = geometries[0];
    if (!latest?.date) continue;
    const hit = pointFromGeometry(latest.coordinates, latest.type);
    const when = new Date(latest.date);
    if (!hit || Number.isNaN(when.getTime())) continue;
    const unitNote =
      latest.magnitudeValue != null
        ? `${latest.magnitudeValue} ${latest.magnitudeUnit ?? ""}`.trim()
        : category?.title || kind;
    out.push({
      id: `eonet-${event.id}`,
      title: event.title || category?.title || "Open hazard",
      place: category?.title || "NASA EONET",
      kind,
      lat: hit.lat,
      lng: hit.lng,
      severity: hazardSeverity(kind, latest.magnitudeValue, latest.magnitudeUnit),
      time: when.toISOString(),
      source: "NASA EONET",
      url: event.link || "https://eonet.gsfc.nasa.gov/",
      detail: event.description?.trim() || unitNote,
    });
  }
  return out;
}

const GDACS_KIND: Record<string, PulseKind> = {
  EQ: "seismic",
  TC: "storm",
  FL: "flood",
  VO: "volcano",
  WF: "wildfire",
};

type GdacsFeed = {
  features?: Array<{
    geometry?: { type?: string; coordinates?: unknown };
    properties?: {
      eventtype?: string;
      eventid?: number;
      name?: string;
      alertlevel?: string;
      country?: string;
      fromdate?: string;
      severitydata?: { severity?: number; severitytext?: string };
      url?: { report?: string };
    };
  }>;
};

export function fromGdacs(raw: unknown, now = Date.now()): PulseEvent[] {
  const feed = raw as GdacsFeed;
  const out: PulseEvent[] = [];
  for (const feature of feed?.features ?? []) {
    const props = feature.properties;
    const kind = GDACS_KIND[props?.eventtype ?? ""];
    if (!kind || !props || !recent(props.fromdate, now, 14)) continue;
    const hit = pointFromGeometry(feature.geometry?.coordinates, feature.geometry?.type);
    if (!hit) continue;
    const text = props.severitydata?.severitytext?.trim() || "";
    const mag = props.severitydata?.severity;
    let severity = alertScore(props.alertlevel, kind === "wildfire" ? 4.4 : 4.8);
    if (kind === "seismic" && mag != null && mag > 0) severity = Math.round(mag * 10) / 10;
    if (kind === "wildfire") {
      const level = (props.alertlevel ?? "").toLowerCase();
      const area = hectares(text);
      const elevated = level === "red" || level === "orange";
      if (!elevated && (area == null || area < 10_000)) continue;
      if (area != null && area >= 10_000) severity = Math.max(severity, 6.4);
    }
    if (kind === "seismic" && severity < 5.5) continue;
    const name = (props.name || text || "GDACS alert").replace(/\s+/g, " ").trim();
    out.push({
      id: `gdacs-${props.eventtype}-${props.eventid}`,
      title: name,
      place: props.country || "GDACS",
      kind,
      lat: hit.lat,
      lng: hit.lng,
      severity,
      time: asUtc(props.fromdate!).toISOString(),
      source: "GDACS",
      url: props.url?.report || "https://www.gdacs.org/",
      detail: [props.alertlevel, text].filter(Boolean).join(" · "),
    });
  }
  return out;
}

type NhcStorm = {
  id?: string;
  name?: string;
  classification?: string;
  intensity?: string | number;
  pressure?: string | number;
  latitude?: string | number;
  longitude?: string | number;
  latitudeNumeric?: number;
  longitudeNumeric?: number;
  movementSpeed?: number;
  lastUpdate?: string;
  publicAdvisory?: { url?: string };
};

const STORM_CLASS: Record<string, string> = {
  HU: "Hurricane",
  TS: "Tropical storm",
  TD: "Tropical depression",
  STS: "Subtropical storm",
  SS: "Subtropical storm",
  PTC: "Potential tropical cyclone",
  STD: "Subtropical depression",
  EX: "Post-tropical cyclone",
  DB: "Disturbance",
  LO: "Low",
  WV: "Tropical wave",
};

function hemisphere(raw: unknown, westSouth: boolean) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*([NSEW])?$/i);
  if (!match) return null;
  let value = Number(match[1]);
  const side = match[2]?.toUpperCase();
  if (side === "S" || side === "W") value = -Math.abs(value);
  else if (side === "N" || side === "E") value = Math.abs(value);
  else if (westSouth && value > 0) value = -value;
  return value;
}

export function fromNhc(raw: unknown): PulseEvent[] {
  const feed = raw as { activeStorms?: NhcStorm[]; storms?: NhcStorm[] };
  const storms = feed?.activeStorms ?? feed?.storms ?? [];
  const out: PulseEvent[] = [];
  for (const storm of storms) {
    const lat = Number.isFinite(storm.latitudeNumeric) ? storm.latitudeNumeric : hemisphere(storm.latitude, false);
    const lng = Number.isFinite(storm.longitudeNumeric) ? storm.longitudeNumeric : hemisphere(storm.longitude, true);
    const hit = finitePair(lng, lat);
    const when = storm.lastUpdate ? new Date(storm.lastUpdate) : null;
    if (!hit || !when || Number.isNaN(when.getTime()) || !storm.id) continue;
    const knots = Number(storm.intensity);
    const className = STORM_CLASS[storm.classification ?? ""] || "Tropical cyclone";
    let severity = Number.isFinite(knots) ? Math.min(9, Math.max(4.2, knots / 12)) : 5.4;
    if (storm.classification === "HU") severity = Math.max(severity, 7.2);
    const name = storm.name && storm.name !== "Unnamed" ? storm.name : storm.id.toUpperCase();
    out.push({
      id: `nhc-${storm.id}`,
      title: `${className} ${name}`,
      place: "NOAA National Hurricane Center",
      kind: "storm",
      lat: hit.lat,
      lng: hit.lng,
      severity: Math.round(severity * 10) / 10,
      time: when.toISOString(),
      source: "NOAA NHC",
      url: storm.publicAdvisory?.url || "https://www.nhc.noaa.gov/",
      detail: [
        Number.isFinite(knots) ? `${knots} kt` : "",
        storm.pressure ? `${storm.pressure} mb` : "",
        storm.movementSpeed != null ? `moving ${storm.movementSpeed} kt` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return out;
}

type UsgsVolcano = {
  noticeId?: string;
  vName?: string;
  lat?: number;
  long?: number;
  noticeSynopsis?: string;
  alertLevel?: string;
  colorCode?: string;
  sentUtc?: string;
  noticeUrl?: string;
};

function volcanoScore(color?: string, level?: string) {
  const code = (color || level || "").toUpperCase();
  if (code.includes("RED") || code === "WARNING") return 8.4;
  if (code.includes("ORANGE") || code === "WATCH") return 7.3;
  if (code.includes("YELLOW") || code === "ADVISORY") return 6.2;
  return 4.6;
}

function parseStamp(raw?: string) {
  if (!raw) return null;
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  const zoned = /Z$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const when = new Date(zoned);
  return Number.isNaN(when.getTime()) ? null : when.toISOString();
}

export function fromUsgsVolcanoes(raw: unknown): PulseEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: PulseEvent[] = [];
  for (const item of raw as UsgsVolcano[]) {
    const hit = finitePair(item.long, item.lat);
    const time = parseStamp(item.sentUtc);
    if (!hit || !time || !item.vName) continue;
    out.push({
      id: `usgs-volc-${item.noticeId || item.vName}`,
      title: `${item.vName} ${item.colorCode || item.alertLevel || "alert"}`.trim(),
      place: item.vName,
      kind: "volcano",
      lat: hit.lat,
      lng: hit.lng,
      severity: volcanoScore(item.colorCode, item.alertLevel),
      time,
      source: "USGS Volcano",
      url: item.noticeUrl || "https://volcanoes.usgs.gov/",
      detail: (item.noticeSynopsis || `${item.alertLevel || ""} ${item.colorCode || ""}`).replace(/\s+/g, " ").trim(),
    });
  }
  return out;
}

function xmlText(block: string, tag: string) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  if (!match) return "";
  return match[1]
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, '"')
    .replace(/&#39;|'/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function fromSmithsonian(xml: string | null): PulseEvent[] {
  if (!xml) return [];
  const out: PulseEvent[] = [];
  for (const chunk of xml.split(/<item[\s>]/i).slice(1)) {
    const block = chunk.split(/<\/item>/i)[0] ?? "";
    const title = xmlText(block, "title");
    const point = xmlText(block, "georss:point") || xmlText(block, "point");
    const [lat, lng] = point.split(/\s+/);
    const hit = finitePair(lng, lat);
    const pub = xmlText(block, "pubDate");
    const when = pub ? new Date(pub) : null;
    if (!hit || !title || !when || Number.isNaN(when.getTime())) continue;
    const guid = xmlText(block, "guid");
    const place = title.match(/\(([^)]+)\)/)?.[1] || "Smithsonian / USGS";
    const unrest = /new unrest/i.test(title);
    const summary = xmlText(block, "description").slice(0, 280);
    out.push({
      id: `si-${guid || title}`.slice(0, 120),
      title: (title.split(" - ")[0] || title).replace(/\s*\([^)]*\)\s*$/, "").trim() || title,
      place,
      kind: "volcano",
      lat: hit.lat,
      lng: hit.lng,
      severity: unrest ? 7.2 : 6.2,
      time: when.toISOString(),
      source: "Smithsonian GVP",
      url: guid.startsWith("http") ? guid : "https://volcano.si.edu/reports_weekly.cfm",
      detail: summary || title,
    });
  }
  return out;
}

function close(a: PulseEvent, b: PulseEvent, deg: number) {
  const dLat = Math.abs(a.lat - b.lat);
  let dLng = Math.abs(a.lng - b.lng);
  if (dLng > 180) dLng = 360 - dLng;
  return dLat <= deg && dLng <= deg;
}

function cap(events: PulseEvent[], now: number) {
  const limits: Record<PulseKind, number> = {
    seismic: 70,
    wildfire: 24,
    storm: 16,
    volcano: 30,
    flood: 16,
    other: 12,
  };
  const grouped = new Map<PulseKind, PulseEvent[]>();
  for (const event of events) {
    const list = grouped.get(event.kind) ?? [];
    list.push(event);
    grouped.set(event.kind, list);
  }
  const kept: PulseEvent[] = [];
  const byRank = (a: PulseEvent, b: PulseEvent) => rankScore(b, now) - rankScore(a, now) || +new Date(b.time) - +new Date(a.time);
  for (const [kind, list] of grouped) {
    list.sort(byRank);
    kept.push(...list.slice(0, limits[kind]));
  }
  kept.sort(byRank);
  return kept;
}

export function mergePulse(groups: PulseEvent[][], now = Date.now()) {
  const merged: PulseEvent[] = [];
  for (const group of groups) {
    for (const event of group) {
      const deg = NEAR[event.kind];
      if (merged.some((have) => have.kind === event.kind && close(have, event, deg))) continue;
      merged.push(event);
    }
  }
  return cap(merged, now);
}
