from django.test import SimpleTestCase

from routing_api.services.recommendation import rank_and_recommend


def _make_route(rid, name, no_travel, severe, high, avg_risk, duration_min):
    return {
        "id": rid,
        "name": name,
        "duration_minutes": duration_min,
        "summary": {
            "no_travel_miles": no_travel,
            "severe_miles": severe,
            "high_miles": high,
            "avg_risk": avg_risk,
        },
    }


class RecommendationRankingTests(SimpleTestCase):
    def test_prefers_zero_no_travel_over_shorter_duration(self):
        routes = [
            _make_route("r1", "Route 1", 25, 0, 0, 0.2, 200),
            _make_route("r2", "Route 2", 0, 10, 0, 0.5, 400),
        ]
        _, winner_id, reason = rank_and_recommend(routes)
        self.assertEqual(winner_id, "r2")
        self.assertIn("Route 2", reason)

    def test_prefers_fewest_severe_miles(self):
        routes = [
            _make_route("r1", "Route 1", 0, 25, 0, 0.3, 300),
            _make_route("r2", "Route 2", 0, 0, 50, 0.8, 450),
        ]
        _, winner_id, _ = rank_and_recommend(routes)
        self.assertEqual(winner_id, "r2")

    def test_prefers_fewest_high_miles_when_severe_tied(self):
        routes = [
            _make_route("r1", "Route 1", 0, 0, 25, 0.3, 300),
            _make_route("r2", "Route 2", 0, 0, 0, 0.6, 400),
        ]
        _, winner_id, _ = rank_and_recommend(routes)
        self.assertEqual(winner_id, "r2")

    def test_prefers_lowest_avg_risk_when_severe_and_high_tied(self):
        routes = [
            _make_route("r1", "Route 1", 0, 0, 0, 0.55, 300),
            _make_route("r2", "Route 2", 0, 0, 0, 0.22, 360),
        ]
        _, winner_id, _ = rank_and_recommend(routes)
        self.assertEqual(winner_id, "r2")

    def test_prefers_shortest_duration_when_all_risk_tied(self):
        routes = [
            _make_route("r1", "Route 1", 0, 0, 0, 0.25, 420),
            _make_route("r2", "Route 2", 0, 0, 0, 0.25, 380),
        ]
        _, winner_id, reason = rank_and_recommend(routes)
        self.assertEqual(winner_id, "r2")
        self.assertIn("shorter travel time", reason)
