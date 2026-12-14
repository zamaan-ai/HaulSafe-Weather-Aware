from django.http import JsonResponse
from django.urls import include, path


def root_status(_request):
    return JsonResponse(
        {
            "status": "ok",
            "service": "haulsafe-api",
            "endpoints": ["/api/health/", "/api/geocode/?q=...", "/api/routes/analyze/"],
        }
    )


urlpatterns = [
    path("", root_status, name="root-status"),
    path("api/", include("routing_api.urls")),
]
