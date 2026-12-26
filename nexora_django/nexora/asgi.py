"""ASGI config for NEXORA."""
import os
from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexora.settings.prod")
application = get_asgi_application()
