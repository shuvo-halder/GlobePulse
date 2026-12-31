import type { NewsEvent } from "./data";

export type ThreatRow = {
  id: string;
  title: string;
  description: string;
  event_type: string;
  category: string;
  severity: string;
  confidence: number;
  occurred_at: string | null;
  latitude: number | null;
  longitude: number | null;
  country: string;
  location_details: string;
};

export type FeedState = "loading" | "live" | "empty" | "offline";

export function toEvent(row: ThreatRow): NewsEvent | null {
  if (row.latitude == null || row.longitude == null) return null;
  const severity = (row.severity || "").toLowerCase();
  const hot = severity === "high" || severity === "critical" || severity === "severe" || (row.confidence || 0) >= 70;
  const label = (row.country || "??").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "??";
  return {
    id: row.id,
    title: row.title,
    summary: row.description || row.location_details || row.country || "No summary",
    country: row.country || row.location_details || "Unknown",
    countryCode: label,
    lat: row.latitude,
    lng: row.longitude,
    sentiment: hot ? "negative" : "neutral",
    score: Math.max(0.2, Math.min(1, (row.confidence || 40) / 100)),
    topic: row.event_type || row.category || "event",
    timestamp: row.occurred_at || new Date(0).toISOString(),
  };
}

export async function loadThreats(query = ""): Promise<NewsEvent[]> {
  const params = new URLSearchParams({ limit: "80" });
  if (query.trim()) params.set("query", query.trim());
  const response = await fetch(`/api/v1/threats?${params.toString()}`);
  if (!response.ok) throw new Error(`news-service ${response.status}`);
  const body = (await response.json()) as { data?: ThreatRow[] };
  return (body.data ?? []).map(toEvent).filter((event): event is NewsEvent => event !== null);
}
