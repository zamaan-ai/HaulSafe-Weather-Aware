from rest_framework import serializers


class CoordinateSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-85.0, max_value=85.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)
    label = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    country_code = serializers.CharField(max_length=8, required=False, allow_blank=True, default="")


class AnalyzeRoutesRequestSerializer(serializers.Serializer):
    origin = CoordinateSerializer()
    destination = CoordinateSerializer()
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=0.0, max_value=120000.0)
    interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)
