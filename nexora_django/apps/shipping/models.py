from django.db import models
from django.urls import path
from rest_framework import generics, permissions, serializers

from apps.orders.models import Order


class Shipment(models.Model):
    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="shipment")
    carrier = models.CharField(max_length=80, default="NEXORA Express")
    tracking_number = models.CharField(max_length=80, unique=True)
    status = models.CharField(max_length=40, default="PREPARING")
    estimated_delivery = models.DateField(null=True, blank=True)
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    checkpoints = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "nx_shipments"


class ShipmentSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)

    class Meta:
        model = Shipment
        fields = ["id", "order_number", "carrier", "tracking_number", "status", "estimated_delivery", "checkpoints"]


class ShipmentTrackView(generics.RetrieveAPIView):
    queryset = Shipment.objects.select_related("order")
    serializer_class = ShipmentSerializer
    permission_classes = [permissions.AllowAny]
    lookup_field = "tracking_number"


urlpatterns = [path("track/<str:tracking_number>/", ShipmentTrackView.as_view(), name="shipment-track")]
