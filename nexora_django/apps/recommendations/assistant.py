"""Deterministic shopping assistant grounded in the live NEXORA catalog."""
import re

from apps.catalog.models import Product


def answer_shopping_query(user_message: str) -> dict:
    """Recommend real active products using local catalog matching only."""
    products = list(
        Product.objects.filter(status="ACTIVE")
        .select_related("brand", "category")
        .order_by("-sold_count", "name")[:100]
    )
    tokens = {
        token for token in re.findall(r"[a-z0-9]+", user_message.lower())
        if len(token) > 1
    }
    budget_match = re.search(r"(?:under|below|budget|less than)\s*₹?\s*([\d,]+)", user_message.lower())
    budget = int(budget_match.group(1).replace(",", "")) if budget_match else None

    scored = []
    for product in products:
        searchable = " ".join([
            product.name, product.brand.name, product.category.name,
            product.short_description, product.description, " ".join(product.tags or []),
        ]).lower()
        score = sum(1 for token in tokens if token in searchable)
        if budget is not None:
            if product.price <= budget:
                score += 3
            else:
                score -= 3
        if score > 0:
            scored.append((score, product))

    scored.sort(key=lambda item: (item[0], item[1].sold_count, item[1].stock), reverse=True)
    matches = [product for _, product in scored[:5]]
    if not matches:
        matches = [product for product in products if product.stock > 0][:5]

    if not matches:
        reply = "I couldn't find any active products in the catalog right now. Please try again later."
    elif scored:
        details = "; ".join(
            f"{p.brand.name} {p.name} (₹{p.price:,.2f}, "
            f"{p.stock} in stock)" for p in matches[:3]
        )
        reply = f"Based on the live NEXORA catalog, these are the closest matches: {details}."
    else:
        details = "; ".join(
            f"{p.brand.name} {p.name} (₹{p.price:,.2f})" for p in matches[:3]
        )
        reply = f"I couldn't find an exact match, but these popular in-stock products may help: {details}."

    return {"available": True, "reply": reply, "matched_products": [
        {"id": p.id, "sku": p.sku, "name": p.name, "price": str(p.price), "stock": p.stock}
        for p in matches
    ]}
