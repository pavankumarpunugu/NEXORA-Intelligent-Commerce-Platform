"""Admin analytics KPI aggregations and date-filtered CSV export endpoints."""
import csv
from datetime import timedelta
from decimal import Decimal
from django.db.models import Avg, Count, F, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.http import HttpResponse
from django.urls import path
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import CustomUser
from apps.accounts.permissions import IsStaffOrAdmin
from apps.catalog.models import Product
from apps.orders.models import Order, OrderItem, OrderStatus
from apps.payments.models import PaymentTransaction


def _pct_change(current, previous):
    curr = float(current or 0)
    prev = float(previous or 0)
    if prev == 0:
        return 100.0 if curr > 0 else 0.0
    return round(((curr - prev) / prev) * 100.0, 2)


class AdminOverviewKPIView(APIView):
    permission_classes = [IsStaffOrAdmin]

    def get(self, request):
        days = min(365, max(7, int(request.query_params.get("days", 30))))
        now = timezone.now()
        start = now - timedelta(days=days)
        prev_start = start - timedelta(days=days)

        curr_orders = Order.objects.filter(created_at__gte=start).exclude(status=OrderStatus.CANCELLED)
        prev_orders = Order.objects.filter(created_at__gte=prev_start, created_at__lt=start).exclude(
            status=OrderStatus.CANCELLED
        )

        gross = curr_orders.aggregate(s=Sum("total_amount"))["s"] or Decimal("0.00")
        prev_gross = prev_orders.aggregate(s=Sum("total_amount"))["s"] or Decimal("0.00")
        refunded = Order.objects.filter(created_at__gte=start, status=OrderStatus.REFUNDED).aggregate(
            s=Sum("total_amount")
        )["s"] or Decimal("0.00")
        net = max(Decimal("0.00"), gross - refunded)
        order_count = curr_orders.count()
        prev_order_count = prev_orders.count()
        aov = (gross / order_count).quantize(Decimal("0.01")) if order_count else Decimal("0.00")
        units_sold = OrderItem.objects.filter(order__in=curr_orders).aggregate(u=Sum("quantity"))["u"] or 0
        pending = Order.objects.filter(status__in=[OrderStatus.PENDING, OrderStatus.PROCESSING]).count()
        low_stock = Product.objects.filter(stock__lte=F("low_stock_threshold"), status="ACTIVE").count()
        customers = CustomUser.objects.filter(role="CUSTOMER").count()

        by_category = list(
            OrderItem.objects.filter(order__in=curr_orders)
            .values(category=F("product__category__name"))
            .annotate(revenue=Sum("line_total"), units=Sum("quantity"))
            .order_by("-revenue")
        )
        daily_series = list(
            curr_orders.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(revenue=Sum("total_amount"), orders=Count("id"))
            .order_by("day")
        )
        monthly_series = list(
            Order.objects.exclude(status=OrderStatus.CANCELLED)
            .annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(revenue=Sum("total_amount"), orders=Count("id"))
            .order_by("month")
        )
        payment_outcomes = list(
            PaymentTransaction.objects.values("status").annotate(count=Count("id")).order_by("status")
        )

        return Response({
            "note": "All figures reflect DEMO simulated transactions, not real money received.",
            "window_days": days,
            "kpis": {
                "gross_revenue": {"value": str(gross), "delta_pct": _pct_change(gross, prev_gross)},
                "net_revenue": {"value": str(net), "delta_pct": _pct_change(net, prev_gross)},
                "orders": {"value": order_count, "delta_pct": _pct_change(order_count, prev_order_count)},
                "customers": {"value": customers, "delta_pct": 0.0},
                "aov": {"value": str(aov), "delta_pct": 0.0},
                "units_sold": {"value": units_sold, "delta_pct": 0.0},
                "pending_orders": {"value": pending},
                "low_stock_skus": {"value": low_stock},
            },
            "sales_by_category": by_category,
            "daily_revenue": daily_series,
            "monthly_revenue": monthly_series,
            "payment_outcomes": payment_outcomes,
        })


class ExportCSVView(APIView):
    permission_classes = [IsStaffOrAdmin]

    def get(self, request, report_type: str):
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = f'attachment; filename="nexora_{report_type}.csv"'
        writer = csv.writer(response)

        if report_type in ("sales", "orders"):
            writer.writerow(["Order Number", "Date", "Customer", "Status", "Subtotal", "Discount", "Tax", "Shipping", "Total", "Demo"])
            for o in Order.objects.all().order_by("-created_at"):
                writer.writerow([
                    o.order_number, o.created_at.strftime("%Y-%m-%d"), o.customer_email,
                    o.status, o.subtotal, o.discount_amount, o.tax_amount, o.shipping_fee, o.total_amount, o.is_demo_order,
                ])
        elif report_type == "inventory":
            writer.writerow(["SKU", "Product", "Category", "Brand", "Stock", "Threshold", "Price", "Sold"])
            for p in Product.objects.select_related("category", "brand").all():
                writer.writerow([p.sku, p.name, p.category.name, p.brand.name, p.stock, p.low_stock_threshold, p.price, p.sold_count])
        elif report_type == "customers":
            writer.writerow(["Email", "Name", "Role", "Joined", "Active"])
            for u in CustomUser.objects.all():
                writer.writerow([u.email, u.full_name, u.role, u.date_joined.strftime("%Y-%m-%d"), u.is_active])
        else:
            return Response({"detail": "Unknown report type."}, status=400)
        return response


urlpatterns = [
    path("overview/", AdminOverviewKPIView.as_view(), name="analytics-overview"),
    path("export/<str:report_type>/", ExportCSVView.as_view(), name="analytics-export"),
]
