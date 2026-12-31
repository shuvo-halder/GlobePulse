import React, { useEffect, useMemo, useState } from 'react';
import GlobeView from './components/GlobeView';
import { Activity, ShieldAlert, Globe2, Radio, Search } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import type { NewsEvent } from './lib/data';
import { currentToken, loadAnalysis, loadCountry, loadGlobalMetrics, login, logout, requestAnalysis, type AnalysisResult, type CountryMetric, type CountryProfile } from './lib/desk';
import { loadThreats, type FeedState } from './lib/threats';

export default function App() {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [events, setEvents] = useState<NewsEvent[]>([]);
  const [feed, setFeed] = useState<FeedState>('loading');
  const [feedError, setFeedError] = useState('');
  const [profile, setProfile] = useState<CountryProfile | null>(null);
  const [profileState, setProfileState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'offline'>('idle');
  const [metrics, setMetrics] = useState<CountryMetric[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<NewsEvent | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [analysisState, setAnalysisState] = useState<'idle' | 'queued' | 'pending' | 'ready' | 'offline' | 'signin'>('idle');
  const [token, setToken] = useState(() => currentToken());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setFeed((current) => (current === 'live' ? current : 'loading'));
      loadThreats(searchQuery)
        .then((rows) => {
          if (cancelled) return;
          setEvents(rows);
          setFeed(rows.length ? 'live' : 'empty');
          setFeedError('');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setEvents([]);
          setFeed('offline');
          setFeedError(err instanceof Error ? err.message : 'news-service unreachable');
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedCountry) {
      setProfile(null);
      setProfileState('idle');
      return;
    }
    setProfileState('loading');
    loadCountry(selectedCountry)
      .then((row) => {
        if (cancelled) return;
        setProfile(row);
        setProfileState(row ? 'ready' : 'missing');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setProfile(null);
        const message = err instanceof Error ? err.message : '';
        setProfileState(message.includes('401') ? 'signin' : 'offline');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCountry, token]);

  useEffect(() => {
    let cancelled = false;
    loadGlobalMetrics()
      .then((rows) => {
        if (!cancelled) setMetrics(rows);
      })
      .catch(() => {
        if (!cancelled) setMetrics([]);
      });
    return () => {
      cancelled = true;
    };
  }, [events.length, token]);

  async function askAnalysis() {
    if (!selectedEvent) return;
    const event = selectedEvent;
    setAnalysisState('queued');
    setAnalysis(null);
    try {
      await requestAnalysis(event);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const result = await loadAnalysis(event.id);
        if (result) {
          setAnalysis(result);
          setAnalysisState('ready');
          return;
        }
      }
      setAnalysisState('pending');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      setAnalysisState(message.includes('401') ? 'signin' : 'offline');
    }
  }

  const countryEvents = useMemo(() => {
    if (!selectedCountry) return [];
    const needle = selectedCountry.toLowerCase();
    return events.filter((event) => {
      const country = event.country.toLowerCase();
      return country === needle || country.includes(needle) || needle.includes(country);
    });
  }, [events, selectedCountry]);

  const chartData = useMemo(() => {
    const now = Date.now();
    const buckets = Array.from({ length: 24 }, (_, index) => ({
      time: `${23 - index}h`,
      value: 0,
    }));
    for (const event of events) {
      const stamp = Date.parse(event.timestamp);
      if (!Number.isFinite(stamp) || stamp <= 0) continue;
      const hoursAgo = Math.floor((now - stamp) / 36e5);
      if (hoursAgo >= 0 && hoursAgo < 24) buckets[23 - hoursAgo].value += 1;
    }
    return buckets;
  }, [events]);

  const critical = events.filter((event) => event.sentiment === 'negative').length;
  const feedLabel =
    feed === 'loading' ? 'LOADING' : feed === 'offline' ? 'OFFLINE' : feed === 'empty' ? '0 EVENTS' : `${events.length} EVENTS`;

  return (
    <div className="w-screen h-screen bg-zinc-950 text-slate-200 overflow-hidden font-sans flex flex-col relative selection:bg-cyan-500/30">
      <div className="absolute inset-0 z-0">
        <GlobeView events={events} onSelectCountry={setSelectedCountry} />
      </div>

      <header className="absolute top-0 left-0 right-0 h-16 z-10 bg-zinc-950/40 backdrop-blur-md border-b border-white/5 flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-cyan-500/20 border border-cyan-500/50 flex items-center justify-center">
            <Globe2 className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-100 uppercase">GlobePulse AI</h1>
            <p className="text-[10px] text-cyan-400 font-mono tracking-widest uppercase">Global Threat Intelligence</p>
          </div>
        </div>

        <div className="flex-1 max-w-xl mx-8">
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-400 group-focus-within:text-cyan-400 transition-colors" />
            </div>
            <input
              type="text"
              className="block w-full pl-10 pr-3 py-2 border border-white/10 rounded-md leading-5 bg-zinc-900/50 placeholder-slate-400 focus:outline-none focus:bg-zinc-900 focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm transition-all"
              placeholder="Filter live threats by title, country, or location..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-4 text-sm font-mono text-slate-400">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${feed === 'live' ? 'bg-emerald-400' : 'bg-red-400'} opacity-75`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${feed === 'live' ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
            </span>
            {feed === 'live' ? 'NEWS-SERVICE' : feed.toUpperCase()}
          </div>
          <div className="h-4 w-px bg-white/10"></div>
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-500" />
            LIVE FEED
          </div>
          <div className="h-4 w-px bg-white/10"></div>
          {token ? (
            <button type="button" className="text-xs text-slate-300 hover:text-white" onClick={() => { logout(); setToken(''); }}>
              SIGN OUT
            </button>
          ) : (
            <form className="flex items-center gap-1" onSubmit={(event) => {
              event.preventDefault();
              login(email, password).then((next) => { setToken(next); setAuthError(''); }).catch(() => setAuthError('rejected'));
            }}>
              <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="email" className="w-28 bg-zinc-900/70 border border-white/10 rounded px-2 py-1 text-xs" />
              <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" placeholder="password" className="w-24 bg-zinc-900/70 border border-white/10 rounded px-2 py-1 text-xs" />
              <button type="submit" className="text-xs text-cyan-300">SIGN IN</button>
              {authError && <span className="text-[10px] text-red-400">NO</span>}
            </form>
          )}
        </div>
      </header>

      <main className="flex-1 relative z-10 flex justify-between p-6 mt-16 pointer-events-none">
        <div className="w-80 flex flex-col gap-4 pointer-events-auto">
          <div className="bg-zinc-900/60 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col h-[calc(100vh-140px)]">
            <div className="p-4 border-b border-white/5 flex items-center justify-between bg-white/5">
              <h2 className="font-semibold text-sm tracking-wider uppercase flex items-center gap-2 text-slate-200">
                <Activity className="w-4 h-4 text-cyan-400" />
                Intelligence Feed
              </h2>
              <span className="text-[10px] font-mono bg-cyan-500/10 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/20">
                {feedLabel}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2 custom-scrollbar">
              {feed === 'offline' && (
                <p className="p-3 text-sm text-red-300">
                  news-service is not reachable ({feedError}). The globe stays empty until `/api/v1/threats` answers.
                </p>
              )}
              {feed === 'empty' && (
                <p className="p-3 text-sm text-slate-400">
                  No geolocated threat events yet. Ingestion writes USGS, GDELT, and ReliefWeb into `threat_events`.
                </p>
              )}
              {feed === 'loading' && events.length === 0 && (
                <p className="p-3 text-sm text-slate-400">Loading threat events from news-service...</p>
              )}
              {events.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => {
                    setSelectedCountry(event.country);
                    setSelectedEvent(event);
                    setAnalysis(null);
                    setAnalysisState('idle');
                  }}
                  className="w-full text-left p-3 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 transition-colors cursor-pointer group"
                >
                  <div className="flex justify-between items-start mb-2">
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                      event.sentiment === 'negative' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                      event.sentiment === 'positive' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                      'bg-blue-500/10 text-blue-400 border-blue-500/20'
                    }`}>
                      {event.topic.toUpperCase()}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {event.timestamp && Date.parse(event.timestamp) > 0
                        ? formatDistanceToNow(new Date(event.timestamp), { addSuffix: true })
                        : 'time unknown'}
                    </span>
                  </div>
                  <h3 className="text-sm font-medium text-slate-200 group-hover:text-cyan-400 transition-colors leading-snug mb-1">
                    {event.title}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 mt-2">
                    <span className="truncate">{event.country}</span>
                    <span className="w-1 h-1 rounded-full bg-slate-600"></span>
                    <span className="font-mono text-cyan-500/70">CONF: {(event.score * 100).toFixed(0)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="w-80 flex flex-col gap-4 pointer-events-auto">
          {selectedCountry ? (
            <div className="bg-zinc-900/60 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl">
              <div className="p-4 border-b border-white/5 bg-white/5">
                <h2 className="font-semibold text-lg text-white mb-1">{profile?.name || selectedCountry}</h2>
                <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                  <span>{profile ? `${profile.country_code} · ${profile.region || 'region unknown'}` : 'country-service'}</span>
                </div>
              </div>
              <div className="p-4 space-y-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Open country profile</h4>
                  {profileState === 'loading' && <p className="text-sm text-slate-400">Loading country-service...</p>}
                  {profileState === 'offline' && <p className="text-sm text-slate-300">country-service is offline. Counts below are from the threat page only.</p>}
                  {profileState === 'signin' && <p className="text-sm text-slate-300">Sign in. country-service and analytics now require the auth-service session.</p>}
                  {profileState === 'missing' && <p className="text-sm text-slate-300">No mledoze/countries row matches this name yet.</p>}
                  {profile && (
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {profile.population > 0 ? `Population ${profile.population.toLocaleString()}. ` : 'Population not loaded yet. '}
                      Risk {profile.risk_score.toFixed(0)} is the last 7 days of stored threat events. Center {profile.lat.toFixed(1)}, {profile.lng.toFixed(1)}.
                    </p>
                  )}
                </div>
                  {countryEvents.length === 0 ? (
                    <p className="text-sm text-slate-300 leading-relaxed">
                      No row in the current threat page uses this name. Country polygons and source country strings do not always match.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {countryEvents.slice(0, 4).map((event) => (
                        <li key={event.id} className="text-sm text-slate-300 leading-snug">
                          {event.title}
                        </li>
                      ))}
                    </ul>
                  )}

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">ai-service</h4>
                  <button
                    type="button"
                    disabled={!selectedEvent || analysisState === 'queued'}
                    onClick={() => { void askAnalysis(); }}
                    className="w-full py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-xs font-medium transition-colors disabled:opacity-40"
                  >
                    {selectedEvent ? 'Analyze selected event' : 'Select a feed row first'}
                  </button>
                  {analysisState === 'queued' && <p className="text-sm text-slate-400">Submitted to the existing Celery analysis route.</p>}
                  {analysisState === 'pending' && <p className="text-sm text-slate-300">Task accepted. The result is not in Redis yet.</p>}
                  {analysisState === 'offline' && <p className="text-sm text-slate-300">ai-service did not accept the task. Celery and the open Hugging Face models have to be running.</p>}
                  {analysisState === 'signin' && <p className="text-sm text-slate-300">Sign in before asking ai-service. The route checks the same JWT and Redis session as auth-service.</p>}
                  {analysis && (
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {analysis.sentiment_label} · {analysis.summary}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white/5 border border-white/5 p-3 rounded-lg">
                    <div className="text-[10px] text-slate-500 uppercase">Hot events</div>
                    <div className="text-lg font-mono text-amber-400 mt-1">{countryEvents.filter((event) => event.sentiment === 'negative').length}</div>
                  </div>
                  <div className="bg-white/5 border border-white/5 p-3 rounded-lg">
                    <div className="text-[10px] text-slate-500 uppercase">Top confidence</div>
                    <div className="text-lg font-mono text-cyan-400 mt-1">
                      {countryEvents.length ? `${Math.round(Math.max(...countryEvents.map((event) => event.score)) * 100)}%` : '--'}
                    </div>
                  </div>
                </div>

                <div className="bg-white/5 border border-white/5 p-3 rounded-lg h-32 flex flex-col">
                  <div className="text-[10px] text-slate-500 uppercase mb-2">24H events in view</div>
                  <div className="flex-1 w-full min-h-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData}>
                        <defs>
                          <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <Area type="monotone" dataKey="value" stroke="#06b6d4" strokeWidth={2} fillOpacity={1} fill="url(#colorValue)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <button className="w-full py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-xs font-medium transition-colors" onClick={() => { setSelectedCountry(null); setSelectedEvent(null); setAnalysis(null); setAnalysisState('idle'); }}>
                  Clear Selection
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-zinc-900/60 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl h-64 flex flex-col items-center justify-center text-center p-6 text-slate-500">
              <ShieldAlert className="w-12 h-12 mb-4 opacity-20" />
              <p className="text-sm">Select a region or a feed row. The panel counts threat events already stored by news-service.</p>
            </div>
          )}

          <div className="bg-zinc-900/60 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl p-4">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Analytics rollup</h3>
            {metrics.length === 0 ? (
              <p className="text-xs text-slate-500">No country_metrics yet. analytics-service fills them from threat_events after countries are seeded.</p>
            ) : (
              <div className="space-y-3">
                {metrics.slice(0, 4).map((metric) => (
                  <div key={metric.country_code}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-400">{metric.country_code}</span>
                      <span className="font-mono text-cyan-400">{metric.total_events}</span>
                    </div>
                    <div className="h-1 bg-white/10 rounded overflow-hidden">
                      <div className="h-full bg-cyan-500" style={{ width: `${Math.min(100, metric.total_events)}%` }}></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 text-[10px] font-mono text-slate-500">PAGE {events.length} · HOT {critical}</div>
          </div>
        </div>
      </main>

      <footer className="absolute bottom-0 left-0 right-0 h-8 z-10 bg-zinc-950/80 border-t border-white/5 flex items-center overflow-hidden">
        <div className="bg-cyan-500 text-zinc-950 font-bold text-[10px] px-3 h-full flex items-center tracking-widest z-20 shadow-[4px_0_12px_rgba(6,182,212,0.3)]">
          LATEST ALERTS
        </div>
        <div className="flex-1 overflow-hidden relative h-full flex items-center">
          <div className="animate-ticker whitespace-nowrap flex items-center gap-8 pl-4">
            {(events.length ? events : [{ id: 'idle', countryCode: '--', title: feed === 'offline' ? 'news-service offline' : 'waiting for threat_events', score: 0, sentiment: 'neutral' as const }]).map((event, i) => (
              <div key={`ticker-${event.id}-${i}`} className="flex items-center gap-2 text-xs">
                <span className={
                  event.sentiment === 'negative' ? 'text-red-400' :
                  event.sentiment === 'positive' ? 'text-emerald-400' :
                  'text-blue-400'
                }>[{event.countryCode}]</span>
                <span className="text-slate-300">{event.title.toUpperCase()}</span>
                <span className="text-slate-500 font-mono">{(event.score * 100).toFixed(0)}</span>
              </div>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
