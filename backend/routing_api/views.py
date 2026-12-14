"""REST API views for HaulSafe weather-aware truck routing."""

import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Tuple

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import AnalyzeRoutesRequestSerializer
from .services.geocoding import GeocodingError, reverse_country_code, search_locations
from .services.geometry import (
    deduplicate_corridor_points,
    sample_checkpoints,
    simplify_polyline,
)
from .services.recommendation import rank_and_recommend, summarize_route_risk
from .services.risk import evaluate_checkpoint_risk
from .services.routing import RoutingError, get_three_routes
from .services.weather import (
    WeatherError,
    build_heatmap_payload,
    fetch_hourly_forecasts,
    sample_at_timestamp,
)

logger = logging.getLogger(__name__)


@api_view(["GET"])
def health_check(_request):
    return Response({"status": "ok", "service": "haulsafe-api"})


@api_view(["GET"])
def geocode_view(request):
    query = request.query_params.get("q", "").strip()
    country_code = request.query_params.get("country_code", "").strip() or None
    if len(query) < 2:
        return Response({"results": []})
    try:
        results = search_locations(query, limit=6, country_code=country_code)
    except GeocodingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    return Response({"results": results})


def _forecast_days_needed(departure_dt: datetime, max_duration_minutes: float) -> int:
    now_utc = datetime.now(timezone.utc)
    end_dt = departure_dt + timedelta(minutes=max_duration_minutes) + timedelta(hours=50)
    days_ahead = (end_dt - now_utc).total_seconds() / 86400.0
    return max(3, min(16, int(days_ahead) + 2))


@api_view(["POST"])
def analyze_routes_view(request):
    serializer = AnalyzeRoutesRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    origin = data["origin"]
    dest = data["destination"]
    departure_dt: datetime = data["departure_time"].astimezone(timezone.utc)
    load_weight_lbs = float(data["load_weight_lbs"])
    interval_miles = int(data["interval_miles"])

    origin_pt = (origin["lat"], origin["lon"])
    dest_pt = (dest["lat"], dest["lon"])

    # Enforce domestic-only routing (travel must start and conclude within the same country).
    origin_cc = (origin.get("country_code") or "").strip().upper() or reverse_country_code(
        origin_pt[0], origin_pt[1]
    )
    dest_cc = (dest.get("country_code") or "").strip().upper() or reverse_country_code(
        dest_pt[0], dest_pt[1]
    )
    if origin_cc and dest_cc and origin_cc != dest_cc:
        return Response(
            {
                "detail": (
                    f"Cross-border routing is not supported: Origin is in {origin_cc} "
                    f"and Destination is in {dest_cc}. Travel must start and conclude within the same country."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        raw_routes = get_three_routes(origin_pt, dest_pt, target_count=3)
    except RoutingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    # Sample checkpoints for each route and collect unique weather query coordinates.
    route_checkpoint_sets: List[Tuple[Dict, List[Dict], float]] = []
    all_cp_coords: List[Tuple[float, float]] = []
    all_corridor_coords: List[Tuple[float, float]] = []

    for route in raw_routes:
        cps, sampled_total = sample_checkpoints(route["coordinates"], interval_miles)
        route_checkpoint_sets.append((route, cps, sampled_total))
        for cp in cps:
            pt = (cp["lat"], cp["lon"])
            all_cp_coords.append(pt)
            all_corridor_coords.append(pt)

    # Deduplicate checkpoint weather lookups (rounded to 0.1 deg ~6 mi, matching Open-Meteo grid)
    # to minimize API call weight and avoid shared-IP rate limits.
    coord_index: Dict[Tuple[float, float], int] = {}
    unique_points: List[Tuple[float, float]] = []
    for lat, lon in all_cp_coords:
        key = (round(lat, 1), round(lon, 1))
        if key not in coord_index:
            coord_index[key] = len(unique_points)
            unique_points.append((lat, lon))

    max_duration = max(r["duration_minutes"] for r in raw_routes)
    forecast_days = _forecast_days_needed(departure_dt, max_duration)

    try:
        forecasts = fetch_hourly_forecasts(unique_points, forecast_days=forecast_days)
    except WeatherError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    analyzed_routes: List[Dict] = []
    total_checkpoints = 0

    for route, cps, sampled_total in route_checkpoint_sets:
        duration_min = float(route["duration_minutes"])
        distance_mi = float(route["distance_miles"])
        denom_mi = sampled_total if sampled_total > 0 else max(0.01, distance_mi)

        enriched_cps: List[Dict] = []
        for cp in cps:
            ratio = min(1.0, max(0.0, cp["mile"] / denom_mi))
            eta_dt = departure_dt + timedelta(minutes=duration_min * ratio)
            key = (round(cp["lat"], 1), round(cp["lon"], 1))
            series = forecasts[coord_index[key]]
            wx = sample_at_timestamp(series, eta_dt)
            risk = evaluate_checkpoint_risk(
                wx["wind_mph"],
                wx["rain_in_hr"],
                wx["snow_in_hr"],
                load_weight_lbs,
            )
            enriched_cps.append(
                {
                    **cp,
                    "eta": eta_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    **wx,
                    **risk,
                }
            )
        total_checkpoints += len(enriched_cps)
        summary = summarize_route_risk(enriched_cps, distance_mi)
        eta_arrival = departure_dt + timedelta(minutes=duration_min)

        analyzed_routes.append(
            {
                "id": route["id"],
                "name": route["name"],
                "distance_miles": round(distance_mi, 1),
                "duration_minutes": round(duration_min, 1),
                "eta_arrival": eta_arrival.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "geometry": simplify_polyline(route["coordinates"], max_points=420),
                "summary": summary,
                "checkpoints": enriched_cps,
            }
        )

    ranked_routes, recommended_id, recommendation_reason = rank_and_recommend(analyzed_routes)

    # Reuse already-fetched forecasts for a fast deduplicated 0–48h corridor heatmap.
    heatmap_points = deduplicate_corridor_points(
        all_corridor_coords, min_spacing_miles=22.0, max_points=60
    )
    heatmap_series = []
    for lat, lon in heatmap_points:
        key = (round(lat, 1), round(lon, 1))
        if key in coord_index:
            heatmap_series.append(forecasts[coord_index[key]])
        else:
            # Nearest-key fallback if 4-decimal rounding crossed a 2-decimal boundary
            nearest_idx = min(
                range(len(unique_points)),
                key=lambda i: (unique_points[i][0] - lat) ** 2 + (unique_points[i][1] - lon) ** 2,
            )
            heatmap_series.append(forecasts[nearest_idx])
    heatmap_payload = build_heatmap_payload(
        heatmap_points,
        heatmap_series,
        departure_dt,
        load_weight_lbs,
    )

    return Response(
        {
            "query": {
                "origin": origin,
                "destination": dest,
                "departure_time": departure_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "load_weight_lbs": load_weight_lbs,
                "interval_miles": interval_miles,
            },
            "recommended_route_id": recommended_id,
            "recommendation_reason": recommendation_reason,
            "routes": ranked_routes,
            "heatmap": heatmap_payload,
            "meta": {
                "routing_provider": "OSRM",
                "weather_provider": "Open-Meteo",
                "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "checkpoint_count": total_checkpoints,
                "heatmap_point_count": len(heatmap_points),
                "unique_weather_points": len(unique_points),
            },
        }
    )
