"""Register all NEXORA domain models in Django's authenticated admin site."""
from django.contrib import admin
from django.apps import apps

from apps.accounts.models import CustomUser


@admin.register(CustomUser)
class CustomUserAdmin(admin.ModelAdmin):
    list_display = ("email", "first_name", "last_name", "role", "is_active", "is_staff", "date_joined")
    list_filter = ("role", "is_active", "is_staff", "is_email_verified")
    search_fields = ("email", "first_name", "last_name", "phone")
    readonly_fields = ("last_login", "date_joined", "updated_at")
    ordering = ("-date_joined",)


DOMAIN_APPS = (
    "accounts", "catalog", "cart", "wishlist", "coupons", "inventory",
    "orders", "payments", "reviews", "shipping", "returns", "analytics",
    "notifications", "support", "audit",
)

for app_label in DOMAIN_APPS:
    for model in apps.get_app_config(app_label).get_models():
        if model is CustomUser or admin.site.is_registered(model):
            continue
        admin.site.register(model)

admin.site.site_header = "NEXORA Commerce Control Center"
admin.site.site_title = "NEXORA Admin"
admin.site.index_title = "Commerce Operations"
