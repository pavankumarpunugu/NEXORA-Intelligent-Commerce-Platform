from django.urls import path
from rest_framework import generics, serializers

from apps.accounts.permissions import IsStaffOrAdmin
from .models import InventoryTransaction


class InventoryTxSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = InventoryTransaction
        fields = ["id", "sku", "product_name", "tx_type", "quantity_delta", "stock_after", "reference", "note", "created_at"]


class InventoryListView(generics.ListAPIView):
    queryset = InventoryTransaction.objects.select_related("product", "variant").all()
    serializer_class = InventoryTxSerializer
    permission_classes = [IsStaffOrAdmin]


urlpatterns = [path("transactions/", InventoryListView.as_view(), name="inventory-txs")]
