import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Checkpoint, HeatmapData, HeatmapMetric, LocationPoint, RouteOption } from "../types/routing";
import { RISK_COLORS, ROUTE_PALETTE, formatEtaShort } from "../utils/riskColors";

// Ensure global L is defined before leaflet.heat (UMD plugin) is dynamically loaded.
if (typeof window !== "undefined") {
  (window as unknown as { L: typeof L }).L = L;
}

interface RouteMapProps {
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  onSelectCheckpoint: (checkpoint: Checkpoint, routeName: string) => void;
  origin?: LocationPoint;
  destination?: LocationPoint;
  heatmap: HeatmapData | null;
  heatmapVisible: boolean;
  heatmapMetric: HeatmapMetric;
  hourIndex: number;
}

const HEAT_GRADIENTS: Record<HeatmapMetric, Record<number, string>> = {
  risk: {
    0.15: "#10B981",
    0.4: "#F59E0B",
    0.65: "#F97316",
    0.85: "#EF4444",
    1.0: "#A855F7",
  },
  wind: {
    0.2: "#0EA5E9",
    0.45: "#22D3EE",
    0.7: "#F59E0B",
    0.88: "#EF4444",
    1.0: "#A855F7",
  },
  rain: {
    0.15: "#0369A1",
    0.45: "#06B6D4",
    0.75: "#38BDF8",
    1.0: "#6366F1",
  },
  snow: {
    0.15: "#334155",
    0.45: "#818CF8",
    0.75: "#C7D2FE",
    1.0: "#F8FAFC",
  },
};

