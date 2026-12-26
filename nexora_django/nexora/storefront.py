"""Serve the compiled React storefront from the same Django origin as its APIs."""
from pathlib import Path
import re

from django.conf import settings
from django.contrib.staticfiles.storage import staticfiles_storage
from django.http import HttpResponse


def storefront_app(request, *args, **kwargs):
    index_file = Path(settings.BASE_DIR) / "static" / "frontend" / "index.html"
    if not index_file.is_file():
        return HttpResponse(
            "NEXORA storefront assets have not been built. Run build_frontend.py during deployment.",
            status=503,
            content_type="text/plain; charset=utf-8",
        )

    html = index_file.read_text(encoding="utf-8")

    def resolve_asset(match):
        relative_path = match.group(1)
        try:
            return staticfiles_storage.url(f"frontend/{relative_path}")
        except ValueError:
            # Development fallback before collectstatic has generated a manifest.
            return f"{settings.STATIC_URL}frontend/{relative_path}"

    html = re.sub(r"/static/frontend/([^\\"'\\s>]+)", resolve_asset, html)
    response = HttpResponse(html, content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response
