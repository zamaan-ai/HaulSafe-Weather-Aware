import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Award, Clock, Route as RouteIcon, ShieldAlert, Wind } from "lucide-react";
import type { RouteOption } from "../types/routing";
import { RISK_COLORS, formatDuration, formatEtaShort } from "../utils/riskColors";
import { CountUp } from "./ui/CountUp";
import { RiskBadge } from "./ui/RiskBadge";
import { SpotlightCard } from "./ui/SpotlightCard";

gsap.registerPlugin(useGSAP);

interface RouteCardsProps {
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  recommendationReason: string;
}

export function RouteCards({
  routes,
  selectedRouteId,
  onSelectRoute,
  recommendationReason,
}: RouteCardsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      if (!routes.length) return;
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReducedMotion) return;

      gsap.fromTo(
        ".route-card-item",
        { y: 12, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.4, stagger: 0.07, ease: "power2.out", clearProps: "transform" }
      );
    },
    { scope: containerRef, dependencies: [routes] }
  );

  if (!routes.length) return null;

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
          <Award className="h-3.5 w-3.5" />
          Recommended Corridor
        </div>
        <p className="text-xs leading-relaxed text-emerald-100/90">{recommendationReason}</p>
      </div>

      <div className="space-y-2.5">
        {routes.map((route) => {
          const isSelected = route.id === selectedRouteId;
          const s = route.summary;
          const totalMiles = Math.max(
            0.1,
            s.low_miles + s.moderate_miles + s.high_miles + s.severe_miles + s.no_travel_miles
          );

          const segments = [
            { key: "low", miles: s.low_miles, color: RISK_COLORS[0], title: "Low" },
            { key: "mod", miles: s.moderate_miles, color: RISK_COLORS[1], title: "Moderate" },
            { key: "high", miles: s.high_miles, color: RISK_COLORS[2], title: "High" },
            { key: "sev", miles: s.severe_miles, color: RISK_COLORS[3], title: "Severe" },
            { key: "nt", miles: s.no_travel_miles, color: RISK_COLORS[4], title: "No Travel" },
          ];

          return (
            <SpotlightCard
              key={route.id}
              active={isSelected}
              className="route-card-item cursor-pointer p-3.5"
              onClick={() => onSelectRoute(route.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectRoute(route.id);
                }
              }}
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-100">{route.name}</span>
                    {route.recommended && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                        Best
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-slate-500">#{route.rank}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <RouteIcon className="h-3 w-3 text-slate-500" />
                      <CountUp value={route.distance_miles} decimals={1} suffix=" mi" />
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-slate-500" />
                      {formatDuration(route.duration_minutes)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3 w-3 text-slate-500" />
                      {s.max_wind_mph.toFixed(0)} mph peak
                    </span>
                  </div>
                </div>
                <RiskBadge level={s.max_risk_level} label={s.max_risk_label} compact />
              </div>

              {/* Risk proportion bar */}
              <div className="mb-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                {segments.map(
                  (seg) =>
                    seg.miles > 0 && (
                      <div
                        key={seg.key}
                        title={`${seg.title}: ${seg.miles.toFixed(1)} mi`}
                        style={{
                          width: `${(seg.miles / totalMiles) * 100}%`,
                          backgroundColor: seg.color,
                        }}
                      />
                    )
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                <div className="rounded-md bg-slate-950/60 px-1.5 py-1">
                  <div className="text-[9px] uppercase text-slate-500">No Trv</div>
                  <div className={s.no_travel_miles > 0 ? "font-bold text-purple-300" : "text-slate-400"}>
                    {s.no_travel_miles.toFixed(0)} mi
                  </div>
                </div>
                <div className="rounded-md bg-slate-950/60 px-1.5 py-1">
                  <div className="text-[9px] uppercase text-slate-500">Severe</div>
                  <div className={s.severe_miles > 0 ? "font-bold text-red-400" : "text-slate-400"}>
                    {s.severe_miles.toFixed(0)} mi
                  </div>
                </div>
                <div className="rounded-md bg-slate-950/60 px-1.5 py-1">
                  <div className="text-[9px] uppercase text-slate-500">High</div>
                  <div className={s.high_miles > 0 ? "font-bold text-orange-400" : "text-slate-400"}>
                    {s.high_miles.toFixed(0)} mi
                  </div>
                </div>
                <div className="rounded-md bg-slate-950/60 px-1.5 py-1">
                  <div className="text-[9px] uppercase text-slate-500">Avg Risk</div>
                  <div className="font-semibold text-sky-300">
                    <CountUp value={s.avg_risk} decimals={2} />
                  </div>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>ETA {formatEtaShort(route.eta_arrival)}</span>
                {s.load_rule_checkpoints > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <ShieldAlert className="h-3 w-3" />
                    {s.load_rule_checkpoints} load override{s.load_rule_checkpoints > 1 ? "s" : ""}
                  </span>
                )}
              </div>
            </SpotlightCard>
          );
        })}
      </div>
    </div>
  );
}
