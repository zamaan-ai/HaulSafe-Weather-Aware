"""Batched Open-Meteo weather fetcher with ETA alignment and 0–48h heatmap builder."""

import hashlib
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Sequence, Tuple

import requests
from django.conf import settings
from django.core.cache import cache

from .risk import evaluate_checkpoint_risk

logger = logging.getLogger(__name__)

CM_TO_INCHES = 1.0 / 2.54
MM_TO_INCHES = 1.0 / 25.4
MS_TO_MPH = 2.23693629
CHUNK_SIZE = 40
HEATMAP_HOURS = 49  # hours 0..48 inclusive
METNO_BASE_URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact"


class WeatherError(RuntimeError):
    """Raised when upstream weather fetching fails."""


def _parse_iso_utc(value: str) -> datetime:
    """Parse an Open-Meteo ISO timestamp string as UTC datetime."""
    cleaned = value.replace("Z", "+00:00")
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _round_to_hour(dt: datetime) -> datetime:
    base = dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    if dt.minute >= 30:
        return base + timedelta(hours=1)
    return base


def _chunk_cache_key(points: Sequence[Tuple[float, float]], forecast_days: int) -> str:
    joined = ";".join(f"{lat:.3f},{lon:.3f}" for lat, lon in points)
    digest = hashlib.sha256(f"{joined}:{forecast_days}".encode("utf-8")).hexdigest()[:24]
    return f"openmeteo:{digest}"


def _fetch_chunk(points: Sequence[Tuple[float, float]], forecast_days: int) -> List[Dict]:
    """Fetch hourly forecast arrays for up to CHUNK_SIZE coordinates in one call."""
    cache_key = _chunk_cache_key(points, forecast_days)
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    lat_str = ",".join(f"{lat:.4f}" for lat, _ in points)
    lon_str = ",".join(f"{lon:.4f}" for _, lon in points)
    params = {
        "latitude": lat_str,
        "longitude": lon_str,
        "hourly": "temperature_2m,precipitation,rain,snowfall,wind_speed_10m,wind_gusts_10m",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "temperature_unit": "fahrenheit",
        "forecast_days": forecast_days,
        "timezone": "UTC",
    }

    payload = None
    last_exc: Exception = RuntimeError("Unknown weather error")
    for attempt in range(2):
        try:
            resp = requests.get(
                settings.OPEN_METEO_BASE_URL,
                params=params,
                headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
                timeout=settings.HTTP_TIMEOUT_SECONDS,
            )
            if resp.status_code == 429:
                if attempt == 0:
                    time.sleep(0.5)
                    continue
                raise WeatherError("Open-Meteo rate-limited (429)")
            resp.raise_for_status()
            payload = resp.json()
            break
        except requests.RequestException as exc:
            last_exc = exc
            if attempt == 0:
                time.sleep(0.4)
                continue
            logger.warning("Open-Meteo batch request failed: %s", exc)
            raise WeatherError("Weather forecast service unavailable") from exc

    if payload is None:
        raise WeatherError("Weather forecast service is temporarily unavailable.") from last_exc

    # Open-Meteo returns a dict for 1 point and a list of dicts for multiple points.
    items = payload if isinstance(payload, list) else [payload]
    if len(items) != len(points):
        raise WeatherError("Unexpected weather forecast response shape.")

    normalized: List[Dict] = []
    for item in items:
        hourly = item.get("hourly") or {}
        times = hourly.get("time") or []
        wind = hourly.get("wind_speed_10m") or []
        gusts = hourly.get("wind_gusts_10m") or []
        rain = hourly.get("rain") or []
        precip = hourly.get("precipitation") or []
        snow_raw = hourly.get("snowfall") or []
        temp = hourly.get("temperature_2m") or []

        # Build fast timestamp -> index map for O(1) ETA lookups
        index_by_iso: Dict[str, int] = {}
        parsed_times: List[str] = []
        for idx, t in enumerate(times):
            dt = _parse_iso_utc(t)
            iso_key = dt.strftime("%Y-%m-%dT%H:00:00Z")
            index_by_iso[iso_key] = idx
            parsed_times.append(iso_key)

        normalized.append(
            {
                "times": parsed_times,
                "index_by_iso": index_by_iso,
                "wind_mph": [float(v) if v is not None else 0.0 for v in wind],
                "wind_gusts_mph": [float(v) if v is not None else 0.0 for v in gusts],
                # Open-Meteo returns snowfall in cm even when precipitation_unit=inch; convert safely.
                "snow_in_hr": [
                    round(max(0.0, float(v) * CM_TO_INCHES), 3) if v is not None else 0.0
                    for v in snow_raw
                ],
                "rain_in_hr": [
                    round(
                        max(
                            0.0,
                            float(rain[i]) if i < len(rain) and rain[i] is not None else (
                                float(precip[i]) if i < len(precip) and precip[i] is not None else 0.0
                            ),
                        ),
                        3,
                    )
                    for i in range(len(times))
                ],
                "temp_f": [float(v) if v is not None else 0.0 for v in temp],
            }
        )

    cache.set(cache_key, normalized, timeout=900)
    return normalized


