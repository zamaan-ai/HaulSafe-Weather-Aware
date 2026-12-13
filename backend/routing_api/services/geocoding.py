"""Geocoding & reverse-country lookup powered by OpenStreetMap Nominatim with caching."""

import logging
from typing import Dict, List, Optional

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)


class GeocodingError(RuntimeError):
    """Raised when upstream geocoding fails."""


def search_locations(
    query: str,
    limit: int = 6,
    country_code: Optional[str] = None,
) -> List[Dict]:
    """Search places worldwide matching `query` (optionally scoped to `country_code`)."""
    cleaned = (query or "").strip()
    if len(cleaned) < 2:
        return []

    cc_clean = (country_code or "").strip().lower()
    cache_key = f"geocode:{cleaned.lower()}:{limit}:{cc_clean}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    url = f"{settings.NOMINATIM_BASE_URL}/search"
    params = {
        "q": cleaned,
        "format": "jsonv2",
        "limit": limit,
        "addressdetails": 1,
    }
    if cc_clean:
        params["countrycodes"] = cc_clean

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
        addr = item.get("address") or {}
        cc = str(addr.get("country_code") or "").upper()
        country_name = str(addr.get("country") or "")
        results.append(
            {
                "label": item.get("display_name", f"{lat:.4f}, {lon:.4f}"),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "type": item.get("type", "place"),
                "country_code": cc,
                "country": country_name,
            }
        )

    cache.set(cache_key, results, timeout=3600)
    return results


def reverse_country_code(lat: float, lon: float) -> str:
    """Resolve ISO-3166 alpha-2 country code for coordinates (cached, best-effort)."""
    cache_key = f"rev_cc:{round(lat, 2)}:{round(lon, 2)}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    url = f"{settings.NOMINATIM_BASE_URL}/reverse"
    params = {
        "lat": f"{lat:.5f}",
        "lon": f"{lon:.5f}",
        "format": "jsonv2",
        "zoom": 5,
        "addressdetails": 1,
    }
    headers = {"User-Agent": settings.NOMINATIM_USER_AGENT}

    try:
        resp = requests.get(
            url,
            params=params,
            headers=headers,
            timeout=min(6.0, settings.HTTP_TIMEOUT_SECONDS),
        )
        resp.raise_for_status()
        data = resp.json()
        cc = str((data.get("address") or {}).get("country_code") or "").upper()
    except requests.RequestException:
        return ""

    if cc:
        cache.set(cache_key, cc, timeout=86400)
    return cc
