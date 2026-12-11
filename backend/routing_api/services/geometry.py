"""Pure geospatial math helpers for polyline sampling, detours, and corridor grids."""

import math
from typing import Dict, List, Sequence, Tuple

EARTH_RADIUS_MILES = 3958.7613
LonLat = Tuple[float, float]


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in statute miles between two WGS84 points."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_MILES * c


def cumulative_distances_miles(coords: Sequence[LonLat]) -> List[float]:
    """Return cumulative distance in miles along a [lon, lat] polyline."""
    if not coords:
        return []
    cum = [0.0]
    for i in range(1, len(coords)):
        lon1, lat1 = coords[i - 1]
        lon2, lat2 = coords[i]
        cum.append(cum[-1] + haversine_miles(lat1, lon1, lat2, lon2))
    return cum


def _interpolate_point(p1: LonLat, p2: LonLat, fraction: float) -> LonLat:
    """Linearly interpolate between two [lon, lat] points."""
    fraction = max(0.0, min(1.0, fraction))
    return (
        p1[0] + (p2[0] - p1[0]) * fraction,
        p1[1] + (p2[1] - p1[1]) * fraction,
    )


def allocate_segment_miles(mile_marks: Sequence[float], total_miles: float) -> List[float]:
    """Allocate route mileage across checkpoints using midpoint intervals.

    Guarantees sum(segment_miles) == total_miles.
    """
    n = len(mile_marks)
    if n == 0:
        return []
    if n == 1:
        return [round(total_miles, 2)]

    segments: List[float] = []
    for i in range(n):
        left = 0.0 if i == 0 else (mile_marks[i - 1] + mile_marks[i]) / 2.0
        right = total_miles if i == n - 1 else (mile_marks[i] + mile_marks[i + 1]) / 2.0
        segments.append(max(0.0, right - left))
    return segments


def sample_checkpoints(
    coords: Sequence[LonLat],
    interval_miles: float,
    max_checkpoints: int = 120,
) -> Tuple[List[Dict[str, float]], float]:
    """Sample checkpoints every `interval_miles` along a [lon, lat] route polyline.

    Always includes mile 0 (origin) and total_miles (destination). If a very long
    route exceeds `max_checkpoints`, scales the effective step cleanly so API
    latency remains predictable while keeping origin and destination exact.
    """
    if len(coords) < 2:
        if not coords:
            return [], 0.0
        lon, lat = coords[0]
        return [{"index": 0, "mile": 0.0, "segment_miles": 0.0, "lat": lat, "lon": lon}], 0.0

    cum = cumulative_distances_miles(coords)
    total_miles = cum[-1]
    if total_miles <= 0.01:
        lon, lat = coords[0]
        return [{"index": 0, "mile": 0.0, "segment_miles": 0.0, "lat": lat, "lon": lon}], 0.0

    step = float(interval_miles)
    if total_miles / step > max_checkpoints - 2:
        step = total_miles / max(1, max_checkpoints - 2)

    targets: List[float] = [0.0]
    d = step
    while d < total_miles - 1e-6:
        targets.append(d)
        d += step
    targets.append(total_miles)

    raw_points: List[Tuple[float, float, float]] = []
    seg_idx = 0
    for target in targets:
        while seg_idx < len(cum) - 2 and cum[seg_idx + 1] < target:
            seg_idx += 1
        d0, d1 = cum[seg_idx], cum[seg_idx + 1]
        span = d1 - d0
        frac = 0.0 if span <= 1e-9 else (target - d0) / span
        lon, lat = _interpolate_point(coords[seg_idx], coords[seg_idx + 1], frac)
        raw_points.append((target, lat, lon))

    segments = allocate_segment_miles([p[0] for p in raw_points], total_miles)
    checkpoints = [
        {
            "index": idx,
            "mile": round(mile, 2),
            "segment_miles": round(seg_m, 2),
            "lat": round(lat, 5),
            "lon": round(lon, 5),
        }
        for idx, ((mile, lat, lon), seg_m) in enumerate(zip(raw_points, segments))
    ]
    return checkpoints, total_miles


