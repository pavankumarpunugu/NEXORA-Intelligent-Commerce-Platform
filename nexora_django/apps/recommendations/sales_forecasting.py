"""Time-series sales forecasting using engineered lag & rolling features (Scikit-learn)."""
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error

from apps.orders.models import Order, OrderStatus


def forecast_daily_sales(horizon_days: int = 14) -> dict:
    """Forecast future daily demo order revenue with honest holdout evaluation metrics."""
    rows = list(
        Order.objects.exclude(status=OrderStatus.CANCELLED)
        .values("created_at", "total_amount")
    )
    if len(rows) < 20:
        return {
            "status": "insufficient_data",
            "message": "At least 20 orders across historical dates are needed to train the forecast model.",
            "forecast": [],
            "metrics": {},
            "disclaimer": "Demo orders only — forecasts are illustrative and never guaranteed.",
        }

    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["created_at"], utc=True).dt.floor("D")
    df["revenue"] = df["total_amount"].astype(float)
    daily = df.groupby("date")["revenue"].sum().asfreq("D", fill_value=0.0).reset_index()

    if len(daily) < 21:
        avg_rev = float(daily["revenue"].mean())
        last_date = daily["date"].max()
        return {
            "status": "fallback_moving_average",
            "model": "7-Day Moving Average Fallback",
            "forecast": [
                {
                    "date": (last_date + pd.Timedelta(days=i + 1)).strftime("%Y-%m-%d"),
                    "predicted_revenue": round(avg_rev, 2),
                }
                for i in range(horizon_days)
            ],
            "metrics": {},
            "disclaimer": "Insufficient history for Ridge lag regression; using moving-average fallback.",
        }

    daily["day_of_week"] = daily["date"].dt.dayofweek
    daily["day_of_month"] = daily["date"].dt.day
    daily["lag_1"] = daily["revenue"].shift(1)
    daily["lag_7"] = daily["revenue"].shift(7)
    daily["rolling_7"] = daily["revenue"].shift(1).rolling(7).mean()
    feature_df = daily.dropna().reset_index(drop=True)

    features = ["day_of_week", "day_of_month", "lag_1", "lag_7", "rolling_7"]
    split_idx = max(1, int(len(feature_df) * 0.8))
    X_train, y_train = feature_df[features].iloc[:split_idx], feature_df["revenue"].iloc[:split_idx]
    X_test, y_test = feature_df[features].iloc[split_idx:], feature_df["revenue"].iloc[split_idx:]

    model = Ridge(alpha=1.0)
    model.fit(X_train, y_train)
    preds_test = np.clip(model.predict(X_test), 0, None)
    mae = float(mean_absolute_error(y_test, preds_test))
    rmse = float(root_mean_squared_error(y_test, preds_test))

    history = daily["revenue"].tolist()
    last_date = daily["date"].max()
    forecasts = []
    for step in range(1, horizon_days + 1):
        f_date = last_date + pd.Timedelta(days=step)
        lag_1 = history[-1]
        lag_7 = history[-7] if len(history) >= 7 else history[0]
        roll_7 = float(np.mean(history[-7:]))
        row = pd.DataFrame([{
            "day_of_week": f_date.dayofweek,
            "day_of_month": f_date.day,
            "lag_1": lag_1,
            "lag_7": lag_7,
            "rolling_7": roll_7,
        }])
        pred = max(0.0, float(model.predict(row)[0]))
        history.append(pred)
        forecasts.append({"date": f_date.strftime("%Y-%m-%d"), "predicted_revenue": round(pred, 2)})

    return {
        "status": "ok",
        "model": "Ridge(alpha=1.0) with lag_1, lag_7, rolling_7, calendar features",
        "metrics": {"mae": round(mae, 2), "rmse": round(rmse, 2), "holdout_days": int(len(X_test))},
        "historical_tail": [
            {"date": r["date"].strftime("%Y-%m-%d"), "actual_revenue": round(float(r["revenue"]), 2)}
            for _, r in daily.tail(21).iterrows()
        ],
        "forecast": forecasts,
        "disclaimer": "Demo orders only — forecasts represent model estimates and are not guaranteed.",
    }
