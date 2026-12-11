from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health_check, name="health-check"),
    path("geocode/", views.geocode_view, name="geocode"),
    path("routes/analyze/", views.analyze_routes_view, name="analyze-routes"),
]
