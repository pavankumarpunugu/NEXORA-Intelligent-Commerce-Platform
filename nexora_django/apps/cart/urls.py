from django.urls import path
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Product, ProductVariant
from .models import CartItem
from .services import cart_subtotal, get_or_create_cart


class CartItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    variant_label = serializers.CharField(source="variant.label", read_only=True, default="")
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = ["id", "product", "product_name", "product_slug", "variant", "variant_label", "quantity", "unit_price", "line_total"]


class CartDetailView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        cart = get_or_create_cart(request)
        items = cart.items.select_related("product", "variant").all()
        return Response({
            "items": CartItemSerializer(items, many=True).data,
            "subtotal": str(cart_subtotal(cart)),
            "item_count": sum(i.quantity for i in items),
        })

    def post(self, request):
        cart = get_or_create_cart(request)
        product_id = request.data.get("product")
        variant_id = request.data.get("variant")
        quantity = int(request.data.get("quantity", 1))
        if quantity < 1:
            return Response({"detail": "Quantity must be at least 1."}, status=status.HTTP_400_BAD_REQUEST)
        product = Product.objects.filter(id=product_id, status="ACTIVE").first()
        if not product:
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)
        variant = ProductVariant.objects.filter(id=variant_id, product=product).first() if variant_id else None
        available = variant.stock if variant else product.stock
        if quantity > available:
            return Response({"detail": f"Only {available} units available in stock."}, status=status.HTTP_400_BAD_REQUEST)
        item, created = CartItem.objects.get_or_create(
            cart=cart, product=product, variant=variant, defaults={"quantity": quantity}
        )
        if not created:
            if item.quantity + quantity > available:
                return Response({"detail": f"Only {available} units available in stock."}, status=status.HTTP_400_BAD_REQUEST)
            item.quantity += quantity
            item.save(update_fields=["quantity"])
        return Response(CartItemSerializer(item).data, status=status.HTTP_201_CREATED)


class CartItemUpdateView(APIView):
    permission_classes = [permissions.AllowAny]

    def patch(self, request, item_id):
        cart = get_or_create_cart(request)
        item = CartItem.objects.filter(id=item_id, cart=cart).select_related("product", "variant").first()
        if not item:
            return Response({"detail": "Item not found."}, status=status.HTTP_404_NOT_FOUND)
        quantity = int(request.data.get("quantity", 1))
        if quantity <= 0:
            item.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        available = item.variant.stock if item.variant else item.product.stock
        if quantity > available:
            return Response({"detail": f"Only {available} units available."}, status=status.HTTP_400_BAD_REQUEST)
        item.quantity = quantity
        item.save(update_fields=["quantity"])
        return Response(CartItemSerializer(item).data)

    def delete(self, request, item_id):
        cart = get_or_create_cart(request)
        CartItem.objects.filter(id=item_id, cart=cart).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


urlpatterns = [
    path("", CartDetailView.as_view(), name="cart-detail"),
    path("items/<int:item_id>/", CartItemUpdateView.as_view(), name="cart-item-update"),
]
