import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import type { PulseEvent, PulseKind } from "@/lib/pulse";
import { isHot, KIND_COLOR } from "@/lib/pulse";

type Props = {
  events: PulseEvent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

type Ring = number[][];
type GeoFeature = {
  properties?: { ADMIN?: string; NAME?: string };
  geometry?: { type?: string; coordinates?: Ring[] | Ring[][] };
};

function token(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "\u0026amp;")
    .replaceAll("<", "\u0026lt;")
    .replaceAll(">", "\u0026gt;")
    .replaceAll('"', "\u0026quot;")
    .replaceAll("'", "\u0026#39;");
}

function inside(lng: number, lat: number, ring: Ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0000001) + xi;
    if (crosses) hit = !hit;
  }
  return hit;
}

function withAlpha(hex: string, alpha: number) {
  const raw = hex.replace("#", "").trim();
  const full = raw.length === 3 ? raw.split("").map((part) => part + part).join("") : raw;
  const value = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(value)) return `rgba(7, 9, 12, ${alpha})`;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function covers(feature: GeoFeature, event: PulseEvent) {
  const geometry = feature.geometry;
  if (!geometry?.coordinates) return false;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates as Ring[]] : geometry.type === "MultiPolygon" ? (geometry.coordinates as Ring[][]) : [];
  for (const polygon of polygons) {
    const outer = polygon[0];
    if (!outer || !inside(event.lng, event.lat, outer)) continue;
    let hole = false;
    for (let index = 1; index < polygon.length; index += 1) {
      if (inside(event.lng, event.lat, polygon[index])) hole = true;
    }
    if (!hole) return true;
  }
  return false;
}

