export type CountryProfile = {
  country_code: string;
  name: string;
  region: string;
  population: number;
  risk_score: number;
  sentiment: number;
  lat: number;
  lng: number;
};

export type CountryMetric = {
  country_code: string;
  total_events: number;
  avg_sentiment: number;
  trending_score: number;
};

function authHeaders(json = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (json) headers["Content-Type"] = "application/json";
  const token = sessionStorage.getItem("globepulse_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function currentToken(): string {
  return sessionStorage.getItem("globepulse_token") || "";
}

export async function login(email: string, password: string): Promise<string> {
  const response = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`auth-service ${response.status}`);
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error("auth-service missing token");
  sessionStorage.setItem("globepulse_token", body.token);
  return body.token;
}

export function logout(): void {
  sessionStorage.removeItem("globepulse_token");
}

export async function loadCountry(name: string): Promise<CountryProfile | null> {
  const params = new URLSearchParams({ q: name, limit: "5" });
  const response = await fetch(`/api/v1/countries?${params.toString()}`, { headers: authHeaders() });
  if (!response.ok) throw new Error(`country-service ${response.status}`);
  const body = (await response.json()) as { data?: CountryProfile[] };
  return body.data?.[0] ?? null;
}

export async function loadGlobalMetrics(): Promise<CountryMetric[]> {
  const response = await fetch("/api/v1/analytics/global", { headers: authHeaders() });
  if (!response.ok) throw new Error(`analytics-service ${response.status}`);
  const body = (await response.json()) as { data?: CountryMetric[] };
  return body.data ?? [];
}

export type AnalysisResult = {
  news_id: string;
  summary: string;
  sentiment_label: string;
  sentiment_score: number;
  event_type: string;
  importance_score: number;
  ai_insights: string;
};

export async function requestAnalysis(event: { id: string; title: string; summary: string }): Promise<void> {
  const response = await fetch("/api/v1/analysis/analyze", {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify({
      id: event.id,
      title: event.title,
      content: event.summary || event.title,
      language: "en",
    }),
  });
  if (!response.ok) throw new Error(`ai-service ${response.status}`);
}

export async function loadAnalysis(id: string): Promise<AnalysisResult | null> {
  const response = await fetch(`/api/v1/analysis/result/${encodeURIComponent(id)}`, { headers: authHeaders() });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`ai-service ${response.status}`);
  return (await response.json()) as AnalysisResult;
}
