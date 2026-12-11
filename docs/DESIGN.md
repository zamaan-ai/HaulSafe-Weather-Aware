# Stage 3: System Design (HLD & LLD) — HaulSafe

## 1. High-Level Architecture (HLD)

```text
+-------------------------------------------------------------------+
|                   React + Vite + TypeScript UI                    |
|  - Trip Form (Origin, Dest, Departure, Load lbs, 10/25/50 mi)     |
|  - Route Comparison Cards (GSAP reveal + React Bits styling)      |
|  - Leaflet Map (Canvas routes + checkpoints + tooltip/popup)      |
|  - 0–48h Heatmap Layer (leaflet.heat, zero-lag in-memory frames)  |
+------------------------------+------------------------------------+
                               | REST JSON (VITE_API_BASE_URL)
                               v
+-------------------------------------------------------------------+
|                    Django 4.2 + DRF Backend API                   |
|  GET  /api/health/            -> Liveness check                   |
|  GET  /api/geocode/?q=...     -> Debounced Nominatim proxy        |
|  POST /api/routes/analyze/    -> Full route + weather + risk      |
|                                                                   |
|  Services (pure domain logic isolated from I/O):                  |
|   - services/geocoding.py     (Nominatim + TTL cache)             |
|   - services/routing.py       (OSRM + 3-route detour fallback)    |
|   - services/geometry.py      (Haversine, polyline sampling)      |
|   - services/weather.py       (Open-Meteo batched fetcher)        |
|   - services/risk.py          (Exact PDF thresholds + load rules) |
|   - services/recommendation.py(Strict tuple ranking + summary)    |
+-------+--------------------------+------------------------+-------+
        |                          |                        |
        v                          v                        v
  Nominatim OSM             OSRM Routing API          Open-Meteo API
 (Geocoding/Search)        (3 real routes)         (Hourly 0–168h wx)
```

## 2. Low-Level Design (LLD)

### 2.1 Directory Layout
```text
weather-aware-truck-routing/
├── docs/
│   ├── PLAN.md
│   ├── SRS.md
│   └── DESIGN.md
├── backend/
│   ├── manage.py
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── haulsafe_backend/
│   │   ├── settings.py
│   │   ├── urls.py
│   │   └── wsgi.py
│   └── routing_api/
│       ├── apps.py
│       ├── urls.py
│       ├── serializers.py
│       ├── views.py
│       ├── services/
│       │   ├── __init__.py
│       │   ├── geometry.py
│       │   ├── risk.py
│       │   ├── recommendation.py
│       │   ├── geocoding.py
│       │   ├── routing.py
│       │   └── weather.py
│       └── tests/
│           ├── __init__.py
│           ├── test_risk.py
│           ├── test_geometry.py
│           ├── test_recommendation.py
│           └── test_api.py
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   └── src/
│       ├── main.tsx
│       ├── index.css
│       ├── App.tsx
│       ├── types/
│       │   └── routing.ts
│       ├── api/
│       │   └── client.ts
│       ├── utils/
│       │   └── riskColors.ts
│       └── components/
│           ├── ui/
│           │   ├── AmbientBackdrop.tsx   (Vanta.js FOG/NET w/ cleanup)
│           │   ├── SpotlightCard.tsx     (React Bits style card)
│           │   └── RiskBadge.tsx
│           ├── TripForm.tsx
│           ├── RouteCards.tsx
│           ├── RouteMap.tsx
│           ├── CheckpointDetail.tsx
│           ├── HeatmapControls.tsx
│           └── RiskLegend.tsx
├── .env.example
├── .gitignore
├── docker-compose.yml
├── render.yaml
├── LICENSE
└── README.md
```

### 2.2 Core API Contract: `POST /api/routes/analyze/`

**Request Body**:
```json
{
  "origin": { "lat": 39.7392, "lon": -104.9903, "label": "Denver, CO" },
  "destination": { "lat": 41.2565, "lon": -95.9345, "label": "Omaha, NE" },
  "departure_time": "2026-12-12T08:00:00Z",
  "load_weight_lbs": 42000,
  "interval_miles": 25
}
```

