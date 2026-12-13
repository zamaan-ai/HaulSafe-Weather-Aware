import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Activity, Box, CloudLightning, Compass, Map as MapIcon, Truck } from "lucide-react";
import { analyzeRoutes, checkHealth } from "./api/client";
import { CheckpointDetail } from "./components/CheckpointDetail";
import { HeatmapControls } from "./components/HeatmapControls";
import { RiskLegend } from "./components/RiskLegend";
import { RouteCards } from "./components/RouteCards";
import { RouteMap } from "./components/RouteMap";
import { TripForm } from "./components/TripForm";
import { AmbientBackdrop } from "./components/ui/AmbientBackdrop";

const Corridor3DView = lazy(() =>
  import("./components/Corridor3DView").then((m) => ({ default: m.Corridor3DView }))
);
import type {
  AnalyzePayload,
  AnalyzeResponse,
  Checkpoint,
  HeatmapMetric,
} from "./types/routing";

export default function App() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>("");
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<{
    checkpoint: Checkpoint;
    routeName: string;
  } | null>(null);

  // 0–48h Heatmap & 2D/3D view state
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [heatmapVisible, setHeatmapVisible] = useState(true);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>("risk");
  const [hourIndex, setHourIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    checkHealth().then(setApiOnline);
  }, []);

  const handleAnalyze = useCallback(async (payload: AnalyzePayload) => {
    setLoading(true);
    setError(null);
    setSelectedCheckpoint(null);
    setPlaying(false);
    setHourIndex(0);
    try {
      const result = await analyzeRoutes(payload);
      setData(result);
      setSelectedRouteId(result.recommended_route_id || result.routes[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze routes.");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSelectRoute = useCallback((routeId: string) => {
    setSelectedRouteId(routeId);
    setSelectedCheckpoint(null);
  }, []);

  const handleSelectCheckpoint = useCallback((checkpoint: Checkpoint, routeName: string) => {
    setSelectedCheckpoint({ checkpoint, routeName });
  }, []);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#070B12] text-slate-100">
      <AmbientBackdrop />

      {/* Top Navigation Bar */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-slate-800/80 bg-slate-950/80 px-4 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-emerald-400 text-slate-950 shadow-lg shadow-sky-500/20">
            <Truck className="h-4.5 w-4.5 stroke-[2.4]" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-tight text-white">HaulSafe</h1>
            <p className="text-[10px] font-medium text-slate-400">
              Weather-Aware Truck Routing &amp; Corridor Risk
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {data && (
            <div className="hidden items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 font-mono text-[10px] text-slate-400 md:flex">
              <Compass className="h-3 w-3 text-sky-400" />
              <span>{data.meta.checkpoint_count} checkpoints</span>
              <span className="text-slate-700">•</span>
              <span>{data.meta.heatmap_point_count} heatmap nodes</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-300">
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline === true
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                  : apiOnline === false
                  ? "bg-red-400"
                  : "bg-slate-500"
              }`}
            />
            {apiOnline === true ? "API Online" : apiOnline === false ? "API Offline" : "Connecting"}
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Sidebar: Form + Route Comparison */}
        <aside className="sidebar-scroll flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-slate-800/80 bg-slate-950/65 p-4 backdrop-blur-md lg:w-[400px] lg:border-b-0 lg:border-r">
          <TripForm onAnalyze={handleAnalyze} loading={loading} error={error} />

          {data ? (
            <RouteCards
              routes={data.routes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={handleSelectRoute}
              recommendationReason={data.recommendation_reason}
            />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center">
              <CloudLightning className="mx-auto mb-2 h-7 w-7 text-sky-400/70" />
              <h2 className="text-sm font-semibold text-slate-200">
                Compare 3 weather-scored routes
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Enter an origin, destination, departure time, and load weight (or click a preset)
                to sample ETA-aligned forecasts every 10, 25, or 50 miles.
              </p>
              <div className="mt-3 flex items-center justify-center gap-2 text-[10px] font-mono text-slate-500">
                <Activity className="h-3 w-3 text-emerald-400" />
                OSRM + Open-Meteo · Zero API keys required
              </div>
            </div>
          )}
        </aside>

        {/* Right Full-Bleed Map / 3D Corridor Canvas */}
        <main className="relative min-h-[420px] flex-1 bg-[#070B12]">
          {viewMode === "3d" && data?.routes?.length ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                  Loading 3D Corridor…
                </div>
              }
            >
              <Corridor3DView routes={data.routes} selectedRouteId={selectedRouteId} />
            </Suspense>
          ) : (
            <RouteMap
              routes={data?.routes ?? []}
              selectedRouteId={selectedRouteId}
              onSelectRoute={handleSelectRoute}
              onSelectCheckpoint={handleSelectCheckpoint}
              origin={data?.query.origin}
              destination={data?.query.destination}
              heatmap={data?.heatmap ?? null}
              heatmapVisible={heatmapVisible}
              heatmapMetric={heatmapMetric}
              hourIndex={hourIndex}
            />
          )}

          {data?.routes?.length ? (
            <div className="absolute left-14 top-4 z-[1000] flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/90 p-1 shadow-xl backdrop-blur-xl">
              <button
                type="button"
                onClick={() => setViewMode("2d")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === "2d"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                2D Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === "3d"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                3D Corridor
              </button>
            </div>
          ) : null}

          <RiskLegend />

          {viewMode === "2d" && selectedCheckpoint && (
            <CheckpointDetail
              checkpoint={selectedCheckpoint.checkpoint}
              routeName={selectedCheckpoint.routeName}
              onClose={() => setSelectedCheckpoint(null)}
            />
          )}

          {viewMode === "2d" && data?.heatmap && (
            <HeatmapControls
              heatmap={data.heatmap}
              visible={heatmapVisible}
              onToggleVisible={() => setHeatmapVisible((v) => !v)}
              metric={heatmapMetric}
              onChangeMetric={setHeatmapMetric}
              hourIndex={hourIndex}
              onChangeHour={setHourIndex}
              playing={playing}
              onTogglePlay={() => setPlaying((p) => !p)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
