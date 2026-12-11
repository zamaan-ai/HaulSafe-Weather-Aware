"""Geocoding client powered by OpenStreetMap Nominatim with caching."""

import logging
from typing import Dict, List

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)


class GeocodingError(RuntimeError):
    """Raised when upstream geocoding fails."""


def search_locations(query: str, limit: int = 6) -> List[Dict]:
    """Search places matching `query` and return normalized lat/lon/label options."""
    cleaned = (query or "").strip()
    if len(cleaned) < 2:
        return []

    cache_key = f"geocode:{cleaned.lower()}:{limit}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    url = f"{settings.NOMINATIM_BASE_URL}/search"
    params = {
        "q": cleaned,
        "format": "jsonv2",
        "limit": limit,
        "addressdetails": 1,
        "countrycodes": "us,ca",
    }
    headers = {"User-Agent": settings.NOMINATIM_USER_AGENT}

    try:
        resp = requests.get(
            url,
            params=params,
            headers=headers,
            timeout=settings.HTTP_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        payload = resp.json()
    except requests.RequestException as exc:
        logger.warning("Nominatim geocoding failed for %r: %s", cleaned, exc)
        raise GeocodingError(f"Unable to geocode location right now: {exc}") from exc

    results: List[Dict] = []
    for item in payload:
        try:
            lat = float(item["lat"])
            lon = float(item["lon"])
        except (KeyError, ValueError, TypeError):
            continue
        results.append(
            {
                "label": item.get("display_name", f"{lat:.4f}, {lon:.4f}"),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "type": item.get("type", "place"),
            }
        )

    cache.set(cache_key, results, timeout=3600)
    return results
