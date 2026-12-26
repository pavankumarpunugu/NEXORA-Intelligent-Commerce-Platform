from django.conf import settings
from django.db import models
from django.urls import path
from rest_framework import generics, permissions, serializers

from apps.orders.models import Order


class ReturnRequest(models.Model):
    STATUS_CHOICES = [
        ("REQUESTED", "Requested"),
        ("APPROVED", "Approved"),
        ("REJECTED", "Rejected"),
        ("RECEIVED", "Received"),
        ("REFUNDED", "Refunded"),
    ]
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="return_requests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reason = models.CharField(max_length=200)
    details = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="REQUESTED")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_return_requests"
        ordering = ["-created_at"]


class Refund(models.Model):
    return_request = models.OneToOneField(ReturnRequest, on_delete=models.CASCADE, related_name="refund")
    refund_ref = models.CharField(max_length=48, unique=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    is_demo = models.BooleanField(default=True, editable=False)
    status = models.CharField(max_length=24, default="SIMULATED_REFUNDED")
    processed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_refunds"


class ReturnSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReturnRequest
        fields = ["id", "order", "reason", "details", "status", "created_at"]
        read_only_fields = ["status", "created_at"]


class ReturnListCreateView(generics.ListCreateAPIView):
    serializer_class = ReturnSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return ReturnRequest.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


urlpatterns = [path("", ReturnListCreateView.as_view(), name="returns-list-create")]
