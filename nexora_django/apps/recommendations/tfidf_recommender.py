"""Product recommendation engine using TF-IDF vectorization and cosine similarity."""
from collections import Counter
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from apps.catalog.models import Product, RecentlyViewedProduct


def _build_corpus_text(product: Product) -> str:
    tags = " ".join(product.tags or [])
    attrs = " ".join(f"{a.name} {a.value}" for a in product.attributes.all())
    return f"{product.name} {product.brand.name} {product.category.name} {product.short_description} {product.description} {tags} {attrs}"


def get_similar_products(product_id: int, limit: int = 6):
    products = list(
        Product.objects.filter(status="ACTIVE")
        .select_related("brand", "category")
        .prefetch_related("attributes", "images")
    )
    if len(products) < 2:
        return []
    idx_map = {p.id: i for i, p in enumerate(products)}
    if product_id not in idx_map:
        return []

    corpus = [_build_corpus_text(p) for p in products]
    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=4000)
    tfidf_matrix = vectorizer.fit_transform(corpus)
    target_idx = idx_map[product_id]
    scores = cosine_similarity(tfidf_matrix[target_idx : target_idx + 1], tfidf_matrix).flatten()

    ranked = sorted(
        [(scores[i], products[i]) for i in range(len(products)) if i != target_idx],
        key=lambda x: x[0],
        reverse=True,
    )[:limit]
    return [
        {"product_id": p.id, "sku": p.sku, "name": p.name, "slug": p.slug, "score": round(float(s), 4)}
        for s, p in ranked
    ]


def get_personalized_recommendations(user, limit: int = 8):
    if not user or not user.is_authenticated:
        return list(
            Product.objects.filter(status="ACTIVE", is_bestseller=True)
            .order_by("-sold_count")[:limit]
            .values("id", "sku", "name", "slug", "price")
        )

    viewed_ids = list(
        RecentlyViewedProduct.objects.filter(user=user)
        .order_by("-viewed_at")
        .values_list("product_id", flat=True)[:10]
    )
    if not viewed_ids:
        return list(
            Product.objects.filter(status="ACTIVE")
            .order_by("-sold_count", "-rating_avg")[:limit]
            .values("id", "sku", "name", "slug", "price")
        )

    aggregate_scores = Counter()
    for pid in viewed_ids:
        for rec in get_similar_products(pid, limit=6):
            if rec["product_id"] not in viewed_ids:
                aggregate_scores[rec["product_id"]] += rec["score"]

    top_ids = [pid for pid, _ in aggregate_scores.most_common(limit)]
    if not top_ids:
        return []
    products = {p.id: p for p in Product.objects.filter(id__in=top_ids, status="ACTIVE")}
    return [
        {
            "product_id": pid,
            "sku": products[pid].sku,
            "name": products[pid].name,
            "slug": products[pid].slug,
            "affinity_score": round(float(aggregate_scores[pid]), 4),
        }
        for pid in top_ids
        if pid in products
    ]
