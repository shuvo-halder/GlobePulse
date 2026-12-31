import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { Bookmark, Radio, RefreshCw, Search, Sparkles } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { draftSitrep, getPulseFeed } from "@/lib/pulse.functions";
import {
  FILTERS,
  KIND_COLOR,
  KIND_LABEL,
  isHot,
  posture,
  pulseIndex,
  type PulseEvent,
  type PulseKind,
  type SourceHealth,
} from "@/lib/pulse";

const WATCH_KEY = "globepulse.watch.v1";

type Pane = "map" | "feed" | "desk";
type FilterId = "all" | PulseKind | "saved";

function loadWatch() {
  try {
    const raw = JSON.parse(localStorage.getItem(WATCH_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function briefLines(events: PulseEvent[]) {
  return events.slice(0, 8).map(
    (event) =>
      `${KIND_LABEL[event.kind]} sev ${event.severity.toFixed(1)} | ${event.title} | ${event.place} | ${event.time}`,
  );
}

function SourceRow({ sources }: { sources: SourceHealth[] }) {
  return (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
      {sources.map((source) => (
        <span
          key={source.id}
          aria-label={`${source.label} ${source.state}`}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2 font-mono text-xs text-muted"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${source.state === "ok" ? "bg-primary" : source.state === "down" ? "bg-accent" : "bg-muted"}`}
          />
          {source.label}
        </span>
      ))}
    </div>
  );
}

function activity(events: PulseEvent[]) {
  const now = Date.now();
  const size = 6 * 60 * 60 * 1000;
  const buckets = 8;
  const start = now - buckets * size;
  const rows = Array.from({ length: buckets }, (_, index) => ({
    label: format(new Date(start + index * size), "HH:mm"),
    seismic: 0,
    hazard: 0,
  }));
  for (const event of events) {
    const stamp = new Date(event.time).getTime();
    const index = Math.floor((stamp - start) / size);
    if (index < 0 || index >= buckets) continue;
    if (event.kind === "seismic") rows[index].seismic += 1;
    else rows[index].hazard += 1;
  }
  return rows;
}

type GlobeProps = {
  events: PulseEvent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

function NightGlobe(props: GlobeProps) {
  const [View, setView] = useState<ComponentType<GlobeProps> | null>(null);
  useEffect(() => {
    let alive = true;
    import("@/components/globe-canvas").then((mod) => {
      if (alive) setView(() => mod.default);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!View) return null;
  return <View {...props} />;
}

export function PulseDesk() {
  const feed = useQuery({
    queryKey: ["pulse-feed"],
    queryFn: () => getPulseFeed(),
    refetchInterval: 180_000,
    staleTime: 60_000,
  });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [pane, setPane] = useState<Pane>("map");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [watch, setWatch] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [sitrep, setSitrep] = useState("");
  const [sitrepError, setSitrepError] = useState("");
  const [briefing, setBriefing] = useState(false);

  useEffect(() => {
    setWatch(loadWatch());
    setReady(true);
  }, []);

  const events = feed.data?.events ?? [];
  const selected = events.find((event) => event.id === selectedId) ?? null;
  const index = ready ? pulseIndex(events) : 0;
  const level = posture(index);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return events.filter((event) => {
      if (filter === "saved" && !watch.includes(event.id)) return false;
      if (filter !== "all" && filter !== "saved" && event.kind !== filter) return false;
      if (!needle) return true;
      return `${event.title} ${event.place} ${event.kind} ${event.source}`.toLowerCase().includes(needle);
    });
  }, [events, filter, query, watch]);

  const chart = useMemo(() => activity(events), [events]);
  const counts = useMemo(() => {
    const tally: Record<string, number> = {};
    for (const event of events) tally[event.kind] = (tally[event.kind] ?? 0) + 1;
    return tally;
  }, [events]);

  function choose(id: string) {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) setPane("desk");
  }

  function toggleWatch(id: string) {
    setWatch((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [id, ...current].slice(0, 40);
      localStorage.setItem(WATCH_KEY, JSON.stringify(next));
      return next;
    });
  }

  async function runSitrep() {
    if (!events.length || briefing) return;
    setBriefing(true);
    setSitrepError("");
    try {
      const result = await draftSitrep({ data: { lines: briefLines(events) } });
      if (result.ok) setSitrep(result.text);
      else setSitrepError(result.error);
    } catch {
      setSitrepError("Briefing could not be drafted.");
    } finally {
      setBriefing(false);
    }
  }

  const ticker = visible.slice(0, 12);

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-bg text-fg">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full border border-primary/50 bg-primary/10">
              <span className="h-3 w-3 rounded-full bg-primary" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-widest">GLOBE PULSE</h1>
              <p className="font-mono text-xs uppercase tracking-widest text-primary">Signal desk</p>
            </div>
          </div>
          <label className="relative mx-auto hidden min-w-0 max-w-xl flex-1 lg:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search place, hazard, or source"
              className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-10 text-sm text-fg outline-none placeholder:text-muted focus:border-primary"
            />
          </label>
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right">
              <div className={`font-mono text-lg leading-none ${index >= 51 ? "text-accent" : "text-primary"}`}>
                {ready ? index : "–"}
              </div>
              <div className="mt-1 font-mono text-xs uppercase tracking-widest text-muted">{ready ? level : "Sync"}</div>
            </div>
            <button
              type="button"
              onClick={() => feed.refetch()}
              className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-surface text-muted hover:text-fg"
              aria-label="Refresh signals"
            >
              <RefreshCw className={`h-4 w-4 ${feed.isFetching ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
        <label className="relative mt-3 block lg:hidden">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search place, hazard, or source"
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-10 text-sm outline-none placeholder:text-muted focus:border-primary"
          />
        </label>
        <div className="mt-3 grid grid-cols-3 gap-2 lg:hidden">
          {(
            [
              ["map", "Globe"],
              ["feed", "Feed"],
              ["desk", "Desk"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPane(id)}
              className={`h-11 rounded-lg border text-sm ${pane === id ? "border-primary bg-primary/15 text-primary" : "border-border bg-surface text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className={`${pane === "feed" ? "flex" : "hidden"} min-h-0 w-full shrink-0 flex-col border-border lg:flex lg:w-80 lg:border-r`}>
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-medium tracking-wide">
              <Radio className="h-4 w-4 text-primary" />
              Live signals
            </h2>
            <span className="font-mono text-xs text-muted">{visible.length}</span>
          </div>
          {feed.data?.sources?.length ? <SourceRow sources={feed.data.sources} /> : null}
          <div className="flex gap-2 overflow-x-auto px-4 pb-3">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`h-9 shrink-0 rounded-full border px-3 text-xs ${filter === item.id ? "border-primary bg-primary/15 text-primary" : "border-border text-muted"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="desk-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            {feed.isPending ? (
              <p className="px-2 py-6 text-sm text-muted">Acquiring USGS, NASA, GDACS, NOAA, and volcano bulletins…</p>
            ) : feed.isError || feed.data?.ok === false ? (
              <div className="px-2 py-6">
                <p className="text-sm text-accent">{feed.data && !feed.data.ok ? feed.data.error : "The feed did not load."}</p>
                <button type="button" onClick={() => feed.refetch()} className="mt-3 h-11 rounded-lg border border-border px-4 text-sm">
                  Try again
                </button>
              </div>
            ) : visible.length === 0 ? (
              <p className="px-2 py-6 text-sm text-muted">Nothing matches this filter.</p>
            ) : (
              <ul className="space-y-2">
                {visible.map((event) => (
                  <li key={event.id}>
                    <button
                      type="button"
                      onClick={() => choose(event.id)}
                      className={`w-full rounded-xl border px-3 py-3 text-left ${selectedId === event.id ? "border-primary bg-primary/10" : "border-border bg-surface hover:bg-raised"}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className={`font-mono text-xs uppercase tracking-widest ${isHot(event) ? "text-accent" : "text-primary"}`}>
                          {KIND_LABEL[event.kind]}
                        </span>
                        <span className="font-mono text-xs text-muted">
                          {ready ? formatDistanceToNow(new Date(event.time), { addSuffix: true }) : "—"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-snug">{event.title}</p>
                      <div className="mt-3 h-1 overflow-hidden rounded-full bg-bg">
                        <div
                          className={`h-full ${isHot(event) ? "bg-accent" : "bg-primary"}`}
                          style={{ width: `${Math.max(8, Math.min(100, event.severity * 12))}%` }}
                        />
                      </div>
                      <p className="mt-2 truncate text-xs text-muted">
                        {event.source} · {event.place}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <section className={`${pane === "map" ? "flex" : "hidden"} relative min-h-0 min-w-0 flex-1 flex-col lg:flex`}>
          <div className="globe-wash pointer-events-none absolute inset-0" />
          <NightGlobe events={visible.length ? visible : events} selectedId={selectedId} onSelect={choose} />
          {events.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-muted">
              {feed.isPending ? "Painting the night globe…" : "No coordinates to plot yet."}
            </div>
          ) : null}
          <div className="pointer-events-none absolute top-4 left-4 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border border-border bg-bg/80 px-3 py-2 text-xs text-muted backdrop-blur">
            {(["seismic", "storm", "wildfire", "volcano", "flood"] as PulseKind[]).map((kind) => (
              <span key={kind} className="inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ background: KIND_COLOR[kind] }} />
                {KIND_LABEL[kind]}
              </span>
            ))}
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-fg" />
              Selected
            </span>
          </div>
          <p className="pointer-events-none absolute right-4 bottom-4 max-w-xs text-right text-xs text-muted">
            {events.length > 0 ? `${visible.length || events.length} plotted` : null}
            {feed.data?.sources?.some((source) => source.state === "down")
              ? ` · ${feed.data.sources
                  .filter((source) => source.state === "down")
                  .map((source) => source.label)
                  .join(", ")} down`
              : ""}
          </p>
        </section>

        <aside className={`${pane === "desk" ? "flex" : "hidden"} desk-scroll min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto border-border p-4 lg:flex lg:w-96 lg:border-l`}>
          {selected ? (
            <article className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`font-mono text-xs uppercase tracking-widest ${isHot(selected) ? "text-accent" : "text-primary"}`}>
                    {KIND_LABEL[selected.kind]} · {selected.source}
                  </p>
                  <h2 className="mt-2 text-lg leading-snug font-medium">{selected.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => toggleWatch(selected.id)}
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg border ${watch.includes(selected.id) ? "border-accent text-accent" : "border-border text-muted"}`}
                  aria-label={watch.includes(selected.id) ? "Remove saved signal" : "Save signal"}
                >
                  <Bookmark className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">{selected.detail}</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-raised px-3 py-2">
                  <dt className="text-xs text-muted">Severity</dt>
                  <dd className="font-mono">{selected.severity.toFixed(1)}</dd>
                </div>
                <div className="rounded-lg bg-raised px-3 py-2">
                  <dt className="text-xs text-muted">When</dt>
                  <dd className="font-mono text-xs">
                    {ready ? format(new Date(selected.time), "MMM d, HH:mm") : "—"}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted">
                {selected.lat.toFixed(2)}, {selected.lng.toFixed(2)} · {selected.place}
              </p>
              <a
                href={selected.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex h-11 items-center text-sm text-primary underline-offset-4 hover:underline"
              >
                Open source record
              </a>
            </article>
          ) : (
            <article className="rounded-xl border border-border bg-surface p-4">
              <h2 className="text-sm font-medium">Desk</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Select a point on the globe or a row in the feed. Quakes come from USGS, storms from NOAA and GDACS, and volcano notes from the Smithsonian weekly bulletin plus USGS alerts.
              </p>
            </article>
          )}

          <article className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-medium">Last 48 hours</h2>
              <span className="font-mono text-xs text-muted">{level}</span>
            </div>
            <div className="mt-3 h-36">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart}>
                  <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      borderRadius: 8,
                      color: "var(--color-fg)",
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="seismic" stroke="var(--color-primary)" fill="var(--color-primary)" fillOpacity={0.2} strokeWidth={2} name="Quakes" />
                  <Area type="monotone" dataKey="hazard" stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.15} strokeWidth={2} name="Hazards" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 grid grid-cols-3 gap-2 text-xs">
              {(["seismic", "storm", "wildfire", "volcano", "flood", "other"] as PulseKind[]).map((kind) => (
                <li key={kind} className="rounded-lg bg-raised px-2 py-2">
                  <div className="text-muted">{KIND_LABEL[kind]}</div>
                  <div className="font-mono text-sm">{counts[kind] ?? 0}</div>
                </li>
              ))}
            </ul>
          </article>

          <article className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium">Sitrep</h2>
              <button
                type="button"
                onClick={runSitrep}
                disabled={briefing || events.length === 0}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 text-sm text-primary disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {briefing ? "Drafting…" : "Draft"}
              </button>
            </div>
            {sitrep ? <p className="mt-3 text-sm leading-relaxed">{sitrep}</p> : null}
            {sitrepError ? <p className="mt-3 text-sm text-accent">{sitrepError}</p> : null}
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Drafted only from the signals on screen. Check the source record before you act on it.
            </p>
          </article>
        </aside>
      </div>

      <footer className="hidden h-8 shrink-0 items-center overflow-hidden border-t border-border bg-bg lg:flex">
        <div className="z-10 flex h-full items-center bg-primary px-3 font-mono text-xs font-medium tracking-widest text-bg">
          LATEST
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div className="ticker-track flex w-max items-center gap-8 px-4">
            {[...ticker, ...ticker].map((event, index) => (
              <span key={`${event.id}-${index}`} className="font-mono text-xs whitespace-nowrap text-muted">
                <span className={isHot(event) ? "text-accent" : "text-primary"}>{KIND_LABEL[event.kind]}</span>
                <span className="mx-2 text-fg">{event.title}</span>
              </span>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
