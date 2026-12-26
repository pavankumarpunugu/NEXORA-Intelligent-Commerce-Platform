# NEXORA — Intelligent Commerce Platform (Python / Django / DRF / PostgreSQL / AI-ML)

> **Environment Note (Honest Architecture Disclosure):**
> This project was authored inside Google AI Studio Build, whose runtime provides **Node.js + Vite + React** and **Python 3.11.2 without `pip`, Django, PostgreSQL, or `curl`/`wget`**.
> Per the project's non-negotiable rules, **no Node.js backend was substituted for Django**. This directory (`nexora_django/`) preserves the complete, portable **Python 3.12+ / Django 5.x / DRF / PostgreSQL / Scikit-learn** backend ready for local development or Render deployment.

## Architecture Overview

- **Backend**: Python 3.12+, Django 5.1+, Django REST Framework, SimpleJWT + Session auth, `drf-spectacular` OpenAPI docs (`/api/docs/`)
- **Database**: PostgreSQL (via `DATABASE_URL`), SQLite fallback in dev only
- **Frontend Templates**: HTML5, CSS3 design tokens (`static/css/nexora.css`), ES6+ (`static/js/nexora.js`), Bootstrap 5
- **AI / ML**: `scikit-learn`, `pandas`, `numpy`, `joblib`
  - `apps/recommendations/tfidf_recommender.py` — TF-IDF + cosine similarity product & personalized recommendations
  - `apps/recommendations/rfm_segmentation.py` — K-Means clustering on Recency, Frequency, Monetary, AOV
  - `apps/recommendations/sales_forecasting.py` — Ridge regression with lag/rolling/calendar features + MAE/RMSE holdout metrics
  - `apps/recommendations/sentiment.py` — Deterministic Positive/Neutral/Negative review sentiment classifier
  - `apps/recommendations/assistant.py` — Deterministic shopping assistant grounded strictly on live ORM catalog; no external LLM API or key required
- **Deployment**: Gunicorn, WhiteNoise, `Procfile`, `render.yaml`

## Django Apps

`accounts` · `catalog` · `cart` · `wishlist` · `coupons` · `inventory` · `orders` · `payments` · `reviews` · `shipping` · `returns` · `analytics` · `recommendations` · `notifications` · `support` · `audit`

## Local Quickstart (Python 3.12+ & PostgreSQL)

```bash
cd nexora_django
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your DJANGO_SECRET_KEY, DATABASE_URL, and demo account passwords

python manage.py makemigrations
python manage.py migrate
python manage.py seed_nexora

# Optional: download licensed product photos via Pexels API
export PEXELS_API_KEY=your_key_here
python scripts/fetch_product_images.py

# Run test suite
pytest

# Run server
python manage.py runserver
```

## Pricing & Shipping Assumptions

- Currency: **INR (₹)** using `Decimal` arithmetic exclusively on the server.
- Tax (GST): **18.00%** calculated on `(subtotal - discount)`.
- Standard shipping: **Free** at or above **₹2,999**, otherwise **₹149**.
- Express shipping: **₹349** flat.
- Demo payment gateway: Always sets `is_demo=True`. **NO real money is charged** and no card numbers, CVV, PIN, or OTP are collected or stored.
