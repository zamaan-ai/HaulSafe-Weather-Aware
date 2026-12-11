from django.test import SimpleTestCase

from routing_api.services.risk import (
    RISK_HIGH,
    RISK_LOW,
    RISK_MODERATE,
    RISK_NO_TRAVEL,
    RISK_SEVERE,
    classify_rain,
    classify_snow,
    classify_wind,
    evaluate_checkpoint_risk,
)


class RiskClassificationTests(SimpleTestCase):
    def test_wind_thresholds(self):
        self.assertEqual(classify_wind(0), RISK_LOW)
        self.assertEqual(classify_wind(24.9), RISK_LOW)
        self.assertEqual(classify_wind(25.0), RISK_MODERATE)
        self.assertEqual(classify_wind(34.9), RISK_MODERATE)
        self.assertEqual(classify_wind(35.0), RISK_HIGH)
        self.assertEqual(classify_wind(44.9), RISK_HIGH)
        self.assertEqual(classify_wind(45.0), RISK_SEVERE)
        self.assertEqual(classify_wind(54.9), RISK_SEVERE)
        self.assertEqual(classify_wind(55.0), RISK_NO_TRAVEL)
        self.assertEqual(classify_wind(72.0), RISK_NO_TRAVEL)

    def test_rain_thresholds(self):
        self.assertEqual(classify_rain(0.0), RISK_LOW)
        self.assertEqual(classify_rain(0.09), RISK_LOW)
        self.assertEqual(classify_rain(0.10), RISK_MODERATE)
        self.assertEqual(classify_rain(0.24), RISK_MODERATE)
        self.assertEqual(classify_rain(0.25), RISK_HIGH)
        self.assertEqual(classify_rain(0.49), RISK_HIGH)
        self.assertEqual(classify_rain(0.50), RISK_SEVERE)
        self.assertEqual(classify_rain(1.00), RISK_SEVERE)
        self.assertEqual(classify_rain(1.01), RISK_NO_TRAVEL)

    def test_snow_thresholds(self):
        self.assertEqual(classify_snow(0.0), RISK_LOW)
        self.assertEqual(classify_snow(0.49), RISK_LOW)
        self.assertEqual(classify_snow(0.50), RISK_MODERATE)
        self.assertEqual(classify_snow(0.99), RISK_MODERATE)
        self.assertEqual(classify_snow(1.00), RISK_HIGH)
        self.assertEqual(classify_snow(1.99), RISK_HIGH)
        self.assertEqual(classify_snow(2.00), RISK_SEVERE)
        self.assertEqual(classify_snow(3.00), RISK_SEVERE)
        self.assertEqual(classify_snow(3.01), RISK_NO_TRAVEL)

    def test_load_rule_55_mph_any_load(self):
        res = evaluate_checkpoint_risk(55.0, 0.0, 0.0, load_weight_lbs=0)
        self.assertEqual(res["risk_level"], RISK_NO_TRAVEL)
        self.assertEqual(res["risk_label"], "No Travel")

    def test_load_rule_45_to_54_over_30k(self):
        at_limit = evaluate_checkpoint_risk(48.0, 0.0, 0.0, load_weight_lbs=30000)
        self.assertEqual(at_limit["risk_level"], RISK_SEVERE)
        self.assertFalse(at_limit["load_rule_applied"])

        over_limit = evaluate_checkpoint_risk(48.0, 0.0, 0.0, load_weight_lbs=30001)
        self.assertEqual(over_limit["risk_level"], RISK_NO_TRAVEL)
        self.assertTrue(over_limit["load_rule_applied"])

    def test_load_rule_35_to_44_over_40k(self):
        at_limit = evaluate_checkpoint_risk(40.0, 0.0, 0.0, load_weight_lbs=40000)
        self.assertEqual(at_limit["risk_level"], RISK_HIGH)
        self.assertFalse(at_limit["load_rule_applied"])

        over_limit = evaluate_checkpoint_risk(40.0, 0.0, 0.0, load_weight_lbs=40001)
        self.assertEqual(over_limit["risk_level"], RISK_SEVERE)
        self.assertTrue(over_limit["load_rule_applied"])

    def test_max_condition_wins(self):
        # Low wind, Severe snow -> Severe
        res = evaluate_checkpoint_risk(10.0, 0.0, 2.2, load_weight_lbs=45000)
        self.assertEqual(res["risk_level"], RISK_SEVERE)
        self.assertFalse(res["load_rule_applied"])
