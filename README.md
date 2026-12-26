# NEXORA — Intelligent Commerce Platform

NEXORA is a full-stack commerce application built with a React storefront and a Python/Django commerce backend. Django is the source of truth for customers, catalog, inventory, carts, orders, payments, reviews and operations.

## Architecture

- **Storefront:** React 19, TypeScript, Vite, Tailwind CSS and responsive components.
- **Backend:** Python 3.12+, Django 5, Django REST Framework and SimpleJWT.
- **Database:** PostgreSQL (Neon in deployment); SQLite is for local development only.
- **Admin:** Authenticated Django admin with NEXORA domain models registered.
- **Analytics and ML:** Local scikit-learn / Pandas / NumPy modules for product recommendations, customer segmentation, sales forecasting and review sentiment.
- **Deployment:** Render static site for the React build and Render Python web service for Django.
- **Shopping assistant:** Deterministic catalog-grounded matching. No external LLM provider or API key is required.

## Customer workflows

- Browse the catalog, search and filter products, view product details and compare items.
- Register and sign in with JWT authentication.
- Maintain a wishlist and customer profile; manage saved addresses.
- Place guest or signed-in orders with server-side price, coupon, tax, shipping and inventory validation.
- Use simulated demo payments only. **No real money is charged and no card number, CVV, PIN, OTP or banking password is collected or stored.**
- View order history, cancel eligible orders, request returns and submit product reviews.

## Administration

The React admin overview reports commerce metrics from Django/PostgreSQL. Operational CRUD is available through the authenticated Django admin at `/django-admin/` on the API service. The first administrator is provisioned once through the storefront setup flow; subsequent setup attempts are rejected.

## Local development

### Storefront

```bash
npm install
npm run lint
npm run build
npm run dev
```

### Django API

```bash
cd nexora_django
python -m venv .venv
# Activate the virtual environment
pip install -r requirements.txt
cp .env.example .env
python manage.py makemigrations
python manage.py migrate
python manage.py seed_nexora
python manage.py runserver
```

Set `VITE_API_BASE_URL` for the frontend when the API runs on a different origin. Add the exact frontend origin to Django's `CORS_ALLOWED_ORIGINS`.

## Important API routes

- `/healthz/` — database-aware service health check.
- `/api/catalog/bootstrap` — storefront catalog, coupons and reviews.
- `/api/auth/register`, `/api/auth/login`, `/api/auth/setup-admin` — customer authentication and one-time administrator setup.
- `/api/orders` — server-authoritative checkout and demo payment processing.
- `/api/admin/overview` — role-protected admin metrics.
- `/api/v1/` — versioned Django REST API.
- `/api/docs/` — OpenAPI / Swagger documentation.

## Security and deployment notes

- Keep `DJANGO_SECRET_KEY` and `DATABASE_URL` in Render environment variables; never commit secrets.
- Configure `CORS_ALLOWED_ORIGINS` with the exact deployed storefront origin.
- The current bootstrap deploy generates the initial Django migrations before running `migrate`; after the first migration set is reviewed and committed, remove `makemigrations` from the production build command.
- Keep demo payment mode enabled unless a separately audited real payment integration is intentionally introduced.
- CI checks the TypeScript build and Django checks/tests on pull requests.

