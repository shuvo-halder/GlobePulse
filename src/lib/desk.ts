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

export async function loadCountry(name: string): Promise<CountryProfile | null> {
  const params = new URLSearchParams({ q: name, limit: "5" });
  const response = await fetch(`/api/v1/countries?${params.toString()}`);
  if (!response.ok) throw new Error(`country-service ${response.status}`);
  const body = (await response.json()) as { data?: CountryProfile[] };
  return body.data?.[0] ?? null;
}

export async function loadGlobalMetrics(): Promise<CountryMetric[]> {
  const response = await fetch("/api/v1/analytics/global");
  if (!response.ok) throw new Error(`analytics-service ${response.status}`);
  const body = (await response.json()) as { data?: CountryMetric[] };
  return body.data ?? [];
}
