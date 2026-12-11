from django.test import SimpleTestCase

from routing_api.services.geometry import (
    compute_detour_waypoint,
    deduplicate_corridor_points,
    haversine_miles,
    routes_are_similar,
    sample_checkpoints,
)


class GeometryTests(SimpleTestCase):
    def test_haversine_denver_to_omaha(self):
        dist = haversine_miles(39.7392, -104.9903, 41.2565, -95.9345)
        self.assertGreater(dist, 470)
        self.assertLess(dist, 510)

    def test_sample_checkpoints_conserves_total_distance(self):
        coords = [(-104.9903, 39.7392), (-100.5, 40.5), (-95.9345, 41.2565)]
        for interval in (10, 25, 50):
            cps, total = sample_checkpoints(coords, interval)
            self.assertGreaterEqual(len(cps), 3)
            self.assertEqual(cps[0]["mile"], 0.0)
            self.assertAlmostEqual(cps[-1]["mile"], total, places=1)
            seg_sum = sum(cp["segment_miles"] for cp in cps)
            self.assertAlmostEqual(seg_sum, total, places=1)

    def test_detour_waypoint_shifts_perpendicularly(self):
        north = compute_detour_waypoint((40.0, -100.0), (40.0, -90.0), offset_fraction=0.2)
        south = compute_detour_waypoint((40.0, -100.0), (40.0, -90.0), offset_fraction=-0.2)
        self.assertGreater(north[0], 40.0)
        self.assertLess(south[0], 40.0)

    def test_route_similarity_detection(self):
        r1 = [(-105.0, 40.0), (-100.0, 40.0), (-95.0, 40.0)]
        r_same = [(-105.0, 40.0), (-100.0, 40.02), (-95.0, 40.0)]
        r_diff = [(-105.0, 40.0), (-100.0, 41.5), (-95.0, 40.0)]
        self.assertTrue(routes_are_similar(r1, r_same))
        self.assertFalse(routes_are_similar(r1, r_diff))

    def test_deduplicate_corridor_points(self):
        pts = [(40.0, -100.0), (40.01, -100.01), (41.0, -100.0)]
        kept = deduplicate_corridor_points(pts, min_spacing_miles=15.0)
        self.assertEqual(len(kept), 2)
