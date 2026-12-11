import { useEffect } from "react";
import { Eye, EyeOff, Flame, Pause, Play } from "lucide-react";
import type { HeatmapData, HeatmapMetric } from "../types/routing";
import { formatHourLabel } from "../utils/riskColors";

interface HeatmapControlsProps {
  heatmap: HeatmapData;
  visible: boolean;
  onToggleVisible: () => void;
  metric: HeatmapMetric;
  onChangeMetric: (m: HeatmapMetric) => void;
  hourIndex: number;
  onChangeHour: (h: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
}

const METRICS: { id: HeatmapMetric; label: string }[] = [
  { id: "risk", label: "Risk" },
  { id: "wind", label: "Wind" },
  { id: "rain", label: "Rain" },
  { id: "snow", label: "Snow" },
];

export function HeatmapControls({
  heatmap,
  visible,
  onToggleVisible,
  metric,
  onChangeMetric,
  hourIndex,
  onChangeHour,
  playing,
  onTogglePlay,
}: HeatmapControlsProps) {
  const maxHour = Math.max(0, heatmap.timestamps.length - 1);

  useEffect(() => {
    if (!playing || !visible) return;
    const id = window.setInterval(() => {
      onChangeHour(hourIndex >= maxHour ? 0 : hourIndex + 1);
    }, 280);
    return () => window.clearInterval(id);
  }, [playing, visible, hourIndex, maxHour, onChangeHour]);

  const currentIso = heatmap.timestamps[hourIndex] ?? "";

  return (
    <div className="absolute bottom-5 left-1/2 z-[1000] w-[min(680px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-slate-700/80 bg-slate-950/90 px-4 py-3 shadow-2xl backdrop-blur-xl">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleVisible}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              visible
                ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
            }`}
          >
            {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Heatmap
          </button>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMetric(m.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  metric === m.id
                    ? "bg-slate-700 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Flame className="h-3.5 w-3.5 text-orange-400" />
          <span className="font-mono font-bold text-sky-300">+{hourIndex}h</span>
          <span className="hidden text-slate-400 sm:inline">{formatHourLabel(currentIso)}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!visible}
          aria-label={playing ? "Pause forecast animation" : "Play forecast animation"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-sky-300 transition hover:border-sky-400 hover:bg-slate-800 disabled:opacity-40"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 pl-0.5" />}
        </button>

        <div className="flex flex-1 flex-col gap-1">
          <input
            type="range"
            min={0}
            max={maxHour}
            step={1}
            value={hourIndex}
            disabled={!visible}
            onChange={(e) => onChangeHour(Number(e.target.value))}
            className="forecast-slider w-full disabled:opacity-40"
            aria-label="0 to 48 hour weather forecast slider"
          />
          <div className="flex justify-between font-mono text-[10px] text-slate-500">
            <span>0h (Depart)</span>
            <span>+12h</span>
            <span>+24h</span>
            <span>+36h</span>
            <span>+48h</span>
          </div>
        </div>
      </div>
    </div>
  );
}
