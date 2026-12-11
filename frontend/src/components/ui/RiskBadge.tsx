import type { RiskLabel, RiskLevel } from "../../types/routing";
import { RISK_BG_CLASSES, RISK_COLORS } from "../../utils/riskColors";

interface RiskBadgeProps {
  level: RiskLevel;
  label: RiskLabel;
  compact?: boolean;
}

export function RiskBadge({ level, label, compact = false }: RiskBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        RISK_BG_CLASSES[level]
      } ${compact ? "px-2 py-0.5 text-[10px] uppercase tracking-wide" : "px-2.5 py-0.5 text-xs"}`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: RISK_COLORS[level] }}
      />
      {label}
    </span>
  );
}
