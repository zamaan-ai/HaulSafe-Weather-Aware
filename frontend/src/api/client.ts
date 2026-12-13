import type { AnalyzePayload, AnalyzeResponse, GeocodeResult } from "../types/routing";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "";

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/health/`);
    return res.ok;
  } catch {
    return false;
  }
}

export async function geocodeSearch(
  query: string,
  signal?: AbortSignal,
  countryCode?: string
): Promise<GeocodeResult[]> {
  if (query.trim().length < 2) return [];
  const params = new URLSearchParams({ q: query.trim() });
  if (countryCode) {
    params.set("country_code", countryCode);
  }
  const res = await fetch(`${API_BASE}/api/geocode/?${params.toString()}`, {
    signal,
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: GeocodeResult[] };
  return data.results ?? [];
}

export async function analyzeRoutes(payload: AnalyzePayload): Promise<AnalyzeResponse> {
  const res = await fetch(`${API_BASE}/api/routes/analyze/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as Record<string, unknown>;
      if (typeof err.detail === "string") {
        message = err.detail;
      } else {
        const firstVal = Object.values(err)[0];
        if (Array.isArray(firstVal) && typeof firstVal[0] === "string") {
          message = firstVal[0];
        }
      }
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }
  return (await res.json()) as AnalyzeResponse;
}
