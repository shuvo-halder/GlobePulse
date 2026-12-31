import { createServerFn } from "@tanstack/react-start";
import type { PulseFeed, SourceHealth } from "@/lib/pulse";
import { sourceState } from "@/lib/pulse";
import {
  fromEonet,
  fromGdacs,
  fromNhc,
  fromSmithsonian,
  fromUsgs,
  fromUsgsVolcanoes,
  gdacsUrl,
  mergePulse,
} from "@/lib/pulse-sources";

const WEEK = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
const DAY = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson";
const EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=80";
const NHC = "https://www.nhc.noaa.gov/CurrentStorms.json";
const USGS_VOLC = "https://volcanoes.usgs.gov/vsc/api/volcanoApi/elevated";
const SMITHSONIAN = "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml";

let cache: { at: number; feed: PulseFeed } | null = null;
const sitreps = new Map<string, string>();
let lastSitrepAt = 0;

async function readJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { accept: "application/json", "user-agent": "GlobePulse/1.0" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function readXml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { accept: "application/xml,text/xml", "user-agent": "GlobePulse/1.0" },
    });
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    return new TextDecoder("iso-8859-1").decode(bytes);
  } catch {
    return null;
  }
}

export const getPulseFeed = createServerFn({ method: "GET" }).handler(async (): Promise<PulseFeed> => {
  if (cache && Date.now() - cache.at < 120_000) return cache.feed;

  const [week, day, eonet, gdacs, nhc, volcanoes, bulletin] = await Promise.all([
    readJson(WEEK),
    readJson(DAY),
    readJson(EONET),
    readJson(gdacsUrl()),
    readJson(NHC),
    readJson(USGS_VOLC),
    readXml(SMITHSONIAN),
  ]);

  const seismic = new Map<string, ReturnType<typeof fromUsgs>[number]>();
  for (const event of [...fromUsgs(week, 4.5), ...fromUsgs(day, 4.2)]) {
    seismic.set(event.id, event);
  }
  const usgsEvents = [...seismic.values()];
  const nasaEvents = fromEonet(eonet);
  const noaaEvents = fromNhc(nhc);
  const volcanoEvents = fromUsgsVolcanoes(Array.isArray(volcanoes) ? volcanoes : []);
  const bulletinEvents = fromSmithsonian(bulletin);
  const gdacsEvents = fromGdacs(gdacs);
  const events = mergePulse([usgsEvents, nasaEvents, noaaEvents, volcanoEvents, bulletinEvents, gdacsEvents]);
  const sources: SourceHealth[] = [
    { id: "usgs", label: "USGS", state: sourceState(week != null || day != null, usgsEvents.length) },
    { id: "nasa", label: "NASA", state: sourceState(eonet != null, nasaEvents.length) },
    { id: "noaa", label: "NOAA", state: sourceState(nhc != null, noaaEvents.length) },
    { id: "volcano", label: "USGS Volcano", state: sourceState(Array.isArray(volcanoes), volcanoEvents.length) },
    { id: "smithsonian", label: "Smithsonian", state: sourceState(bulletin != null, bulletinEvents.length) },
    { id: "gdacs", label: "GDACS", state: sourceState(gdacs != null, gdacsEvents.length) },
  ];
  const down = sources.filter((source) => source.state === "down").length;
  const feed: PulseFeed =
    events.length === 0 && down === sources.length
      ? { ok: false, events: [], fetchedAt: new Date().toISOString(), error: "Sensors are unreachable right now.", sources }
      : { ok: true, events, fetchedAt: new Date().toISOString(), partial: down > 0, sources };

  cache = { at: Date.now(), feed };
  return feed;
});

export const draftSitrep = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const lines = (input as { lines?: unknown })?.lines;
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new Error("No signals to brief");
    }
    return {
      lines: lines.map((line) => String(line).slice(0, 180)).slice(0, 12),
    };
  })
  .handler(async ({ data }) => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false as const, error: "AI briefing is not available in this environment." };

    const key = data.lines.join("\n");
    const cached = sitreps.get(key);
    if (cached) return { ok: true as const, text: cached };

    if (Date.now() - lastSitrepAt < 8_000) {
      return { ok: false as const, error: "Wait a few seconds before another sitrep." };
    }
    lastSitrepAt = Date.now();

    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 220,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You write a four-sentence situational brief for a geospatial desk. Use only the signals given. Prefer events from the last 48 hours over long-running volcanoes. Do not invent casualties, politics, or places. Plain prose, no markdown, no bullets, no preamble.",
          },
          {
            role: "user",
            content: `Sentence 1: the single most important signal. Sentence 2: the seismic picture. Sentence 3: storms, fire, volcanoes, or floods worth attention. Sentence 4: what a watcher should verify next.\n\nSignals:\n${data.lines.map((line, i) => `${i + 1}. ${line}`).join("\n")}`,
          },
        ],
      }),
    });

    if (!res.ok) return { ok: false as const, error: `Briefing failed (${res.status}).` };
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = body.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return { ok: false as const, error: "Briefing came back empty." };
    if (sitreps.size > 12) sitreps.clear();
    sitreps.set(key, text);
    return { ok: true as const, text };
  });