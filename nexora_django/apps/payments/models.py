"""Simulated DEMO Payment Gateway models and server-side processing.

IMPORTANT:
- This is strictly a simulated payment system for demonstration.
- NO real money is charged.
- NEVER collect or store real card numbers, CVV, PIN, OTP, or banking passwords.
"""
import uuid
from django.db import models, transaction

from apps.inventory.models import consume_reservations_for_order, release_reservations_for_order
from apps.orders.models import Order, OrderStatus


class PaymentMethod(models.TextChoices):
    CARD = "CARD", "Demo Card"
    UPI = "UPI", "Demo UPI"
    NET_BANKING = "NET_BANKING", "Demo Net Banking"
    WALLET = "WALLET", "Demo Wallet"


class PaymentStatus(models.TextChoices):
    INITIATED = "INITIATED", "Initiated"
    SUCCESS = "SUCCESS", "Successful (Demo)"
    FAILED = "FAILED", "Failed (Demo)"
    PENDING = "PENDING", "Pending (Demo)"
    CANCELLED = "CANCELLED", "Cancelled (Demo)"
    REFUNDED = "REFUNDED", "Refunded (Demo)"


class PaymentTransaction(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="payments")
    transaction_ref = models.CharField(max_length=48, unique=True, db_index=True)
    gateway_ref = models.CharField(max_length=64, blank=True)
    method = models.CharField(max_length=20, choices=PaymentMethod.choices)
    status = models.CharField(max_length=20, choices=PaymentStatus.choices, default=PaymentStatus.INITIATED)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    is_demo = models.BooleanField(default=True, editable=False)
    demo_note = models.CharField(
        max_length=200,
        default="DEMO CHECKOUT — NO REAL MONEY WILL BE CHARGED.",
    )
    failure_reason = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "nx_payment_transactions"
        ordering = ["-created_at"]


@transaction.atomic
def process_demo_payment(order: Order, method: str, simulated_outcome: str) -> PaymentTransaction:
    """Server-side simulated payment execution — ignores any untrusted browser redirects."""
    if method not in PaymentMethod.values:
        raise ValueError("Unsupported payment method.")
    if simulated_outcome not in (
        PaymentStatus.SUCCESS,
        PaymentStatus.FAILED,
        PaymentStatus.PENDING,
        PaymentStatus.CANCELLED,
    ):
        raise ValueError("Unsupported simulated outcome.")

    tx = PaymentTransaction.objects.create(
        order=order,
        transaction_ref=f"TXN-DEMO-{uuid.uuid4().hex[:10].upper()}",
        gateway_ref=f"GW-SIM-{uuid.uuid4().hex[:8].upper()}",
        method=method,
        status=simulated_outcome,
        amount=order.total_amount,
        currency=order.currency,
        is_demo=True,
        failure_reason="Simulated demo decline" if simulated_outcome == PaymentStatus.FAILED else "",
    )

    if simulated_outcome == PaymentStatus.SUCCESS:
        order.status = OrderStatus.CONFIRMED
        order.save(update_fields=["status", "updated_at"])
        consume_reservations_for_order(order.order_number)
    elif simulated_outcome in (PaymentStatus.FAILED, PaymentStatus.CANCELLED):
        order.status = OrderStatus.CANCELLED
        order.save(update_fields=["status", "updated_at"])
        release_reservations_for_order(
            order.order_number, reason=f"Demo payment {simulated_outcome.lower()}"
        )
    return tx