export default function GlobeCanvas({ events, selectedId, onSelect }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const eventsRef = useRef(events);
  const didInit = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [countries, setCountries] = useState<GeoFeature[]>([]);
  const [hoverName, setHoverName] = useState("");
  const [colors, setColors] = useState({
    primary: "#3ddec8",
    accent: "#e6b15a",
    muted: "#8d9aab",
    surface: "#12181f",
    fg: "#e7eef4",
    border: "#243040",
    bg: "#07090c",
  });

  eventsRef.current = events;
  const selected = events.find((event) => event.id === selectedId) ?? null;

  useEffect(() => {
    setColors({
      primary: token("--color-primary", "#3ddec8"),
      accent: token("--color-accent", "#e6b15a"),
      muted: token("--color-muted", "#8d9aab"),
      surface: token("--color-surface", "#12181f"),
      fg: token("--color-fg", "#e7eef4"),
      border: token("--color-border", "#243040"),
      bg: token("--color-bg", "#07090c"),
    });
  }, []);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson", {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.features) setCountries(data.features as GeoFeature[]);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const globe = globeRef.current;
    if (!globe || didInit.current || size.width < 20) return;
    didInit.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const controls = globe.controls();
    controls.autoRotate = !reduce;
    controls.autoRotateSpeed = 0.22;
    controls.enableDamping = true;
    globe.pointOfView({ lat: 16, lng: 18, altitude: 2.15 });
    globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  }, [size.width, size.height]);

  useEffect(() => {
    const globe = globeRef.current;
    const event = eventsRef.current.find((item) => item.id === selectedId);
    if (!globe || !event) return;
    globe.controls().autoRotate = false;
    globe.pointOfView({ lat: event.lat, lng: event.lng, altitude: 1.35 }, 1000);
  }, [selectedId]);

  useEffect(() => {
    const onVis = () => {
      const controls = globeRef.current?.controls();
      if (!controls) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const selectedNow = eventsRef.current.some((event) => event.id === selectedId);
      controls.autoRotate = !document.hidden && !reduce && !selectedNow;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [selectedId]);

  const lit = useMemo(() => {
    const names = new Set<string>();
    if (!countries.length || !events.length) return names;
    for (const feature of countries) {
      const name = feature.properties?.ADMIN || feature.properties?.NAME || "";
      if (!name) continue;
      if (events.some((event) => covers(feature, event))) names.add(name);
    }
    return names;
  }, [countries, events]);

  const rings = useMemo(() => {
    const hot = events.filter((event) => isHot(event)).slice(0, 18);
    if (selected && !hot.some((event) => event.id === selected.id)) return [selected, ...hot].slice(0, 18);
    return hot;
  }, [events, selected]);

  const colorFor = (event: PulseEvent) => {
    if (event.id === selectedId) return colors.fg;
    return KIND_COLOR[event.kind];
  };

  const lift: Record<PulseKind, number> = {
    seismic: 0.012,
    storm: 0.02,
    wildfire: 0.016,
    volcano: 0.028,
    flood: 0.014,
    other: 0.01,
  };

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full"
      onPointerDown={() => {
        const controls = globeRef.current?.controls();
        if (controls) controls.autoRotate = false;
      }}
    >
      {size.width > 20 && size.height > 20 ? (
        <Globe
          ref={globeRef}
          width={size.width}
          height={size.height}
          backgroundColor="rgba(0,0,0,0)"
          globeImageUrl="https://unpkg.com/three-globe/example/img/earth-dark.jpg"
          bumpImageUrl="https://unpkg.com/three-globe/example/img/earth-topology.png"
          atmosphereColor={colors.primary}
          atmosphereAltitude={0.22}
          showGraticules
          polygonsData={countries}
          polygonAltitude={(feature: object) => {
            const name = (feature as GeoFeature).properties?.ADMIN || "";
            return name === hoverName ? 0.012 : 0.005;
          }}
          polygonCapColor={(feature: object) => {
            const name = (feature as GeoFeature).properties?.ADMIN || (feature as GeoFeature).properties?.NAME || "";
            if (name === hoverName) return withAlpha(colors.primary, 0.28);
            if (lit.has(name)) return withAlpha(colors.accent, 0.18);
            return withAlpha(colors.bg, 0.34);
          }}
          polygonSideColor={() => withAlpha(colors.primary, 0.08)}
          polygonStrokeColor={() => colors.primary}
          onPolygonHover={(feature: object | null) => {
            const name = (feature as GeoFeature | null)?.properties?.ADMIN || "";
            setHoverName(name);
          }}
          onPolygonClick={(feature: object) => {
            const geo = feature as GeoFeature;
            const match = events.find((event) => covers(geo, event));
            if (match) onSelect(match.id);
          }}
          pointsData={events}
          pointLat="lat"
          pointLng="lng"
          pointColor={(point) => colorFor(point as PulseEvent)}
          pointAltitude={(point) => lift[(point as PulseEvent).kind]}
          pointRadius={(point) => {
            const event = point as PulseEvent;
            const base = 0.22 + Math.min(event.severity, 8) * 0.055;
            return event.id === selectedId ? base + 0.22 : base;
          }}
          pointResolution={14}
          pointLabel={(point) => {
            const event = point as PulseEvent;
            return `<div style="font-family:IBM Plex Sans,sans-serif;background:${colors.surface};color:${colors.fg};border:1px solid ${colors.border};padding:8px 10px;border-radius:10px;max-width:240px"><div style="font-size:13px;line-height:1.4">${escapeHtml(event.title)}</div><div style="margin-top:4px;font-size:12px;color:${colors.muted}">${escapeHtml(event.place)}</div></div>`;
          }}
          onPointClick={(point) => onSelect((point as PulseEvent).id)}
          labelsData={selected ? [selected] : []}
          labelLat="lat"
          labelLng="lng"
          labelText={(point) => {
            const title = (point as PulseEvent).title;
            return title.length > 42 ? `${title.slice(0, 40)}…` : title;
          }}
          labelSize={0.45}
          labelDotRadius={0.28}
          labelColor={() => colors.fg}
          labelAltitude={0.045}
          labelResolution={2}
          ringsData={rings}
          ringLat="lat"
          ringLng="lng"
          ringColor={(ring: object) => colorFor(ring as PulseEvent)}
          ringMaxRadius={(ring: object) => 1.4 + (ring as PulseEvent).severity * 0.22}
          ringPropagationSpeed={1.2}
          ringRepeatPeriod={1800}
        />
      ) : null}
      {hoverName ? (
        <p className="pointer-events-none absolute bottom-4 left-4 rounded-lg border border-border bg-bg/85 px-3 py-2 text-xs text-fg backdrop-blur">
          {hoverName}
        </p>
      ) : null}
    </div>
  );
}
