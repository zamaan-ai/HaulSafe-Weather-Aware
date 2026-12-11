"""Exact weather risk threshold and load-weight override rules from Spotter spec."""

from typing import Dict, List, Tuple

RISK_LABELS: Dict[int, str] = {
    0: "Low",
    1: "Moderate",
    2: "High",
    3: "Severe",
    4: "No Travel",
}

RISK_LOW = 0
RISK_MODERATE = 1
RISK_HIGH = 2
RISK_SEVERE = 3
RISK_NO_TRAVEL = 4


def classify_wind(wind_mph: float) -> int:
    """Classify wind speed (mph) per assessment table.

    <25: Low | 25-34: Moderate | 35-44: High | 45-54: Severe | >=55: No Travel
    """
    if wind_mph >= 55.0:
        return RISK_NO_TRAVEL
    if wind_mph >= 45.0:
        return RISK_SEVERE
    if wind_mph >= 35.0:
        return RISK_HIGH
    if wind_mph >= 25.0:
        return RISK_MODERATE
    return RISK_LOW


def classify_rain(rain_in_hr: float) -> int:
    """Classify rainfall rate (in/hr) per assessment table.

    <0.10: Low | 0.10-0.25: Moderate | 0.25-0.50: High | 0.50-1.00: Severe | >1.00: No Travel
    """
    if rain_in_hr > 1.00:
        return RISK_NO_TRAVEL
    if rain_in_hr >= 0.50:
        return RISK_SEVERE
    if rain_in_hr >= 0.25:
        return RISK_HIGH
    if rain_in_hr >= 0.10:
        return RISK_MODERATE
    return RISK_LOW


def classify_snow(snow_in_hr: float) -> int:
    """Classify snowfall rate (in/hr) per assessment table.

    <0.5: Low | 0.5-1.0: Moderate | 1.0-2.0: High | 2.0-3.0: Severe | >3.0: No Travel
    """
    if snow_in_hr > 3.0:
        return RISK_NO_TRAVEL
    if snow_in_hr >= 2.0:
        return RISK_SEVERE
    if snow_in_hr >= 1.0:
        return RISK_HIGH
    if snow_in_hr >= 0.5:
        return RISK_MODERATE
    return RISK_LOW


def apply_load_wind_rules(wind_mph: float, load_weight_lbs: float) -> Tuple[int, bool, str]:
    """Apply load-weight wind override rules per assessment spec.

    - >=55 mph -> No Travel for any load
    - 45-54 mph + >30,000 lb -> No Travel
    - 35-44 mph + >40,000 lb -> Severe
    Returns (risk_level, was_overridden, explanation).
    """
    if wind_mph >= 55.0:
        return (
            RISK_NO_TRAVEL,
            False,
            f"Wind {wind_mph:.1f} mph (≥55 mph) → No Travel for any load",
        )
    if wind_mph >= 45.0 and load_weight_lbs > 30000:
        return (
            RISK_NO_TRAVEL,
            True,
            f"Load rule: wind {wind_mph:.1f} mph (45–54) + {load_weight_lbs:,.0f} lb (>30,000 lb) → No Travel",
        )
    if wind_mph >= 35.0 and load_weight_lbs > 40000:
        return (
            RISK_SEVERE,
            True,
            f"Load rule: wind {wind_mph:.1f} mph (35–44) + {load_weight_lbs:,.0f} lb (>40,000 lb) → Severe",
        )
    return (classify_wind(wind_mph), False, "")


def evaluate_checkpoint_risk(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lbs: float,
) -> Dict:
    """Compute final weather + load risk classification and clear rule explanations."""
    wind_mph = max(0.0, float(wind_mph))
    rain_in_hr = max(0.0, float(rain_in_hr))
    snow_in_hr = max(0.0, float(snow_in_hr))
    load_weight_lbs = max(0.0, float(load_weight_lbs))

    base_wind = classify_wind(wind_mph)
    base_rain = classify_rain(rain_in_hr)
    base_snow = classify_snow(snow_in_hr)
    base_risk = max(base_wind, base_rain, base_snow)

    effective_wind, load_rule_applied, load_msg = apply_load_wind_rules(
        wind_mph, load_weight_lbs
    )
    final_risk = max(base_risk, effective_wind)

    reasons: List[str] = []
    if load_msg:
        reasons.append(load_msg)
    elif base_wind > RISK_LOW:
        reasons.append(f"Wind {wind_mph:.1f} mph → {RISK_LABELS[base_wind]}")

    if base_rain > RISK_LOW:
        reasons.append(f"Rain {rain_in_hr:.2f} in/hr → {RISK_LABELS[base_rain]}")
    if base_snow > RISK_LOW:
        reasons.append(f"Snow {snow_in_hr:.2f} in/hr → {RISK_LABELS[base_snow]}")

    if not reasons:
        reasons.append("All weather conditions within Low risk thresholds")

    return {
        "risk_level": final_risk,
        "risk_label": RISK_LABELS[final_risk],
        "base_risk_level": base_risk,
        "wind_risk_level": effective_wind,
        "rain_risk_level": base_rain,
        "snow_risk_level": base_snow,
        "load_rule_applied": load_rule_applied,
        "triggered_rules": reasons,
    }
