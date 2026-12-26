"""Inventory transactions, stock reservations, and overselling prevention."""
from datetime import timedelta
from django.db import models, transaction
from django.utils import timezone

from apps.catalog.models import Product, ProductVariant


class TxType(models.TextChoices):
    RESTOCK = "RESTOCK", "Restock"
    RESERVATION = "RESERVATION", "Stock Reservation"
    RELEASE = "RELEASE", "Reservation Released"
    SALE = "SALE", "Order Sale Deduction"
    RETURN = "RETURN", "Customer Return"
    ADJUSTMENT = "ADJUSTMENT", "Manual Adjustment"


class InventoryTransaction(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="inventory_txs")
    variant = models.ForeignKey(ProductVariant, on_delete=models.SET_NULL, null=True, blank=True)
    tx_type = models.CharField(max_length=20, choices=TxType.choices)
    quantity_delta = models.IntegerField()
    stock_after = models.PositiveIntegerField()
    reference = models.CharField(max_length=80, blank=True)
    note = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_inventory_transactions"
        ordering = ["-created_at"]


class StockReservation(models.Model):
    order_number = models.CharField(max_length=40, db_index=True)
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    variant = models.ForeignKey(ProductVariant, on_delete=models.SET_NULL, null=True, blank=True)
    quantity = models.PositiveIntegerField()
    expires_at = models.DateTimeField()
    released = models.BooleanField(default=False)
    consumed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_stock_reservations"


class InsufficientStockError(Exception):
    pass


@transaction.atomic
def reserve_stock_for_order(order_number: str, items, ttl_minutes: int = 15):
    """Lock rows with SELECT FOR UPDATE to prevent concurrent overselling."""
    reservations = []
    expires_at = timezone.now() + timedelta(minutes=ttl_minutes)
    for item in items:
        product = Product.objects.select_for_update().get(pk=item.product_id)
        variant = (
            ProductVariant.objects.select_for_update().get(pk=item.variant_id)
            if item.variant_id
            else None
        )
        available = variant.stock if variant else product.stock
        if item.quantity > available:
            raise InsufficientStockError(
                f"Insufficient stock for {product.name}. Requested {item.quantity}, available {available}."
            )
        if variant:
            variant.stock -= item.quantity
            variant.save(update_fields=["stock"])
        product.stock = max(0, product.stock - item.quantity)
        product.save(update_fields=["stock"])

        res = StockReservation.objects.create(
            order_number=order_number,
            product=product,
            variant=variant,
            quantity=item.quantity,
            expires_at=expires_at,
        )
        InventoryTransaction.objects.create(
            product=product,
            variant=variant,
            tx_type=TxType.RESERVATION,
            quantity_delta=-item.quantity,
            stock_after=variant.stock if variant else product.stock,
            reference=order_number,
            note="Atomic checkout reservation",
        )
        reservations.append(res)
    return reservations


@transaction.atomic
def release_reservations_for_order(order_number: str, reason: str = "Payment failed or cancelled"):
    pending = StockReservation.objects.filter(
        order_number=order_number, released=False, consumed=False
    ).select_for_update()
    for res in pending:
        product = Product.objects.select_for_update().get(pk=res.product_id)
        variant = (
            ProductVariant.objects.select_for_update().get(pk=res.variant_id)
            if res.variant_id
            else None
        )
        if variant:
            variant.stock += res.quantity
            variant.save(update_fields=["stock"])
        product.stock += res.quantity
        product.save(update_fields=["stock"])
        res.released = True
        res.save(update_fields=["released"])
        InventoryTransaction.objects.create(
            product=product,
            variant=variant,
            tx_type=TxType.RELEASE,
            quantity_delta=res.quantity,
            stock_after=variant.stock if variant else product.stock,
            reference=order_number,
            note=reason,
        )


@transaction.atomic
def consume_reservations_for_order(order_number: str):
    pending = StockReservation.objects.filter(
        order_number=order_number, released=False, consumed=False
    ).select_for_update()
    for res in pending:
        res.consumed = True
        res.save(update_fields=["consumed"])
        Product.objects.filter(pk=res.product_id).update(
            sold_count=models.F("sold_count") + res.quantity
        )
        InventoryTransaction.objects.create(
            product_id=res.product_id,
            variant_id=res.variant_id,
            tx_type=TxType.SALE,
            quantity_delta=0,
            stock_after=res.variant.stock if res.variant else res.product.stock,
            reference=order_number,
            note="Reservation finalized on demo payment success",
        )