def _fetch_metno_point(lat: float, lon: float) -> Dict:
    """Fetch hourly forecast for one point from MET Norway (zero-key global fallback)."""
    cache_key = f"metno:{round(lat, 2)}:{round(lon, 2)}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    resp = requests.get(
        METNO_BASE_URL,
        params={"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"},
        headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
        timeout=settings.HTTP_TIMEOUT_SECONDS,
    )
    resp.raise_for_status()
    data = resp.json()
    timeseries = (data.get("properties") or {}).get("timeseries") or []

    parsed_times: List[str] = []
    index_by_iso: Dict[str, int] = {}
    wind_mph: List[float] = []
    wind_gusts_mph: List[float] = []
    rain_in_hr: List[float] = []
    snow_in_hr: List[float] = []
    temp_f: List[float] = []

    for idx, entry in enumerate(timeseries):
        dt = _parse_iso_utc(entry["time"])
        iso_key = dt.strftime("%Y-%m-%dT%H:00:00Z")
        index_by_iso[iso_key] = idx
        parsed_times.append(iso_key)

        block = entry.get("data") or {}
        instant = (block.get("instant") or {}).get("details") or {}
        w_ms = float(instant.get("wind_speed") or 0.0)
        w_mph = round(w_ms * MS_TO_MPH, 2)
        wind_mph.append(w_mph)
        wind_gusts_mph.append(round(w_mph * 1.25, 2))

        t_c = float(instant.get("air_temperature") or 10.0)
        temp_f.append(round(t_c * 9.0 / 5.0 + 32.0, 1))

        next_1h = block.get("next_1_hours") or {}
        next_6h = block.get("next_6_hours") or {}
        precip_mm = float((next_1h.get("details") or {}).get("precipitation_amount") or 0.0)
        symbol = str((next_1h.get("summary") or {}).get("symbol_code") or "")
        if not next_1h and next_6h:
            precip_mm = float((next_6h.get("details") or {}).get("precipitation_amount") or 0.0) / 6.0
            symbol = str((next_6h.get("summary") or {}).get("symbol_code") or "")

        precip_in = round(max(0.0, precip_mm * MM_TO_INCHES), 3)
        if "snow" in symbol or (t_c <= 0.5 and precip_in > 0):
            # Approximate snow-water equivalent (10:1 snow depth ratio) when snowing
            snow_in_hr.append(round(precip_in * 10.0, 3))
            rain_in_hr.append(0.0)
        else:
            rain_in_hr.append(precip_in)
            snow_in_hr.append(0.0)

    series = {
        "times": parsed_times,
        "index_by_iso": index_by_iso,
        "wind_mph": wind_mph,
        "wind_gusts_mph": wind_gusts_mph,
        "snow_in_hr": snow_in_hr,
        "rain_in_hr": rain_in_hr,
        "temp_f": temp_f,
    }
    cache.set(cache_key, series, timeout=900)
    return series


def _fetch_metno_fallback(points: Sequence[Tuple[float, float]]) -> List[Dict]:
    """Fetch MET Norway forecasts for a coarse grid of `points` and map all points cleanly."""
    # Coarse-bucket to 0.5 deg (~30 mi) so we make at most ~12-18 fast parallel requests
    grid_keys: List[Tuple[float, float]] = []
    grid_idx_by_key: Dict[Tuple[float, float], int] = {}
    point_to_grid: List[int] = []

    for lat, lon in points:
        gkey = (round(lat * 2) / 2.0, round(lon * 2) / 2.0)
        if gkey not in grid_idx_by_key:
            grid_idx_by_key[gkey] = len(grid_keys)
            grid_keys.append((lat, lon))
        point_to_grid.append(grid_idx_by_key[gkey])

    try:
        with ThreadPoolExecutor(max_workers=min(6, len(grid_keys))) as pool:
            grid_series = list(pool.map(lambda pt: _fetch_metno_point(pt[0], pt[1]), grid_keys))
    except requests.RequestException as exc:
        logger.warning("MET Norway fallback failed: %s", exc)
        raise WeatherError(
            "Weather forecast providers are temporarily rate-limited. Please wait a few seconds and try again."
        ) from exc

    return [grid_series[g_idx] for g_idx in point_to_grid]


