# Stage 1: Planning & Feasibility — HaulSafe (Weather-Aware Truck Routing)

## 1. Problem Statement & Goal
Truck drivers and dispatchers need to pick the safest, most efficient driving route considering **forecast weather at each checkpoint's exact ETA**, **load weight wind-sensitivity rules**, and **travel time**. Static weather overlays mislead drivers because a storm may arrive *after* the truck passes or *right as* the truck hits a mountain pass.

**HaulSafe** solves this by:
1. Generating **3 real drivable route alternatives** between any origin and destination.
2. Sampling weather at **10 / 25 / 50 mile checkpoints** aligned to the truck's **ETA** at each point.
3. Applying the exact **weather & load-weight risk matrix** to classify every segment.
4. Ranking and recommending the best route by `(no_travel_miles, severe_miles, high_miles, avg_risk, duration_minutes)`.
5. Rendering all routes, checkpoints, ETAs, risk breakdowns, and a **0–48 hour corridor weather heatmap slider** at 60 FPS on an interactive map.

## 2. Target Users
- Over-the-road (OTR) truck drivers checking route safety before dispatch.
- Freight dispatchers comparing heavy-load (>30,000 lb / >40,000 lb) exposure to crosswinds, heavy rain, and snow.

## 3. Feasibility & API Strategy (Zero-Key, Reliable)
| Capability | Provider | Auth Required | Limits / Mitigation |
|---|---|---|---|
| Geocoding & Autocomplete | **Nominatim (OpenStreetMap)** + curated US hub presets | None (User-Agent header required) | Backend proxy + TTL cache + debounce (350ms) to respect 1 req/s policy |
| Routing (3 options) | **OSRM Public API** (`router.project-osrm.org`) | None | Request `alternatives=3`; if <3 distinct routes returned, compute perpendicular waypoint-offset detours and re-query OSRM |
| Weather Forecasts (0–48h+) | **Open-Meteo Forecast API** | None | Batched multi-coordinate GET requests (`latitude=a,b,...&longitude=x,y,...`), chunked to ≤40 points per request, in-memory TTL cache (15 min) |
| Map Tiles & Heatmap | **Leaflet** (Canvas renderer) + **CARTO Dark/Positron** + **leaflet.heat** | None | Pure client-side Canvas rendering for 60 FPS slider scrubbing with zero extra API calls |

## 4. MVP Scope (Locked)
### Must-Have (MVP)
- Inputs: Origin, Destination (autocomplete + presets), Departure date/time, Load weight (lbs), Sampling interval (`10` / `25` / `50` miles).
- 3 real route options with geometry, distance, duration, ETA timeline.
- Checkpoint weather sampling aligned to ETA at each mile marker.
- Exact weather threshold table (Wind, Rain, Snow) + Load weight override rules + triggered rule explanation.
- Strict route recommendation logic with tie-breaker transparency.
- Interactive map with all 3 routes, color-coded checkpoints (canvas markers), tooltips/detail popover, route selector.
- Corridor weather heatmap with **0–48 hour forecast slider**, Play/Pause animation, and metric toggle (Risk / Wind / Rain / Snow).
- Full automated unit + API integration tests for risk engine, sampling, recommendation, and Django endpoints.
- One-command local startup (`docker-compose` / scripts) + cloud deploy configs (`render.yaml`, `Dockerfile`).

### Out-of-Scope / Later
- User accounts / auth / trip persistence DB (unnecessary overhead; assessment explicitly says *"Prioritize correctness and clarity over extra features"*).
- Turn-by-turn voice navigation or real-time GPS tracking.
- Commercial truck-height/bridge-restriction routing APIs.

## 5. Top Technical Risks & Mitigations
1. **OSRM returns < 3 routes on direct interstate corridors (e.g., Dallas→Houston):** Mitigated by automatic perpendicular midpoint detour via-points to generate 2nd/3rd real drivable alternatives, deduplicated by similarity.
2. **Very long cross-country routes at 10-mile spacing (e.g., 200+ checkpoints):** Mitigated by (a) batching Open-Meteo coordinates in chunks of 40, (b) deduplicating nearby corridor points for the heatmap grid, and (c) rendering markers on Leaflet Canvas (`preferCanvas: true`).
3. **Open-Meteo hourly forecast horizon vs. future departure dates:** Mitigated by fetching `forecast_days=7` (168 hours) and capping departure validation with clear user-friendly error messages if outside forecast range.
4. **Slow slider dragging on heatmap:** Mitigated by pre-computing the full 48-hour forecast matrix on the backend once per analysis and swapping the `leaflet.heat` data array in-memory in `<2ms` on the frontend.

## 6. Success Criteria
- Every assessment requirement verified end-to-end with real live API data.
- Risk rules unit-tested across every boundary value (24.9, 25, 34.9, 35, 44.9, 45, 54.9, 55 mph; rain/snow boundaries; 30k and 40k lb load rules).
- Clean 60 FPS map interaction and 0–48h heatmap scrubbing.
- Zero TypeScript errors, clean production build, passing Django test suite.
