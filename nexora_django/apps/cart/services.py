"""Cart services including guest-to-user merge and stock validation."""
from decimal import Decimal
from django.db import transaction

from .models import Cart, CartItem


def get_or_create_cart(request):
    if request.user.is_authenticated:
        cart, _ = Cart.objects.get_or_create(user=request.user)
        return cart
    if not request.session.session_key:
        request.session.create()
    cart, _ = Cart.objects.get_or_create(session_key=request.session.session_key)
    return cart


@transaction.atomic
def merge_guest_cart_to_user(session_key: str, user):
    if not session_key:
        return None
    try:
        guest_cart = Cart.objects.prefetch_related("items").get(session_key=session_key)
    except Cart.DoesNotExist:
        return None
    user_cart, _ = Cart.objects.get_or_create(user=user)
    for item in guest_cart.items.select_related("product", "variant"):
        available = item.variant.stock if item.variant else item.product.stock
        existing, created = CartItem.objects.get_or_create(
            cart=user_cart,
            product=item.product,
            variant=item.variant,
            defaults={"quantity": min(item.quantity, max(available, 0))},
        )
        if not created:
            existing.quantity = min(existing.quantity + item.quantity, max(available, 0))
            existing.save(update_fields=["quantity"])
    guest_cart.delete()
    return user_cart


def cart_subtotal(cart: Cart) -> Decimal:
    total = Decimal("0.00")
    for item in cart.items.select_related("product", "variant"):
        total += item.line_total
    return total.quantize(Decimal("0.01"))
