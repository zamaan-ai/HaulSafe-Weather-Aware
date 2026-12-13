from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import SimpleTestCase
from rest_framework.test import APIClient


def _fake_series(hours=72, wind=12.0, rain=0.0, snow=0.0, temp=52.0):
    base = datetime(2026, 12, 12, 0, 0, tzinfo=timezone.utc)
    times = [(base + timedelta(hours=h)).strftime("%Y-%m-%dT%H:00:00Z") for h in range(hours)]
    return {
        "times": times,
        "index_by_iso": {t: i for i, t in enumerate(times)},
        "wind_mph": [wind] * hours,
        "wind_gusts_mph": [wind + 6.0] * hours,
        "rain_in_hr": [rain] * hours,
        "snow_in_hr": [snow] * hours,
        "temp_f": [temp] * hours,
    }


class RoutingApiTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_health_endpoint(self):
        resp = self.client.get("/api/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")

    def test_analyze_rejects_cross_border_route(self):
        payload = {
            "origin": {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO", "country_code": "US"},
            "destination": {"lat": 43.6532, "lon": -79.3832, "label": "Toronto, ON", "country_code": "CA"},
            "departure_time": "2026-12-12T08:00:00Z",
            "load_weight_lbs": 35000,
            "interval_miles": 25,
        }
        resp = self.client.post("/api/routes/analyze/", data=payload, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("same country", resp.json()["detail"])

    def test_analyze_rejects_invalid_interval(self):
        payload = {
            "origin": {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO"},
            "destination": {"lat": 41.2565, "lon": -95.9345, "label": "Omaha, NE"},
            "departure_time": "2026-12-12T08:00:00Z",
            "load_weight_lbs": 35000,
            "interval_miles": 15,  # invalid; only 10, 25, 50 allowed
        }
        resp = self.client.post("/api/routes/analyze/", data=payload, format="json")
        self.assertEqual(resp.status_code, 400)

    @patch("routing_api.views.fetch_hourly_forecasts")
    @patch("routing_api.views.get_three_routes")
    def test_analyze_returns_three_ranked_routes_and_48h_heatmap(
        self, mock_routes, mock_forecasts
    ):
        mock_routes.return_value = [
            {
                "id": "route-1",
                "name": "Route 1 (Direct)",
                "coordinates": [(-105.0, 40.0), (-103.5, 40.0), (-102.0, 40.0)],
                "distance_miles": 160.0,
                "duration_minutes": 150.0,
            },
            {
                "id": "route-2",
                "name": "Route 2 (Northern Alt)",
                "coordinates": [(-105.0, 40.0), (-103.5, 40.7), (-102.0, 40.0)],
                "distance_miles": 180.0,
                "duration_minutes": 175.0,
            },
            {
                "id": "route-3",
                "name": "Route 3 (Southern Alt)",
                "coordinates": [(-105.0, 40.0), (-103.5, 39.3), (-102.0, 40.0)],
                "distance_miles": 182.0,
                "duration_minutes": 178.0,
            },
        ]
        # Give high wind on points further north/south dynamically via side effect
        mock_forecasts.side_effect = lambda points, forecast_days=7: [
            _fake_series(wind=48.0 if lat > 40.4 else 14.0) for lat, _lon in points
        ]

        payload = {
            "origin": {"lat": 40.0, "lon": -105.0, "label": "West"},
            "destination": {"lat": 40.0, "lon": -102.0, "label": "East"},
            "departure_time": "2026-12-12T08:00:00Z",
            "load_weight_lbs": 35000,  # >30k lb triggers No Travel at 48 mph!
            "interval_miles": 25,
        }
        resp = self.client.post("/api/routes/analyze/", data=payload, format="json")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(len(body["routes"]), 3)
        self.assertEqual(body["recommended_route_id"], "route-1")
        # Route 2 passed through >40.4 lat (48 mph + 35k lb -> No Travel)
        r2 = next(r for r in body["routes"] if r["id"] == "route-2")
        self.assertGreater(r2["summary"]["no_travel_miles"], 0)
        self.assertGreater(r2["summary"]["load_rule_checkpoints"], 0)
        # Heatmap covers 0..48 inclusive (49 frames)
        self.assertEqual(len(body["heatmap"]["timestamps"]), 49)
        self.assertEqual(len(body["heatmap"]["frames"]["risk"]), 49)
        self.assertEqual(len(body["heatmap"]["frames"]["wind"]), 49)
