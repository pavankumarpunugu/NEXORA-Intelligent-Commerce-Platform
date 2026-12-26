#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
import os
import sys


def main():
    """Run administrative tasks."""
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexora.settings.dev")

    # The existing Render service already runs collectstatic in its build command.
    # Hook the production collectstatic step so the React bundle is built before
    # Django gathers static assets, without requiring a second Render service or
    # a manual change to the existing service's build command.
    if (
        len(sys.argv) > 1
        and sys.argv[1] == "collectstatic"
        and os.environ.get("DJANGO_SETTINGS_MODULE") == "nexora.settings.prod"
    ):
        from build_frontend import main as build_frontend

        build_frontend()

    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
