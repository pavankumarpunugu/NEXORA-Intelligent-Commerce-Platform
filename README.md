# NEXORA — Intelligent Commerce Platform

NEXORA is a single-domain full-stack commerce application. Django serves the React storefront, customer/admin pages, static frontend assets, and commerce APIs from one Render web service.

## Production architecture

- **One application URL:** https://nexoraecom.onrender.com
- **Frontend:** React, TypeScript, Vite and Tailwind CSS. Vite builds the frontend into static assets served by Django/WhiteNoise.
- **Backend:** Python 3.12+, Django, Django REST Framework and SimpleJWT.
- **Database:** PostgreSQL (Neon in production). SQLite is only a local development fallback.
- **Machine learning:** Local scikit-learn, Pandas and NumPy modules. No Gemini, OpenAI or Groq API keys or external LLM dependency.
- **Payments:** Simulated demo payments only. No real money is charged and no card number, CVV, PIN, OTP or banking password is collected or stored.

## Customer workflows

- Browse, search and filter products; view product details.
- Register and sign in with JWT authentication.
- Maintain a wishlist, profile and saved addresses.
- Place guest or signed-in orders with server-side price, coupon, tax, shipping and inventory validation.
- View order history, cancel eligible orders, request returns and submit product reviews.

## Administration and APIs

- Django admin: `/django-admin/`
- Health check: `/healthz/`
- Catalog bootstrap: `/api/catalog/bootstrap`
- Customer authentication: `/api/auth/`
- Checkout: `/api/orders`
- Admin overview: `/api/admin/overview`
- Versioned APIs: `/api/v1/`
- OpenAPI documentation: `/api/docs/`

The Django admin is the management interface for registered commerce models. The React admin dashboard must only expose operational actions backed by implemented, permission-protected API endpoints.

## Local development

### Frontend
```bash
npm install
npm run lint
npm run build
npm run dev
```

### Django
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

For local split-origin development only, set `VITE_API_BASE_URL` and configure Django `CORS_ALLOWED_ORIGINS`. Production uses the same origin for frontend and API.

## Deployment and security

- Deploy the Django service from the repository root configuration in Render, using the `nexora_django/` Python project and built frontend assets.
- Keep `DJANGO_SECRET_KEY` and `DATABASE_URL` in the Render environment; never commit secrets.
- Keep demo payment mode enabled unless a separately audited real payment integration is intentionally introduced.
- Commit reviewed Django migrations and run `migrate` during deployment; do not generate migrations as a production build side effect.
- CI checks the frontend TypeScript build and Django checks/tests on pull requests.