def compute_detour_waypoint(
    origin: Tuple[float, float],
    destination: Tuple[float, float],
    offset_fraction: float,
    along_fraction: float = 0.5,
) -> Tuple[float, float]:
    """Compute a perpendicular offset waypoint (lat, lon) to force an alternate route.

    `origin` and `destination` are (lat, lon). Positive `offset_fraction` shifts
    to the left of the heading vector; negative shifts to the right.
    """
    lat1, lon1 = origin
    lat2, lon2 = destination
    mid_lat = lat1 + (lat2 - lat1) * along_fraction
    mid_lon = lon1 + (lon2 - lon1) * along_fraction

    cos_lat = max(0.2, math.cos(math.radians(mid_lat)))
    dx = (lon2 - lon1) * cos_lat
    dy = lat2 - lat1
    length = math.hypot(dx, dy)
    if length < 1e-6:
        return (mid_lat, mid_lon)

    # Perpendicular unit vector
    px = -dy / length
    py = dx / length
    offset_deg = length * offset_fraction
    detour_lat = max(-85.0, min(85.0, mid_lat + py * offset_deg))
    detour_lon = max(-180.0, min(180.0, mid_lon + (px * offset_deg) / cos_lat))
    return (round(detour_lat, 5), round(detour_lon, 5))


def simplify_polyline(coords: Sequence[LonLat], max_points: int = 450) -> List[List[float]]:
    """Downsample a polyline uniformly to keep JSON payloads light and map rendering crisp."""
    n = len(coords)
    if n <= max_points:
        return [[round(lon, 5), round(lat, 5)] for lon, lat in coords]
    stride = (n - 1) / (max_points - 1)
    result = []
    for i in range(max_points):
        idx = int(round(i * stride))
        lon, lat = coords[min(idx, n - 1)]
        result.append([round(lon, 5), round(lat, 5)])
    return result


def route_signature(coords: Sequence[LonLat], samples: int = 12) -> List[Tuple[float, float]]:
    """Sample coarse waypoints along a route to detect duplicate alternatives."""
    if len(coords) < 2:
        return [(c[1], c[0]) for c in coords]
    step = (len(coords) - 1) / max(1, samples - 1)
    return [
        (coords[int(round(i * step))][1], coords[int(round(i * step))][0])
        for i in range(samples)
    ]


def routes_are_similar(coords_a: Sequence[LonLat], coords_b: Sequence[LonLat], threshold_miles: float = 8.0) -> bool:
    """Return True if two routes largely overlap across their middle corridor."""
    sig_a = route_signature(coords_a)
    sig_b = route_signature(coords_b)
    if len(sig_a) != len(sig_b) or len(sig_a) < 4:
        return False
    # Compare interior points (ignore origin/destination endpoints)
    interior = range(1, len(sig_a) - 1)
    dists = [
        haversine_miles(sig_a[i][0], sig_a[i][1], sig_b[i][0], sig_b[i][1])
        for i in interior
    ]
    avg_dist = sum(dists) / len(dists)
    max_dist = max(dists)
    return avg_dist < threshold_miles and max_dist < threshold_miles * 2.2


def deduplicate_corridor_points(
    points: Sequence[Tuple[float, float]],
    min_spacing_miles: float = 18.0,
    max_points: int = 60,
) -> List[Tuple[float, float]]:
    """Reduce route sample points into a evenly spaced deduplicated corridor set for heatmaps."""
    if not points:
        return []
    kept: List[Tuple[float, float]] = []
    for lat, lon in points:
        if all(haversine_miles(lat, lon, klat, klon) >= min_spacing_miles for klat, klon in kept):
            kept.append((round(lat, 4), round(lon, 4)))
            if len(kept) >= max_points:
                break
    return kept
