from django.conf import settings
from django.db import models
from django.urls import path
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Product


class Wishlist(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wishlist")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "nx_wishlists"


class WishlistItem(models.Model):
    wishlist = models.ForeignKey(Wishlist, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_wishlist_items"
        unique_together = ("wishlist", "product")


class WishlistItemSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="product.name", read_only=True)
    slug = serializers.CharField(source="product.slug", read_only=True)
    price = serializers.DecimalField(source="product.price", max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = WishlistItem
        fields = ["id", "product", "name", "slug", "price", "added_at"]


class WishlistView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        wl, _ = Wishlist.objects.get_or_create(user=request.user)
        return Response(WishlistItemSerializer(wl.items.select_related("product"), many=True).data)

    def post(self, request):
        wl, _ = Wishlist.objects.get_or_create(user=request.user)
        product = Product.objects.filter(id=request.data.get("product")).first()
        if not product:
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)
        item, created = WishlistItem.objects.get_or_create(wishlist=wl, product=product)
        if not created:
            item.delete()
            return Response({"wishlisted": False})
        return Response({"wishlisted": True, "item": WishlistItemSerializer(item).data}, status=status.HTTP_201_CREATED)


urlpatterns = [path("", WishlistView.as_view(), name="wishlist")]
