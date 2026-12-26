from django.urls import include, path
from rest_framework import permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from decimal import Decimal

from apps.accounts.permissions import IsAdminOrReadOnly
from apps.cart.services import cart_subtotal, get_or_create_cart
from .models import Coupon, validate_and_calculate_coupon


class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = [
            "id", "code", "description", "discount_type", "value", "max_discount",
            "min_order_amount", "usage_limit", "per_customer_limit", "times_used",
            "valid_from", "valid_until", "is_active",
        ]


class CouponViewSet(viewsets.ModelViewSet):
    queryset = Coupon.objects.all()
    serializer_class = CouponSerializer
    permission_classes = [IsAdminOrReadOnly]

    @action(detail=False, methods=["post"], permission_classes=[permissions.AllowAny])
    def validate(self, request):
        code = request.data.get("code", "")
        cart = get_or_create_cart(request)
        items = list(cart.items.select_related("product", "variant"))
        subtotal = cart_subtotal(cart)
        coupon, discount, error = validate_and_calculate_coupon(code, subtotal, items, request.user)
        if error:
            return Response({"valid": False, "detail": error, "discount": "0.00"}, status=400)
        return Response({
            "valid": True,
            "code": coupon.code if coupon else "",
            "discount": str(discount),
            "subtotal": str(subtotal),
            "after_discount": str(max(Decimal("0.00"), subtotal - discount)),
        })


router = __import__("rest_framework.routers", fromlist=["DefaultRouter"]).DefaultRouter()
router.register("", CouponViewSet, basename="coupons")
urlpatterns = [path("", include(router.urls))]
