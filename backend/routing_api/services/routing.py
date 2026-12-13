"""OSRM routing client that guarantees up to 3 distinct drivable route alternatives."""

import json
import logging
import shutil
import ssl
import subprocess
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, List, Tuple
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.core.cache import cache

from .geometry import compute_detour_waypoint, routes_are_similar

logger = logging.getLogger(__name__)

METERS_PER_MILE = 1609.344
_USE_CURL_FOR_OSRM = "LibreSSL 2.8" in ssl.OPENSSL_VERSION and bool(shutil.which("curl"))
_HTTP_SESSION = requests.Session()


class RoutingError(RuntimeError):
    """Raised when upstream routing fails or returns no drivable paths."""


def _fetch_osrm(
    waypoints: List[Tuple[float, float]],
    alternatives: bool = False,
) -> List[Dict]:
    """Fetch route(s) from OSRM. Waypoints are (lat, lon) tuples."""
    coord_str = ";".join(f"{lon:.5f},{lat:.5f}" for lat, lon in waypoints)
    url = f"{settings.OSRM_BASE_URL}/route/v1/driving/{coord_str}"
    params = {
        "overview": "full",
        "geometries": "geojson",
        "alternatives": "3" if alternatives else "false",
        "steps": "false",
    }
    if _USE_CURL_FOR_OSRM:
        curl_bin = shutil.which("curl")
        full_url = f"{url}?{urlencode(params)}"
        try:
            proc = subprocess.run(
                [
                    curl_bin,
                    "-sfS",
                    "--max-time",
                    str(int(settings.HTTP_TIMEOUT_SECONDS)),
                    "-A",
                    settings.NOMINATIM_USER_AGENT,
                    full_url,
                ],
                capture_output=True,
                text=True,
                check=True,
            )
            data = json.loads(proc.stdout)
        except (subprocess.SubprocessError, ValueError) as exc:
            logger.warning("OSRM curl request failed: %s", exc)
            raise RoutingError(f"Routing service unavailable: {exc}") from exc
    else:
        try:
            resp = _HTTP_SESSION.get(
                url,
                params=params,
                headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
                timeout=settings.HTTP_TIMEOUT_SECONDS,
            )
            resp.raise_for_status()
            data = resp.json()
        except requests.RequestException as exc:
            logger.warning("OSRM request failed: %s", exc)
            raise RoutingError(f"Routing service unavailable: {exc}") from exc

    if data.get("code") != "Ok" or not data.get("routes"):
        return []

    parsed: List[Dict] = []
    for raw in data["routes"]:
        coords = raw.get("geometry", {}).get("coordinates", [])
        if len(coords) < 2:
            continue
        parsed.append(
            {
                "coordinates": [(float(c[0]), float(c[1])) for c in coords],
                "distance_miles": float(raw["distance"]) / METERS_PER_MILE,
                "duration_minutes": float(raw["duration"]) / 60.0,
            }
        )
    return parsed


def _is_distinct(candidate: Dict, existing: List[Dict]) -> bool:
    return all(
        not routes_are_similar(candidate["coordinates"], item["coordinates"])
        for item in existing
    )


def _label_routes(routes: List[Dict]) -> List[Dict]:
    """Assign intuitive names (Direct / North Alt / South Alt / Alt)."""
    labeled: List[Dict] = []
    for idx, r in enumerate(routes):
        if idx == 0:
            name = "Route 1 (Direct)"
        else:
            coords = r["coordinates"]
            base_coords = routes[0]["coordinates"]
            mid_c = coords[len(coords) // 2][1]
            mid_b = base_coords[len(base_coords) // 2][1]
            lon_c = coords[len(coords) // 2][0]
            lon_b = base_coords[len(base_coords) // 2][0]
            if abs(mid_c - mid_b) >= abs(lon_c - lon_b):
                direction = "Northern Alt" if mid_c > mid_b else "Southern Alt"
            else:
                direction = "Eastern Alt" if lon_c > lon_b else "Western Alt"
            name = f"Route {idx + 1} ({direction})"
        labeled.append(
            {
                "id": f"route-{idx + 1}",
                "name": name,
                **r,
            }
        )
    return labeled


def get_three_routes(
    origin: Tuple[float, float],
    destination: Tuple[float, float],
    target_count: int = 3,
) -> List[Dict]:
    """Return 3 distinct drivable routes between origin (lat, lon) and destination (lat, lon)."""
    cache_key = (
        f"routes:{origin[0]:.4f},{origin[1]:.4f}:"
        f"{destination[0]:.4f},{destination[1]:.4f}:{target_count}"
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    primary_candidates = _fetch_osrm([origin, destination], alternatives=True)
    if not primary_candidates:
        raise RoutingError("No drivable route found between the selected locations.")

    selected: List[Dict] = [primary_candidates[0]]
    for cand in primary_candidates[1:]:
        if len(selected) >= target_count:
            break
        if _is_distinct(cand, selected):
            selected.append(cand)

    # If OSRM returned fewer than 3 distinct routes, probe perpendicular midpoint detours in parallel pairs.
    detour_pairs: List[List[Tuple[float, float]]] = [
        [(0.18, 0.50), (-0.18, 0.50)],
        [(0.28, 0.45), (-0.28, 0.55)],
        [(0.35, 0.50), (-0.35, 0.50)],
    ]

    def _probe_detour(spec: Tuple[float, float]) -> List[Dict]:
        offset, along = spec
        via = compute_detour_waypoint(origin, destination, offset_fraction=offset, along_fraction=along)
        try:
            return _fetch_osrm([origin, via, destination], alternatives=False)
        except RoutingError:
            return []

    for pair in detour_pairs:
        if len(selected) >= target_count:
            break
        with ThreadPoolExecutor(max_workers=2) as pool:
            pair_results = list(pool.map(_probe_detour, pair))
        for detour_routes in pair_results:
            if len(selected) >= target_count:
                break
            if not detour_routes:
                continue
            cand = detour_routes[0]
            if cand["distance_miles"] > selected[0]["distance_miles"] * 1.65:
                continue
            if _is_distinct(cand, selected):
                selected.append(cand)

    result = _label_routes(selected[:target_count])
    cache.set(cache_key, result, timeout=1800)
    return result
