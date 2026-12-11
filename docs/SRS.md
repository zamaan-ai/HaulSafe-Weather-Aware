# Stage 2: Software Requirements Specification (SRS) — HaulSafe

## 1. Functional Requirements (FR)

### FR-1: Trip Input & Geocoding
- User can enter **Origin** and **Destination** (text search with debounced autocomplete powered by `/api/geocode/?q=...`, plus quick-select example corridors for rapid evaluation).
- User can pick **Departure Date/Time** (ISO datetime, defaults to current rounded hour).
- User can enter **Load Weight** in pounds (`0` – `120,000` lb, numeric validation).
- User can choose **Checkpoint Sampling Interval**: `10`, `25`, or `50` miles (default `25`).

### FR-2: Route Generation (3 Options)
- Backend endpoint `POST /api/routes/analyze/` generates **up to 3 distinct drivable routes** (targeting exactly 3 via OSRM alternatives + perpendicular detour fallback).
- Each route includes:
  - `id`, `name` (e.g., `Route 1 (Direct)`, `Route 2 (Northern Alt)`, `Route 3 (Southern Alt)`)
  - `geometry`: GeoJSON LineString coordinates (`[[lon, lat], ...]`, simplified appropriately for fast transfer while preserving corridor fidelity)
  - `distance_miles`: float
  - `duration_minutes`: float
  - `eta_arrival`: ISO 8601 timestamp

### FR-3: ETA-Aligned Checkpoint Sampling
- Along each route polyline, generate checkpoints every `interval_miles` (`10`, `25`, or `50` miles), always including mile `0` (Origin) and `total_miles` (Destination).
- Compute cumulative distance and ETA at each checkpoint:
  `eta(c) = departure_time + (distance_c / total_distance) * total_duration`.
- Query Open-Meteo hourly forecast at each checkpoint's `(lat, lon)` and select the forecast hour closest to `eta(c)`.
- Units:
  - Wind speed: `mph`
  - Rain: `in/hr`
  - Snow: `in/hr` (converted from Open-Meteo `cm/hr` via `/ 2.54`)
  - Temperature: `°F`

### FR-4: Weather & Load Risk Classification
Every checkpoint is classified into one of 5 ordered levels:
`0 = Low`, `1 = Moderate`, `2 = High`, `3 = Severe`, `4 = No Travel`.

| Condition | Low (0) | Moderate (1) | High (2) | Severe (3) | No Travel (4) |
|---|---|---|---|---|---|
| Wind (mph) | `< 25` | `25–34.99` | `35–44.99` | `45–54.99` | `≥ 55` |
| Rain (in/hr) | `< 0.10` | `0.10–0.249` | `0.25–0.499` | `0.50–1.00` | `> 1.00` |
| Snow (in/hr) | `< 0.50` | `0.50–0.999` | `1.00–1.999` | `2.00–3.00` | `> 3.00` |

**Load Weight Override Rules** (applied to wind speed):
- `wind_mph >= 55` → `No Travel (4)` for any load.
- `45 <= wind_mph < 55` AND `load_weight_lbs > 30000` → `No Travel (4)`.
- `35 <= wind_mph < 45` AND `load_weight_lbs > 40000` → `Severe (3)`.

Final checkpoint risk = `max(wind_level, rain_level, snow_level, load_override_level)`.
Every checkpoint stores `triggered_rules: string[]` explaining the exact dominant reason(s).

### FR-5: Segment Mile Aggregation & Route Recommendation
- Each checkpoint represents its segment length (`segment_miles`), summing to `total_distance_miles`.
- Aggregate per route: `low_miles`, `moderate_miles`, `high_miles`, `severe_miles`, `no_travel_miles`, `avg_risk` (distance-weighted mean of risk level `0–4`), `max_risk`, `max_wind_mph`, `total_rain_in`, `total_snow_in`.
- **Ranking order (ascending)**:
  1. `no_travel_miles` (safety gate so an impassable route is never recommended over a passable one)
  2. `severe_miles`
  3. `high_miles`
  4. `avg_risk`
  5. `duration_minutes`
- Mark the #1 ranked route with `recommended: true` and provide a human-readable `recommendation_reason`.

### FR-6: Interactive Map Visualization
- Display all 3 routes simultaneously with distinct colors and emphasis on the recommended/selected route.
- Display checkpoints as color-coded markers on a Leaflet Canvas layer.
- Clicking a route card or polyline highlights that route and focuses its checkpoints.
- Clicking or hovering a checkpoint displays: Mile marker, ETA (local formatted), Wind, Rain, Snow, Temp, Risk badge, and Load Rule trigger text.
- Summary cards show side-by-side comparison of all 3 routes (distance, ETA, duration, risk bar breakdown, average risk, Severe/High/No-Travel miles).

### FR-7: 0–48 Hour Corridor Weather Heatmap Slider
- Backend returns a `heatmap` payload containing:
  - `timestamps`: array of 49 ISO timestamps (`hour_offset` `0..48` starting from departure time).
  - `points`: deduplicated corridor grid points `[lat, lon]` sampled across all 3 route corridors.
  - `values`: compact numeric arrays per metric (`risk`, `wind`, `rain`, `snow`) indexed by `[hour_index][point_index]` (or transposed `[point_index][hour_index]`) for instant client-side frame slicing.
- Frontend provides:
  - Toggle to show/hide heatmap layer.
  - Metric selector: **Risk**, **Wind**, **Rain**, **Snow**.
  - **0–48 hour slider** with hour label + formatted timestamp.
  - **Play / Pause** animation button cycling smoothly through hours `0 → 48`.

### FR-8: Health Check & Error Handling
- `GET /api/health/` returns `{ "status": "ok", "service": "haulsafe-api" }`.
- Clear HTTP `400` validation errors for missing/invalid origin, destination, date, load weight, or interval.
- Graceful HTTP `502` / `503` errors with clear messages if upstream routing/weather APIs time out or fail.

## 2. Non-Functional Requirements (NFR)
- **NFR-1 Performance**: End-to-end route analysis completes in `< 6s` for typical regional trips (`< 1,000 miles`) using batched Open-Meteo requests and in-memory TTL caching.
- **NFR-2 Heatmap Smoothness**: Scrubbing the 0–48h slider executes purely in memory with zero network calls and updates the Canvas heatmap in `< 16ms` (60 FPS target).
- **NFR-3 Code Quality**: Clean separation of pure domain logic (`risk.py`, `geometry.py`, `recommendation.py`) from HTTP clients (`routing.py`, `weather.py`, `geocoding.py`) and Django views.
- **NFR-4 Security & Hygiene**: No hardcoded secrets, CORS configured via environment variable, strict input validation on backend serializers, `.env.example` committed.
- **NFR-5 Accessibility & Motion**: Respect `prefers-reduced-motion: reduce`, high-contrast readable typography, keyboard-accessible controls.
- **NFR-6 Portability**: Python 3.9+ / Django 4.2 LTS + React 18/19 + Vite + TypeScript; deployable via Docker or Render/Vercel.
