export type PulseKind = "seismic" | "storm" | "wildfire" | "volcano" | "flood" | "other";

export type PulseEvent = {
  id: string;
  title: string;
  place: string;
  kind: PulseKind;
  lat: number;
  lng: number;
  severity: number;
  time: string;
  source: string;
  url: string;
  detail: string;
};

export type SourceState = "ok" | "empty" | "down";

export type SourceHealth = {
  id: string;
  label: string;
  state: SourceState;
};

export type PulseFeed =
  | { ok: true; events: PulseEvent[]; fetchedAt: string; partial: boolean; sources: SourceHealth[] }
  | { ok: false; events: PulseEvent[]; fetchedAt: string; error: string; sources: SourceHealth[] };

export function sourceState(reachable: boolean, count: number): SourceState {
  if (!reachable) return "down";
  return count > 0 ? "ok" : "empty";
}

export const KIND_LABEL: Record<PulseKind, string> = {
  seismic: "Quake",
  storm: "Storm",
  wildfire: "Fire",
  volcano: "Volcano",
  flood: "Flood",
  other: "Other",
};

export const KIND_COLOR: Record<PulseKind, string> = {
  seismic: "#3ddec8",
  storm: "#7aa2ff",
  wildfire: "#e07a4a",
  volcano: "#e6b15a",
  flood: "#5ec8d8",
  other: "#8d9aab",
};

export const FILTERS: Array<{ id: "all" | PulseKind | "saved"; label: string }> = [
  { id: "all", label: "All" },
  { id: "seismic", label: "Quake" },
  { id: "storm", label: "Storm" },
  { id: "wildfire", label: "Fire" },
  { id: "volcano", label: "Volcano" },
  { id: "flood", label: "Flood" },
  { id: "saved", label: "Saved" },
];

export function rankScore(event: PulseEvent, now = Date.now()) {
  const hours = (now - new Date(event.time).getTime()) / 3_600_000;
  let weight = 0.18;
  if (!Number.isFinite(hours) || hours < 0) weight = 1;
  else if (hours <= 6) weight = 1.45;
  else if (hours <= 24) weight = 1.15;
  else if (hours <= 48) weight = 0.95;
  else if (hours <= 72) weight = 0.7;
  else if (hours <= 24 * 7) weight = 0.4;
  return Math.round(event.severity * weight * 100) / 100;
}

export function pulseIndex(events: PulseEvent[], now = Date.now()) {
  const day = 24 * 60 * 60 * 1000;
  let score = 0;
  let volcano = 0;
  for (const event of events) {
    const age = now - new Date(event.time).getTime();
    if (age < 0 || age > day) continue;
    if (event.kind === "seismic") score += Math.max(0, event.severity - 4) * 9;
    else if (event.kind === "storm" || event.kind === "flood") {
      if (event.severity >= 8) score += 12;
      else if (event.severity >= 6.6) score += 8;
    } else if (event.kind === "wildfire") {
      if (event.severity >= 6.4) score += 6;
    } else if (event.kind === "volcano") volcano += event.severity >= 7 ? 8 : 4;
  }
  return Math.max(0, Math.min(100, Math.round(score + Math.min(24, volcano))));
}

export function posture(index: number) {
  if (index >= 76) return "Severe";
  if (index >= 51) return "Elevated";
  if (index >= 26) return "Watch";
  return "Quiet";
}

export function isHot(event: PulseEvent) {
  return event.severity >= 6 || event.kind === "volcano";
}
