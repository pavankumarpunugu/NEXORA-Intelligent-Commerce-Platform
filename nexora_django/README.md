# NEXORA Django Commerce API

This directory contains the Python source of truth for the NEXORA commerce platform. The React/Vite storefront lives at the repository root and calls this API through `VITE_API_BASE_URL`.

## Stack

- Python 3.12+
- Django 5.x and Django REST Framework
- SimpleJWT authentication
- PostgreSQL (Neon in production; SQLite only for local development)
- Gunicorn and WhiteNoise on Render
- Pandas, NumPy and scikit-learn for local ML workflows

## Domain apps

`accounts`, `catalog`, `cart`, `wishlist`, `coupons`, `inventory`, `orders`, `payments`, `reviews`, `shipping`, `returns`, `analytics`, `recommendations`, `notifications`, `support`, and `audit`.

The React compatibility API is in `nexora/compat_api.py`. It translates the storefront's established request/response contract into Django ORM operations. Do not add a second Express or SQLite commerce backend.

## Core routes

- `/healthz/` — checks the database connection.
- `/api/catalog/bootstrap` — live catalog, coupons and approved reviews.
- `/api/auth/register`, `/api/auth/login`, `/api/auth/setup-admin` — customer auth and one-time first-admin setup.
- `/api/orders` — validates the cart, calculates totals on the server, reserves stock and creates a simulated payment.
- `/api/account/*` — profile, addresses, wishlist, reviews and order history.
- `/api/admin/overview` — administrator-only operational metrics.
- `/api/v1/*` — versioned DRF endpoints.
- `/api/docs/` — OpenAPI / Swagger UI.
- `/django-admin/` — authenticated database operations.

## Local development

```bash
python -m venv .venv
# Activate the virtual environment
pip install -r requirements.txt
cp .env.example .env
python manage.py makemigrations
python manage.py migrate
python manage.py seed_nexora
python manage.py runserver
```

For a separate local Vite server, set `VITE_API_BASE_URL=http://127.0.0.1:8000` and add the frontend origin to `CORS_ALLOWED_ORIGINS`.

## ML modules

- TF-IDF and cosine-similarity product recommendations
- RFM customer segmentation with K-Means
- Sales forecasting with regression and holdout metrics
- Deterministic review sentiment classification
- Rule-based catalog-grounded shopping assistant

No external LLM provider or API key is used.

## Payments and financial safety

All checkout payments are simulated. No real money is charged. Never collect or store card numbers, CVV, PIN, OTP or banking passwords. Prices, discounts, tax, shipping and inventory checks are authoritative on the server and use decimal arithmetic.

## Deployment

Render runs this Django service with `DJANGO_SETTINGS_MODULE=nexora.settings.prod` and a Neon `DATABASE_URL`. The React storefront is a separate Render static site. Configure `VITE_API_BASE_URL` on the static site and set its exact origin in `CORS_ALLOWED_ORIGINS` on the API service. Keep all credentials in Render environment variables.
