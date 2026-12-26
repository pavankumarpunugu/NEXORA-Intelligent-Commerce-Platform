"""Order models and server-side Decimal pricing/checkout engine."""
from decimal import Decimal
import uuid
from django.conf import settings
from django.db import models, transaction

from apps.catalog.models import Product, ProductVariant
from apps.coupons.models import Coupon, CouponUsage, validate_and_calculate_coupon
from apps.inventory.models import InsufficientStockError, reserve_stock_for_order


class OrderStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    CONFIRMED = "CONFIRMED", "Confirmed"
    PROCESSING = "PROCESSING", "Processing"
    PACKED = "PACKED", "Packed"
    SHIPPED = "SHIPPED", "Shipped"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY", "Out for Delivery"
    DELIVERED = "DELIVERED", "Delivered"
    CANCELLED = "CANCELLED", "Cancelled"
    RETURN_REQUESTED = "RETURN_REQUESTED", "Return Requested"
    RETURNED = "RETURNED", "Returned"
    REFUNDED = "REFUNDED", "Refunded"


class DeliveryMethod(models.TextChoices):
    STANDARD = "STANDARD", "Standard Delivery (3–5 Days)"
    EXPRESS = "EXPRESS", "Express Delivery (1–2 Days)"


def generate_order_number() -> str:
    return f"NXR-{uuid.uuid4().hex[:8].upper()}"


class Order(models.Model):
    order_number = models.CharField(max_length=32, unique=True, default=generate_order_number, db_index=True)
    idempotency_key = models.CharField(max_length=80, unique=True, null=True, blank=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="orders"
    )
    customer_email = models.EmailField()
    customer_name = models.CharField(max_length=140)
    customer_phone = models.CharField(max_length=20)
    shipping_address = models.JSONField()
    delivery_method = models.CharField(max_length=20, choices=DeliveryMethod.choices, default=DeliveryMethod.STANDARD)
    status = models.CharField(max_length=24, choices=OrderStatus.choices, default=OrderStatus.PENDING, db_index=True)
    coupon = models.ForeignKey(Coupon, on_delete=models.SET_NULL, null=True, blank=True)
    currency = models.CharField(max_length=3, default="INR")
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2)
    shipping_fee = models.DecimalField(max_digits=12, decimal_places=2)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)
    is_demo_order = models.BooleanField(default=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "nx_orders"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.order_number} ({self.status}) — ₹{self.total_amount}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    variant = models.ForeignKey(ProductVariant, on_delete=models.SET_NULL, null=True, blank=True)
    product_name = models.CharField(max_length=200)
    sku = models.CharField(max_length=60)
    variant_label = models.CharField(max_length=100, blank=True)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField()
    line_total = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        db_table = "nx_order_items"


def compute_order_totals(subtotal: Decimal, discount: Decimal, delivery_method: str) -> dict:
    """Server-side authoritative Decimal financial calculation (never trust browser totals).

    Assumptions:
    - Tax (GST) default: 18.00% applied on (subtotal - discount).
    - Standard shipping free above ₹2,999, otherwise ₹149.
    - Express shipping flat ₹349.
    """
    taxable = max(Decimal("0.00"), subtotal - discount)
    tax_rate = settings.TAX_RATE_PERCENT / Decimal("100")
    tax_amount = (taxable * tax_rate).quantize(Decimal("0.01"))
    if delivery_method == DeliveryMethod.EXPRESS:
        shipping_fee = settings.EXPRESS_SHIPPING_FEE
    else:
        shipping_fee = (
            Decimal("0.00") if taxable >= settings.FREE_SHIPPING_THRESHOLD else settings.STANDARD_SHIPPING_FEE
        )
    total = (taxable + tax_amount + shipping_fee).quantize(Decimal("0.01"))
    return {
        "subtotal": subtotal.quantize(Decimal("0.01")),
        "discount_amount": discount.quantize(Decimal("0.01")),
        "tax_amount": tax_amount,
        "shipping_fee": shipping_fee.quantize(Decimal("0.01")),
        "total_amount": total,
    }


@transaction.atomic
def create_order_from_cart(
    cart,
    customer_info: dict,
    shipping_address: dict,
    delivery_method: str = DeliveryMethod.STANDARD,
    coupon_code: str = "",
    idempotency_key: str = None,
    user=None,
) -> Order:
    if idempotency_key:
        existing = Order.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return existing

    cart_items = list(cart.items.select_related("product", "variant"))
    if not cart_items:
        raise ValueError("Cannot place an order with an empty cart.")

    subtotal = sum((item.line_total for item in cart_items), Decimal("0.00")).quantize(Decimal("0.01"))
    coupon, discount, err = validate_and_calculate_coupon(coupon_code, subtotal, cart_items, user)
    if err:
        raise ValueError(err)

    totals = compute_order_totals(subtotal, discount, delivery_method)
    order = Order.objects.create(
        idempotency_key=idempotency_key,
        user=user if user and user.is_authenticated else None,
        customer_email=customer_info["email"],
        customer_name=customer_info["name"],
        customer_phone=customer_info["phone"],
        shipping_address=shipping_address,
        delivery_method=delivery_method,
        coupon=coupon,
        is_demo_order=True,
        **totals,
    )

    for item in cart_items:
        OrderItem.objects.create(
            order=order,
            product=item.product,
            variant=item.variant,
            product_name=item.product.name,
            sku=item.variant.variant_sku if item.variant else item.product.sku,
            variant_label=item.variant.label if item.variant else "",
            unit_price=item.unit_price,
            quantity=item.quantity,
            line_total=item.line_total,
        )

    reserve_stock_for_order(order.order_number, cart_items)

    if coupon:
        Coupon.objects.filter(pk=coupon.pk).update(times_used=models.F("times_used") + 1)
        if user and user.is_authenticated:
            CouponUsage.objects.create(
                coupon=coupon, user=user, order_number=order.order_number, discount_amount=discount
            )

    cart.items.all().delete()
    return order
