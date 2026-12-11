"""Route risk aggregation and strict lexicographic recommendation engine."""

from typing import Dict, List, Tuple

from .risk import (
    RISK_HIGH,
    RISK_LABELS,
    RISK_LOW,
    RISK_MODERATE,
    RISK_NO_TRAVEL,
    RISK_SEVERE,
)


def summarize_route_risk(checkpoints: List[Dict], total_distance_miles: float) -> Dict:
    """Aggregate checkpoint risk exposure by miles and compute distance-weighted averages."""
    buckets = {
        RISK_LOW: 0.0,
        RISK_MODERATE: 0.0,
        RISK_HIGH: 0.0,
        RISK_SEVERE: 0.0,
        RISK_NO_TRAVEL: 0.0,
    }

    weighted_risk_sum = 0.0
    total_seg_miles = 0.0
    max_risk_level = RISK_LOW
    max_wind_mph = 0.0
    max_rain_in_hr = 0.0
    max_snow_in_hr = 0.0
    load_rule_hits = 0

    for cp in checkpoints:
        seg = float(cp.get("segment_miles", 0.0))
        level = int(cp["risk_level"])
        buckets[level] += seg
        weighted_risk_sum += level * seg
        total_seg_miles += seg

        if level > max_risk_level:
            max_risk_level = level
        max_wind_mph = max(max_wind_mph, float(cp.get("wind_mph", 0.0)))
        max_rain_in_hr = max(max_rain_in_hr, float(cp.get("rain_in_hr", 0.0)))
        max_snow_in_hr = max(max_snow_in_hr, float(cp.get("snow_in_hr", 0.0)))
        if cp.get("load_rule_applied"):
            load_rule_hits += 1

    denom = total_seg_miles if total_seg_miles > 0 else max(1.0, total_distance_miles)
    avg_risk = weighted_risk_sum / denom

    return {
        "low_miles": round(buckets[RISK_LOW], 1),
        "moderate_miles": round(buckets[RISK_MODERATE], 1),
        "high_miles": round(buckets[RISK_HIGH], 1),
        "severe_miles": round(buckets[RISK_SEVERE], 1),
        "no_travel_miles": round(buckets[RISK_NO_TRAVEL], 1),
        "avg_risk": round(avg_risk, 3),
        "max_risk_level": max_risk_level,
        "max_risk_label": RISK_LABELS[max_risk_level],
        "max_wind_mph": round(max_wind_mph, 1),
        "max_rain_in_hr": round(max_rain_in_hr, 2),
        "max_snow_in_hr": round(max_snow_in_hr, 2),
        "load_rule_checkpoints": load_rule_hits,
    }


def _ranking_key(route: Dict) -> Tuple[float, float, float, float, float]:
    """Strict lexicographic ranking key (ascending = better).

    Safety gate places No Travel miles ahead of Severe miles so an impassable
    route is never recommended over a safe alternative, followed by the exact
    order in the Spotter specification:
      1. Fewest Severe miles
      2. Fewest High miles
      3. Lowest average risk
      4. Shortest travel time
    """
    s = route["summary"]
    return (
        float(s["no_travel_miles"]),
        float(s["severe_miles"]),
        float(s["high_miles"]),
        float(s["avg_risk"]),
        float(route["duration_minutes"]),
    )


def rank_and_recommend(routes: List[Dict]) -> Tuple[List[Dict], str, str]:
    """Rank routes, mark the winner, and generate a transparent explanation."""
    if not routes:
        return [], "", "No routes available."

    ordered = sorted(routes, key=_ranking_key)
    for rank_idx, route in enumerate(ordered, start=1):
        route["rank"] = rank_idx
        route["recommended"] = rank_idx == 1

    winner = ordered[0]
    ws = winner["summary"]

    if ws["no_travel_miles"] > 0:
        reason = (
            f"{winner['name']} ranks #1 with the fewest No Travel miles "
            f"({ws['no_travel_miles']:.1f} mi), though all options carry No Travel exposure. "
            f"Consider delaying departure using the 48-hour forecast slider."
        )
    elif len(ordered) == 1:
        reason = (
            f"{winner['name']} is the only available corridor "
            f"(Severe: {ws['severe_miles']:.1f} mi, High: {ws['high_miles']:.1f} mi, "
            f"Avg risk: {ws['avg_risk']:.2f})."
        )
    else:
        runner = ordered[1]
        rs = runner["summary"]
        if ws["severe_miles"] < rs["severe_miles"]:
            decider = (
                f"fewer Severe miles ({ws['severe_miles']:.1f} vs {rs['severe_miles']:.1f} mi)"
            )
        elif ws["high_miles"] < rs["high_miles"]:
            decider = (
                f"fewer High-risk miles ({ws['high_miles']:.1f} vs {rs['high_miles']:.1f} mi)"
            )
        elif ws["avg_risk"] < rs["avg_risk"]:
            decider = f"lower average risk ({ws['avg_risk']:.2f} vs {rs['avg_risk']:.2f})"
        else:
            decider = (
                f"shorter travel time ({winner['duration_minutes']:.0f} vs "
                f"{runner['duration_minutes']:.0f} min)"
            )
        reason = (
            f"{winner['name']} is recommended over {runner['name']} due to {decider} "
            f"(No Travel: {ws['no_travel_miles']:.1f} mi, Severe: {ws['severe_miles']:.1f} mi, "
            f"High: {ws['high_miles']:.1f} mi, Avg risk: {ws['avg_risk']:.2f})."
        )

    # Preserve original route ordering (Route 1, 2, 3) for consistent UI cards
    return routes, winner["id"], reason
