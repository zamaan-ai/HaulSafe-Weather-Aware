import type { RiskLabel, RiskLevel } from "../types/routing";

export const RISK_COLORS: Record<RiskLevel, string> = {
  0: "#10B981", // Emerald (Low)
  1: "#F59E0B", // Amber (Moderate)
  2: "#F97316", // Orange (High)
  3: "#EF4444", // Red (Severe)
  4: "#A855F7", // Purple (No Travel)
};

export const RISK_BG_CLASSES: Record<RiskLevel, string> = {
  0: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  1: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  2: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  3: "bg-red-500/15 text-red-300 border-red-500/30",
  4: "bg-purple-500/20 text-purple-200 border-purple-400/40",
};

export const RISK_META: { level: RiskLevel; label: RiskLabel; wind: string; rain: string; snow: string }[] = [
  { level: 0, label: "Low", wind: "<25 mph", rain: "<0.10 in/hr", snow: "<0.5 in/hr" },
  { level: 1, label: "Moderate", wind: "25–34 mph", rain: "0.10–0.25", snow: "0.5–1.0" },
  { level: 2, label: "High", wind: "35–44 mph", rain: "0.25–0.50", snow: "1.0–2.0" },
  { level: 3, label: "Severe", wind: "45–54 mph", rain: "0.50–1.00", snow: "2.0–3.0" },
  { level: 4, label: "No Travel", wind: "≥55 mph", rain: ">1.00", snow: ">3.0" },
];

export const ROUTE_PALETTE = ["#38BDF8", "#94A3B8", "#818CF8"];

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function formatEtaShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatHourLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