def fetch_hourly_forecasts(
    points: Sequence[Tuple[float, float]],
    forecast_days: int = 4,
) -> List[Dict]:
    """Fetch hourly forecasts from Open-Meteo, falling back to MET Norway on 429/outage."""
    if not points:
        return []
    days = max(3, min(16, int(forecast_days)))
    chunks = [points[i : i + CHUNK_SIZE] for i in range(0, len(points), CHUNK_SIZE)]
    results: List[Dict] = []
    try:
        for idx, chunk in enumerate(chunks):
            if idx > 0:
                time.sleep(0.15)
            results.extend(_fetch_chunk(chunk, days))
        return results
    except WeatherError as exc:
        logger.info("Open-Meteo unavailable (%s); switching to MET Norway fallback", exc)
        return _fetch_metno_fallback(points)


def sample_at_timestamp(series: Dict, target_dt: datetime) -> Dict[str, float]:
    """Return weather snapshot closest to `target_dt` (UTC)."""
    times = series["times"]
    if not times:
        return {
            "wind_mph": 0.0,
            "wind_gusts_mph": 0.0,
            "rain_in_hr": 0.0,
            "snow_in_hr": 0.0,
            "temp_f": 50.0,
        }

    rounded = _round_to_hour(target_dt)
    iso_key = rounded.strftime("%Y-%m-%dT%H:00:00Z")
    idx = series["index_by_iso"].get(iso_key)
    if idx is None:
        # Clamp to nearest available forecast edge
        if iso_key < times[0]:
            idx = 0
        else:
            idx = len(times) - 1

    return {
        "wind_mph": round(series["wind_mph"][idx], 1),
        "wind_gusts_mph": round(series["wind_gusts_mph"][idx], 1),
        "rain_in_hr": round(series["rain_in_hr"][idx], 2),
        "snow_in_hr": round(series["snow_in_hr"][idx], 2),
        "temp_f": round(series["temp_f"][idx], 1),
    }


def build_heatmap_payload(
    corridor_points: Sequence[Tuple[float, float]],
    series_list: Sequence[Dict],
    departure_dt: datetime,
    load_weight_lbs: float,
    hours: int = HEATMAP_HOURS,
) -> Dict:
    """Build compact 0..48h weather heatmap frames for zero-lag frontend scrubbing."""
    start_dt = _round_to_hour(departure_dt)
    timestamps = [
        (start_dt + timedelta(hours=h)).strftime("%Y-%m-%dT%H:00:00Z")
        for h in range(hours)
    ]

    risk_frames: List[List[float]] = []
    wind_frames: List[List[float]] = []
    rain_frames: List[List[float]] = []
    snow_frames: List[List[float]] = []

    max_wind = 10.0
    max_rain = 0.25
    max_snow = 0.5

    for h in range(hours):
        dt_h = start_dt + timedelta(hours=h)
        r_frame: List[float] = []
        w_frame: List[float] = []
        rn_frame: List[float] = []
        sn_frame: List[float] = []

        for series in series_list:
            wx = sample_at_timestamp(series, dt_h)
            ev = evaluate_checkpoint_risk(
                wx["wind_mph"],
                wx["rain_in_hr"],
                wx["snow_in_hr"],
                load_weight_lbs,
            )
            r_frame.append(float(ev["risk_level"]))
            w_frame.append(wx["wind_mph"])
            rn_frame.append(wx["rain_in_hr"])
            sn_frame.append(wx["snow_in_hr"])

            if wx["wind_mph"] > max_wind:
                max_wind = wx["wind_mph"]
            if wx["rain_in_hr"] > max_rain:
                max_rain = wx["rain_in_hr"]
            if wx["snow_in_hr"] > max_snow:
                max_snow = wx["snow_in_hr"]

        risk_frames.append(r_frame)
        wind_frames.append(w_frame)
        rain_frames.append(rn_frame)
        snow_frames.append(sn_frame)

    return {
        "timestamps": timestamps,
        "points": [[round(lat, 4), round(lon, 4)] for lat, lon in corridor_points],
        "frames": {
            "risk": risk_frames,
            "wind": wind_frames,
            "rain": rain_frames,
            "snow": snow_frames,
        },
        "max_values": {
            "risk": 4.0,
            "wind": round(max_wind, 1),
            "rain": round(max_rain, 2),
            "snow": round(max_snow, 2),
        },
    }