export function RouteMap({
  routes,
  selectedRouteId,
  onSelectRoute,
  onSelectCheckpoint,
  origin,
  destination,
  heatmap,
  heatmapVisible,
  heatmapMetric,
  hourIndex,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const checkpointsLayerRef = useRef<L.LayerGroup | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.HeatLayer | null>(null);
  const lastHeatMetricRef = useRef<HeatmapMetric | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const lastFitSignatureRef = useRef<string>("");

  // Initialize Leaflet map once (StrictMode safe)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const renderer = L.canvas({ padding: 0.4 });
    const map = L.map(el, {
      center: [25, 10],
      zoom: 2,
      zoomControl: true,
      preferCanvas: true,
      renderer,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
      className: "haulsafe-dark-tiles",
    }).addTo(map);

    routesLayerRef.current = L.layerGroup().addTo(map);
    checkpointsLayerRef.current = L.layerGroup().addTo(map);
    pinsLayerRef.current = L.layerGroup().addTo(map);
    canvasRendererRef.current = renderer;
    mapRef.current = map;

    return () => {
      heatLayerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render route polylines, checkpoints, and origin/destination pins
  useEffect(() => {
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const cpLayer = checkpointsLayerRef.current;
    const pinsLayer = pinsLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!map || !routesLayer || !cpLayer || !pinsLayer || !renderer) return;

    routesLayer.clearLayers();
    cpLayer.clearLayers();
    pinsLayer.clearLayers();

    if (!routes.length) return;

    const bounds = L.latLngBounds([]);

    // Draw inactive routes first so the selected route sits crisply on top
    const ordered = [...routes].sort((a, b) =>
      a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0
    );

    ordered.forEach((route) => {
      const idx = routes.findIndex((r) => r.id === route.id);
      const isSelected = route.id === selectedRouteId;
      const latLngs: [number, number][] = route.geometry.map(([lon, lat]) => [lat, lon]);
      latLngs.forEach((pt) => bounds.extend(pt));

      const baseColor = route.recommended ? "#10B981" : ROUTE_PALETTE[idx % ROUTE_PALETTE.length];

      if (isSelected) {
        L.polyline(latLngs, {
          renderer,
          color: baseColor,
          weight: 10,
          opacity: 0.22,
          lineCap: "round",
          lineJoin: "round",
          interactive: false,
        }).addTo(routesLayer);
      }

      const line = L.polyline(latLngs, {
        renderer,
        color: isSelected ? baseColor : "#64748B",
        weight: isSelected ? 4.5 : 3,
        opacity: isSelected ? 0.95 : 0.45,
        dashArray: isSelected ? undefined : "6 8",
        lineCap: "round",
        lineJoin: "round",
      }).addTo(routesLayer);

      line.on("click", () => onSelectRoute(route.id));
      line.bindTooltip(
        `<div style="font-size:11px;"><strong>${route.name}</strong><br/>${route.distance_miles.toFixed(
          1
        )} mi · Avg risk ${route.summary.avg_risk.toFixed(2)}</div>`,
        { sticky: true, className: "haulsafe-tooltip" }
      );

      // Render color-coded checkpoints for the selected route on Canvas (silky smooth at 10 mi spacing)
      if (isSelected) {
        route.checkpoints.forEach((cp) => {
          const color = RISK_COLORS[cp.risk_level];
          const marker = L.circleMarker([cp.lat, cp.lon], {
            renderer,
            radius: cp.risk_level >= 3 ? 6.5 : cp.risk_level >= 2 ? 5.5 : 4.2,
            color: "#070B12",
            weight: 1.5,
            fillColor: color,
            fillOpacity: 0.95,
          }).addTo(cpLayer);

          marker.bindTooltip(
            `<div style="font-size:11px;min-width:140px;">
              <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:2px;">
                <strong>Mile ${cp.mile.toFixed(0)}</strong>
                <span style="color:${color};font-weight:700;">${cp.risk_label}</span>
              </div>
              <div style="color:#94a3b8;font-size:10px;margin-bottom:3px;">${formatEtaShort(cp.eta)}</div>
              <div style="font-family:monospace;font-size:10px;">
                Wind ${cp.wind_mph.toFixed(0)} mph · Rain ${cp.rain_in_hr.toFixed(2)}" · Snow ${cp.snow_in_hr.toFixed(2)}"
              </div>
              ${
                cp.load_rule_applied
                  ? `<div style="color:#fcd34d;font-size:10px;margin-top:2px;">⚠ Load rule applied</div>`
                  : ""
              }
            </div>`,
            { direction: "top", offset: [0, -6], className: "haulsafe-tooltip" }
          );

          marker.on("click", () => onSelectCheckpoint(cp, route.name));
        });
      }
    });

    // Origin / Destination pins
    const addPin = (pt: LocationPoint | undefined, color: string, label: string) => {
      if (!pt) return;
      const icon = L.divIcon({
        className: "",
        html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);white-space:nowrap;">
          <span style="width:14px;height:14px;border-radius:9999px;background:${color};border:2.5px solid #070B12;box-shadow:0 0 0 3px ${color}44;"></span>
          <span style="background:rgba(7,11,18,0.88);border:1px solid rgba(148,163,184,0.3);color:#f8fafc;padding:1px 6px;border-radius:6px;font-size:10px;font-weight:700;">${label}</span>
        </div>`,
        iconSize: [0, 0],
      });
      L.marker([pt.lat, pt.lon], { icon, interactive: false }).addTo(pinsLayer);
    };

    addPin(origin, "#10B981", "A · Origin");
    addPin(destination, "#F43F5E", "B · Dest");

    // Only auto-fit bounds when a new query's routes load (preserve user pan/zoom when switching routes)
    const sig = routes.map((r) => `${r.id}:${r.distance_miles}`).join("|");
    if (bounds.isValid() && sig !== lastFitSignatureRef.current) {
      lastFitSignatureRef.current = sig;
      map.fitBounds(bounds, { padding: [54, 54], maxZoom: 11 });
    }
  }, [routes, selectedRouteId, origin, destination, onSelectRoute, onSelectCheckpoint]);

  // Update 0–48h heatmap layer purely in memory (zero network calls, 60 FPS scrubbing)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!heatmap || !heatmapVisible || !heatmap.points.length) {
      if (heatLayerRef.current) {
        map.removeLayer(heatLayerRef.current);
        heatLayerRef.current = null;
      }
      return;
    }

    const safeHour = Math.min(Math.max(0, hourIndex), heatmap.timestamps.length - 1);
    const frame = heatmap.frames[heatmapMetric]?.[safeHour] ?? [];
    const maxVal =
      heatmapMetric === "risk"
        ? 4.0
        : heatmapMetric === "wind"
        ? Math.max(45.0, heatmap.max_values.wind)
        : heatmapMetric === "rain"
        ? Math.max(0.5, heatmap.max_values.rain)
        : Math.max(1.5, heatmap.max_values.snow);

    const tuples: L.HeatLatLngTuple[] = heatmap.points.map(([lat, lon], idx) => {
      const raw = frame[idx] ?? 0;
      // Show subtle baseline corridor presence for risk=0, stronger glow as severity increases
      const normalized =
        heatmapMetric === "risk"
          ? Math.min(1, Math.max(0.14, raw / 4.0))
          : Math.min(1, Math.max(0.08, raw / maxVal));
      return [lat, lon, normalized];
    });

    const options: L.HeatMapOptions = {
      radius: 36,
      blur: 28,
      minOpacity: 0.22,
      max: 1.0,
      gradient: HEAT_GRADIENTS[heatmapMetric],
    };

    let cancelled = false;

    const applyHeatmap = async () => {
      if (!heatLayerRef.current) {
        await import("leaflet.heat");
        if (cancelled || !mapRef.current) return;
        heatLayerRef.current = L.heatLayer(tuples, options).addTo(mapRef.current);
        lastHeatMetricRef.current = heatmapMetric;
      } else {
        if (lastHeatMetricRef.current !== heatmapMetric) {
          heatLayerRef.current.setOptions(options);
          lastHeatMetricRef.current = heatmapMetric;
        }
        heatLayerRef.current.setLatLngs(tuples);
      }
    };

    applyHeatmap();

    return () => {
      cancelled = true;
    };
  }, [heatmap, heatmapVisible, heatmapMetric, hourIndex]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Interactive truck routing map" />;
}
