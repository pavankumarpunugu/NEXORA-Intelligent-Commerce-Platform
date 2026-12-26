"""WSGI config for NEXORA."""
import os
from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexora.settings.prod")
application = get_wsgi_application()
