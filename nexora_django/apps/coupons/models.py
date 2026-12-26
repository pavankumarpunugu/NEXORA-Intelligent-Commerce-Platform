"""Coupon & discount business logic using Decimal math."""
from decimal import Decimal
from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.catalog.models import Category, Product


class DiscountType(models.TextChoices):
    PERCENT = "PERCENT", "Percentage"
    FIXED = "FIXED", "Fixed Amount"


class Coupon(models.Model):
    code = models.CharField(max_length=40, unique=True, db_index=True)
    description = models.CharField(max_length=200, blank=True)
    discount_type = models.CharField(max_length=12, choices=DiscountType.choices)
    value = models.DecimalField(max_digits=10, decimal_places=2)
    max_discount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    min_order_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    usage_limit = models.PositiveIntegerField(null=True, blank=True)
    per_customer_limit = models.PositiveIntegerField(default=1)
    times_used = models.PositiveIntegerField(default=0)
    valid_from = models.DateTimeField()
    valid_until = models.DateTimeField()
    is_active = models.BooleanField(default=True)
    categories = models.ManyToManyField(Category, blank=True)
    products = models.ManyToManyField(Product, blank=True)

    class Meta:
        db_table = "nx_coupons"
        ordering = ["-valid_until"]

    def __str__(self):
        return f"{self.code} ({self.discount_type} {self.value})"


class CouponUsage(models.Model):
    coupon = models.ForeignKey(Coupon, on_delete=models.CASCADE, related_name="usages")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    order_number = models.CharField(max_length=40)
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2)
    used_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_coupon_usages"


def validate_and_calculate_coupon(code: str, subtotal: Decimal, items, user=None):
    """Validate coupon eligibility server-side and return (coupon, discount_amount, error)."""
    if not code:
        return None, Decimal("0.00"), None
    coupon = Coupon.objects.filter(code__iexact=code.strip(), is_active=True).first()
    if not coupon:
        return None, Decimal("0.00"), "Invalid or inactive coupon code."
    now = timezone.now()
    if now < coupon.valid_from or now > coupon.valid_until:
        return None, Decimal("0.00"), "This coupon has expired or is not yet active."
    if coupon.usage_limit is not None and coupon.times_used >= coupon.usage_limit:
        return None, Decimal("0.00"), "This coupon has reached its global usage limit."
    if user and user.is_authenticated:
        used_by_user = CouponUsage.objects.filter(coupon=coupon, user=user).count()
        if used_by_user >= coupon.per_customer_limit:
            return None, Decimal("0.00"), "You have already used this coupon the maximum number of times."
    if subtotal < coupon.min_order_amount:
        return None, Decimal("0.00"), f"Minimum order amount of ₹{coupon.min_order_amount} required."

    restricted_cats = set(coupon.categories.values_list("id", flat=True))
    restricted_prods = set(coupon.products.values_list("id", flat=True))
    eligible_total = Decimal("0.00")
    for item in items:
        product = item.product
        if not restricted_cats and not restricted_prods:
            eligible_total += item.line_total
        elif product.category_id in restricted_cats or product.id in restricted_prods:
            eligible_total += item.line_total

    if eligible_total <= Decimal("0.00"):
        return None, Decimal("0.00"), "Coupon does not apply to items in your cart."

    if coupon.discount_type == DiscountType.PERCENT:
        discount = (eligible_total * coupon.value / Decimal("100")).quantize(Decimal("0.01"))
        if coupon.max_discount:
            discount = min(discount, coupon.max_discount)
    else:
        discount = min(coupon.value, eligible_total)

    return coupon, min(discount, subtotal).quantize(Decimal("0.01")), None
