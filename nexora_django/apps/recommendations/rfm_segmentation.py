"""RFM customer segmentation using K-Means clustering (Pandas + Scikit-learn)."""
import numpy as np
import pandas as pd
from django.utils import timezone
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

from apps.orders.models import Order, OrderStatus


def run_rfm_segmentation(n_clusters: int = 4) -> dict:
    orders = list(
        Order.objects.filter(user__isnull=False)
        .exclude(status=OrderStatus.CANCELLED)
        .values("user_id", "user__email", "created_at", "total_amount")
    )
    if len(orders) < 8:
        return {
            "status": "insufficient_data",
            "message": "At least 8 non-cancelled orders are required for K-Means RFM clustering.",
            "segments": [],
            "customers": [],
        }

    df = pd.DataFrame(orders)
    df["total_amount"] = df["total_amount"].astype(float)
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    now = pd.Timestamp(timezone.now())

    rfm = df.groupby(["user_id", "user__email"]).agg(
        recency_days=("created_at", lambda s: max(0, (now - s.max()).days)),
        frequency=("created_at", "count"),
        monetary=("total_amount", "sum"),
    ).reset_index()
    rfm["aov"] = rfm["monetary"] / rfm["frequency"].clip(lower=1)

    if len(rfm) < n_clusters:
        return {
            "status": "insufficient_data",
            "message": f"Found {len(rfm)} unique customers; need at least {n_clusters} for clustering.",
            "segments": [],
            "customers": rfm.to_dict(orient="records"),
        }

    features = ["recency_days", "frequency", "monetary", "aov"]
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(rfm[features])
    model = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    rfm["cluster"] = model.fit_predict(X_scaled)

    # Order clusters by mean monetary value to produce interpretable labels
    cluster_rank = (
        rfm.groupby("cluster")["monetary"].mean().sort_values(ascending=False).index.tolist()
    )
    labels = ["Champions", "Loyal Customers", "Growth Potential", "At-Risk / Dormant"]
    label_map = {cid: labels[i] if i < len(labels) else f"Segment {i+1}" for i, cid in enumerate(cluster_rank)}
    rfm["segment"] = rfm["cluster"].map(label_map)

    summary = (
        rfm.groupby("segment")
        .agg(
            customer_count=("user_id", "count"),
            avg_recency_days=("recency_days", "mean"),
            avg_frequency=("frequency", "mean"),
            avg_monetary=("monetary", "mean"),
            avg_aov=("aov", "mean"),
        )
        .round(2)
        .reset_index()
        .to_dict(orient="records")
    )

    return {
        "status": "ok",
        "model": "KMeans(n_clusters=4, StandardScaler)",
        "total_customers": int(len(rfm)),
        "segments": summary,
        "customers": rfm.round(2).to_dict(orient="records"),
    }