**Response Body (200 OK)**:
```json
{
  "query": {
    "origin": { "lat": 39.7392, "lon": -104.9903, "label": "Denver, CO" },
    "destination": { "lat": 41.2565, "lon": -95.9345, "label": "Omaha, NE" },
    "departure_time": "2026-12-12T08:00:00+00:00",
    "load_weight_lbs": 42000,
    "interval_miles": 25
  },
  "recommended_route_id": "route-2",
  "recommendation_reason": "Route 2 has the fewest No Travel (0.0 mi), Severe (0.0 mi), and High (25.0 mi) miles with an average risk score of 0.34.",
  "routes": [
    {
      "id": "route-1",
      "name": "Route 1 (Direct)",
      "recommended": false,
      "rank": 2,
      "distance_miles": 538.4,
      "duration_minutes": 482.1,
      "eta_arrival": "2026-12-12T16:02:06+00:00",
      "geometry": [[ -104.9903, 39.7392 ]],
      "summary": {
        "low_miles": 410.0,
        "moderate_miles": 78.4,
        "high_miles": 25.0,
        "severe_miles": 25.0,
        "no_travel_miles": 0.0,
        "avg_risk": 0.62,
        "max_risk_level": 3,
        "max_risk_label": "Severe",
        "max_wind_mph": 42.3,
        "max_rain_in_hr": 0.04,
        "max_snow_in_hr": 0.12
      },
      "checkpoints": [
        {
          "index": 0,
          "mile": 0.0,
          "segment_miles": 12.5,
          "lat": 39.7392,
          "lon": -104.9903,
          "eta": "2026-12-12T08:00:00+00:00",
          "wind_mph": 12.4,
          "wind_gusts_mph": 19.2,
          "rain_in_hr": 0.0,
          "snow_in_hr": 0.0,
          "temp_f": 38.5,
          "risk_level": 0,
          "risk_label": "Low",
          "base_risk_level": 0,
          "load_rule_applied": false,
          "triggered_rules": ["All conditions within Low thresholds"]
        }
      ]
    }
  ],
  "heatmap": {
    "timestamps": ["2026-12-12T08:00:00+00:00"],
    "points": [[39.7392, -104.9903]],
    "frames": {
      "risk": [[0.0]],
      "wind": [[12.4]],
      "rain": [[0.0]],
      "snow": [[0.0]]
    },
    "max_values": { "risk": 4.0, "wind": 60.0, "rain": 1.2, "snow": 3.5 }
  },
  "meta": {
    "routing_provider": "OSRM",
    "weather_provider": "Open-Meteo",
    "generated_at": "2026-12-12T03:45:00+00:00",
    "checkpoint_count": 68,
    "heatmap_point_count": 36
  }
}
```

### 2.3 Frontend Visual & Motion Design
- **Theme**: High-contrast dark dispatch console (`#070B12` slate-navy canvas, `#0F172A` elevated glass panels, crisp borders, high-visibility semantic risk colors:
  - Low: `#10B981` (Emerald)
  - Moderate: `#F59E0B` (Amber)
  - High: `#F97316` (Orange)
  - Severe: `#EF4444` (Red)
  - No Travel: `#A855F7` (Magenta/Purple — unmistakably distinct from Severe Red)
- **Layout**:
  - Compact top header with app wordmark (`HaulSafe`), brief tagline, and live API status dot.
  - Full-height responsive split workspace:
    - **Left Sidebar (`~400px`)**: Compact Trip Input Form (with quick corridor presets like `Denver → Omaha`, `Chicago → Atlanta`, `Seattle → Salt Lake`), Recommendation Banner, and 3 interactive Route Summary Cards with stacked risk-proportion bars.
    - **Main Right Canvas (Flex)**: Full-bleed Leaflet map (`preferCanvas: true`), floating **Risk Legend** (top-right), floating **0–48h Weather Heatmap Slider** + Play/Pause + metric pills (bottom-center), and slide-in **Checkpoint Inspector** card on marker click.
- **Animation Stack**:
  - `AmbientBackdrop` using `vanta` + `three` subtly behind the empty/header area with strict `effect.destroy()` cleanup and `prefers-reduced-motion` fallback.
  - `SpotlightCard` (React Bits style) for route comparison cards with clean mouse-tracking spotlight border.
  - `gsap` + `@gsap/react` (`useGSAP`) for crisp card entrances and smooth active-route transitions.

### 2.4 Segment Miles Allocation
Using midpoint (Voronoi) intervals along the route ensures exact sum conservation:
- Checkpoint `0`: `[0, d_1 / 2]`
- Checkpoint `i`: `[(d_i - d_{i-1}) / 2 + (d_{i+1} - d_i) / 2]`
- Last checkpoint `n-1`: `[(d_{n-1} - d_{n-2}) / 2]`
Total `sum(segment_miles) == total_distance_miles` to floating-point precision.
