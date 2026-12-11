import { CloudRain, ShieldAlert, Snowflake, Thermometer, Wind, X } from "lucide-react";
import type { Checkpoint } from "../types/routing";
import { formatEtaShort } from "../utils/riskColors";
import { RiskBadge } from "./ui/RiskBadge";

interface CheckpointDetailProps {
  checkpoint: Checkpoint;
  routeName: string;
  onClose: () => void;
}

export function CheckpointDetail({ checkpoint, routeName, onClose }: CheckpointDetailProps) {
  return (
    <div className="absolute right-4 top-20 z-[1000] w-72 rounded-xl border border-slate-700/80 bg-slate-950/92 p-4 shadow-2xl backdrop-blur-xl">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
            {routeName}
          </div>
          <div className="text-sm font-bold text-slate-100">
            Mile {checkpoint.mile.toFixed(1)}
          </div>
          <div className="text-[11px] text-slate-400">{formatEtaShort(checkpoint.eta)}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close checkpoint details"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <RiskBadge level={checkpoint.risk_level} label={checkpoint.risk_label} />
        <span className="font-mono text-[10px] text-slate-500">
          {checkpoint.segment_miles.toFixed(1)} mi segment
        </span>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Wind className="h-3 w-3 text-sky-400" />
            Wind / Gusts
          </div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100">
            {checkpoint.wind_mph.toFixed(1)} <span className="text-slate-500">/ {checkpoint.wind_gusts_mph.toFixed(0)}</span> mph
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Thermometer className="h-3 w-3 text-amber-400" />
            Temp
          </div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100">
            {checkpoint.temp_f.toFixed(1)} °F
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <CloudRain className="h-3 w-3 text-cyan-400" />
            Rain
          </div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100">
            {checkpoint.rain_in_hr.toFixed(2)} in/hr
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Snowflake className="h-3 w-3 text-indigo-300" />
            Snow
          </div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100">
            {checkpoint.snow_in_hr.toFixed(2)} in/hr
          </div>
        </div>
      </div>

      <div className="space-y-1 rounded-lg border border-slate-800/90 bg-slate-900/50 p-2.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {checkpoint.load_rule_applied && <ShieldAlert className="h-3 w-3 text-amber-400" />}
          Triggered Rules
        </div>
        {checkpoint.triggered_rules.map((rule, idx) => (
          <p key={idx} className="text-[11px] leading-snug text-slate-200">
            {rule}
          </p>
        ))}
      </div>
    </div>
  );
}
