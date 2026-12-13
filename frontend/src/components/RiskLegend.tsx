import { useState } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { RISK_COLORS, RISK_META } from "../utils/riskColors";

export function RiskLegend() {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="absolute right-4 top-4 z-[1000] rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-xl backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <div className="hidden flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-300 md:flex">
          {RISK_META.map((item) => (
            <span key={item.level} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: RISK_COLORS[item.level] }}
              />
              {item.label}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 transition hover:border-sky-400/60"
          title="View exact threshold & load rules"
        >
          <Info className="h-3 w-3" />
          Rules
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 border-t border-slate-800 pt-2.5 text-[11px]">
          <table className="w-full text-left font-mono text-[10px] text-slate-300">
            <thead>
              <tr className="text-slate-500">
                <th className="pb-1 pr-2">Level</th>
                <th className="pb-1 pr-2">Wind</th>
                <th className="pb-1 pr-2">Rain</th>
                <th className="pb-1">Snow</th>
              </tr>
            </thead>
            <tbody>
              {RISK_META.map((row) => (
                <tr key={row.level} className="border-t border-slate-800/60">
                  <td className="py-1 pr-2 font-sans font-semibold" style={{ color: RISK_COLORS[row.level] }}>
                    {row.label}
                  </td>
                  <td className="py-1 pr-2">{row.wind}</td>
                  <td className="py-1 pr-2">{row.rain}</td>
                  <td className="py-1">{row.snow}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 space-y-0.5 border-t border-slate-800 pt-2 text-[10px] text-amber-200/90">
            <div>• ≥55 mph → No Travel (any load)</div>
            <div>• 45–54 mph + &gt;30,000 lb → No Travel</div>
            <div>• 35–44 mph + &gt;40,000 lb → Severe</div>
          </div>
        </div>
      )}
    </div>
  );
}
