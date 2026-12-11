# HaulSafe — Weather-Aware Truck Routing

Compare 3 real driving routes by ETA-aligned forecast weather, load-weight wind rules, and a 0–48 hour corridor heatmap.

Built with **React + TypeScript + Vite + Leaflet** and **Django 4.2 + Django REST Framework**, using zero-key public APIs (**OSRM**, **Open-Meteo**, and **OpenStreetMap Nominatim**).

## Key Features

- **3 Real Drivable Route Options:** Queries OSRM with `alternatives=3` and automatically applies perpendicular midpoint detour waypoints when fewer than 3 distinct corridors exist, ensuring 3 meaningful route alternatives.
- **ETA-Aligned Weather Sampling (10 / 25 / 50 miles):** Samples checkpoints along each route polyline every 10, 25, or 50 miles (always including origin & destination) and aligns each point to the Open-Meteo forecast hour matching the truck's **estimated arrival time** at that mile marker.
- **Exact Risk Matrix & Load Weight Rules:**
  - Evaluates Wind (`mph`), Rain (`in/hr`), and Snow (`in/hr`) at every checkpoint.
  - Applies heavy-load wind overrides (`≥55 mph → No Travel`, `45–54 mph + >30,000 lb → No Travel`, `35–44 mph + >40,000 lb → Severe`).
  - Explains the exact triggered rule(s) inside every checkpoint detail inspector.
- **Transparent Route Recommendation:** Ranks routes strictly by:
  1. Fewest **No Travel** miles *(safety gate so an impassable route is never recommended over a passable alternative)*
  2. Fewest **Severe** miles
  3. Fewest **High** miles
  4. Lowest distance-weighted **average risk**
  5. Shortest **travel time**
- **60 FPS Interactive Map & 0–48h Heatmap Slider:**
  - Leaflet Canvas rendering (`preferCanvas: true`) keeps hundreds of checkpoints smooth.
  - Precomputed 49-frame (`0h`–`48h`) weather matrix enables instantaneous client-side scrubbing and Play/Pause animation across **Risk**, **Wind**, **Rain**, and **Snow** with zero extra API calls.

## Risk Thresholds

| Condition | Low (0) | Moderate (1) | High (2) | Severe (3) | No Travel (4) |
| --- | --- | --- | --- | --- | --- |
| Wind (mph) | `< 25` | `25–34` | `35–44` | `45–54` | `≥ 55` |
| Rain (in/hr) | `< 0.10` | `0.10–0.25` | `0.25–0.50` | `0.50–1.00` | `> 1.00` |
| Snow (in/hr) | `< 0.5` | `0.5–1.0` | `1.0–2.0` | `2.0–3.0` | `> 3.0` |

**Load Rules:**
- `≥ 55 mph` → **No Travel** for any load
- `45–54 mph` + `> 30,000 lb` → **No Travel**
- `35–44 mph` + `> 40,000 lb` → **Severe**

## Quick Start (Local Development)

### 1. Backend (Django API)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py runserver 8000
```

API health check: `http://localhost:8000/api/health/`

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` directly to `http://127.0.0.1:8000`.

### 3. One-Command Docker Run

```bash
docker compose up --build
```

Open `http://localhost:3000`.

## Running Tests

### Backend Unit & Integration Tests

```bash
cd backend
.venv/bin/python manage.py test routing_api.tests --verbosity=2
```

### Frontend Type-Check & Production Build

```bash
cd frontend
npm run build
```

## Architecture & API Endpoints

- `GET /api/health/` — Service liveness probe.
- `GET /api/geocode/?q=<query>` — Debounced Nominatim geocoding proxy with TTL cache.
- `POST /api/routes/analyze/` — Accepts origin, destination, departure ISO timestamp, load weight (`lbs`), and checkpoint interval (`10` | `25` | `50`). Returns 3 ranked routes, checkpoint risk breakdowns, and the 49-frame `0–48h` heatmap payload.

Project design docs live under `docs/`:
- `docs/PLAN.md` — Stage 1: Planning & Feasibility
- `docs/SRS.md` — Stage 2: Software Requirements Specification
- `docs/DESIGN.md` — Stage 3: High-Level & Low-Level Design

## Cloud Deployment (Render Blueprint)

This repository includes a ready-to-deploy `render.yaml` Blueprint:
1. Push this repo to GitHub.
2. In Render, click **New → Blueprint** and select the repository.
3. Render automatically provisions `haulsafe-api` (Python 3.12 + Gunicorn) and `haulsafe-web` (static Vite bundle wired to `VITE_API_BASE_URL`).

## License

MIT License — see [LICENSE](LICENSE).
