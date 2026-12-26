"""Optional server-side Gemini shopping assistant grounded strictly on live ORM data."""
import os
from apps.catalog.models import Product


def answer_shopping_query(user_message: str) -> dict:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return {
            "available": False,
            "reply": "The AI shopping assistant is currently disabled because GEMINI_API_KEY is not configured on the server. All storefront and ML features remain available.",
        }

    # Pull live, verified catalog facts (never let model invent stock, price, or SKUs)
    products = list(
        Product.objects.filter(status="ACTIVE")
        .select_related("brand", "category")
        .order_by("-sold_count")[:25]
    )
    catalog_context = "\n".join(
        f"- {p.sku} | {p.brand.name} {p.name} ({p.category.name}) | INR {p.price} | Stock: {p.stock}"
        for p in products
    )

    from google import genai  # Lazy optional import

    client = genai.Client(api_key=api_key)
    system_prompt = (
        "You are the NEXORA shopping assistant. ONLY reference products, prices, SKUs, and stock "
        "counts listed in the catalog context below. Never invent products, discounts, or policies. "
        "Shipping policy: Free standard shipping on orders >= INR 2,999; otherwise INR 149. "
        "Express shipping is INR 349. Returns are accepted within 14 days of delivery.\n\n"
        f"LIVE CATALOG:\n{catalog_context}"
    )
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=f"{system_prompt}\n\nCustomer question: {user_message}",
    )
    return {"available": True, "reply": response.text or ""}
