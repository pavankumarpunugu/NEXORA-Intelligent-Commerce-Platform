from django.conf import settings
from django.db import models
from django.urls import path
from rest_framework import generics, permissions, serializers


class NewsletterSubscriber(models.Model):
    email = models.EmailField(unique=True)
    subscribed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_newsletter_subscribers"


class SupportTicket(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    email = models.EmailField()
    subject = models.CharField(max_length=160)
    message = models.TextField()
    status = models.CharField(max_length=24, default="OPEN")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_support_tickets"
        ordering = ["-created_at"]


class NewsletterSerializer(serializers.ModelSerializer):
    class Meta:
        model = NewsletterSubscriber
        fields = ["id", "email", "subscribed_at"]


class SupportTicketSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupportTicket
        fields = ["id", "email", "subject", "message", "status", "created_at"]
        read_only_fields = ["status", "created_at"]


class NewsletterSubscribeView(generics.CreateAPIView):
    queryset = NewsletterSubscriber.objects.all()
    serializer_class = NewsletterSerializer
    permission_classes = [permissions.AllowAny]


class SupportTicketCreateView(generics.CreateAPIView):
    queryset = SupportTicket.objects.all()
    serializer_class = SupportTicketSerializer
    permission_classes = [permissions.AllowAny]


urlpatterns = [
    path("newsletter/", NewsletterSubscribeView.as_view(), name="newsletter-subscribe"),
    path("tickets/", SupportTicketCreateView.as_view(), name="support-ticket-create"),
]
