from django.urls import path
from rest_framework import generics, serializers

from apps.accounts.permissions import IsAdminRole
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.CharField(source="actor.email", read_only=True, default="system")

    class Meta:
        model = AuditLog
        fields = ["id", "actor_email", "action", "target_model", "target_id", "summary", "metadata", "ip_address", "created_at"]


class AuditLogListView(generics.ListAPIView):
    queryset = AuditLog.objects.select_related("actor").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAdminRole]
    filterset_fields = ["action", "target_model"]
    search_fields = ["summary", "target_id"]


urlpatterns = [path("", AuditLogListView.as_view(), name="audit-list")]
