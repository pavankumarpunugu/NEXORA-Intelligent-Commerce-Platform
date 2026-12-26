from django.urls import include, path
from rest_framework import permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.routers import DefaultRouter
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.permissions import IsAdminRole
from apps.audit.models import log_admin_action
from apps.cart.services import get_or_create_cart
from apps.inventory.models import InsufficientStockError, release_reservations_for_order
from .models import Order, OrderItem, OrderStatus, create_order_from_cart

class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    throttle_scope = "checkout"
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "order_number"

class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ["id", "product_name", "sku", "variant_label", "unit_price", "quantity", "line_total"]


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = [
            "id", "order_number", "customer_email", "customer_name", "customer_phone",
            "shipping_address", "delivery_method", "status", "currency",
            "subtotal", "discount_amount", "tax_amount", "shipping_fee", "total_amount",
            "is_demo_order", "items", "created_at",
        ]


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "order_number"

    def get_queryset(self):
        user = self.request.user
        qs = Order.objects.prefetch_related("items").all()
        if user.is_superuser or getattr(user, "role", "") in ("ADMIN", "STAFF"):
            return qs
        return qs.filter(user=user)

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[permissions.AllowAny],
        throttle_classes=[ScopedRateThrottle],
        throttle_scope="checkout",
    )
    def checkout(self, request):
        cart = get_or_create_cart(request)
        try:
            order = create_order_from_cart(
                cart=cart,
                customer_info={
                    "email": request.data.get("email", ""),
                    "name": request.data.get("name", ""),
                    "phone": request.data.get("phone", ""),
                },
                shipping_address=request.data.get("shipping_address", {}),
                delivery_method=request.data.get("delivery_method", "STANDARD"),
                coupon_code=request.data.get("coupon_code", ""),
                idempotency_key=request.headers.get("Idempotency-Key") or request.data.get("idempotency_key"),
                user=request.user,
            )
        except (ValueError, InsufficientStockError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], permission_classes=[IsAdminRole])
    def update_status(self, request, order_number=None):
        order = self.get_object()
        new_status = request.data.get("status", "")
        if new_status not in OrderStatus.values:
            return Response({"detail": "Invalid order status."}, status=400)
        old_status = order.status
        order.status = new_status
        order.save(update_fields=["status", "updated_at"])
        if new_status == OrderStatus.CANCELLED:
            release_reservations_for_order(order.order_number, reason="Admin cancelled order")
        log_admin_action(
            request.user, "ORDER_STATUS_CHANGED", "Order", order.order_number,
            f"Changed {order.order_number}: {old_status} -> {new_status}", request=request,
        )
        return Response(OrderSerializer(order).data)


router = DefaultRouter()
router.register("", OrderViewSet, basename="orders")
urlpatterns = [path("", include(router.urls))]
