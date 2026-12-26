"""Root URL configuration for NEXORA."""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import TemplateView
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from . import admin_registry  # noqa: F401 - registers all commerce models
from .compat_api import (
    CatalogBootstrapView, SetupStatusView, StorefrontLoginView, StorefrontRegisterView,
    StorefrontOrderCreateView, StorefrontAdminSetupView, HealthCheckView,
    StorefrontProfileView, StorefrontWishlistView, StorefrontAccountOverviewView,
    StorefrontAccountOrdersView, StorefrontAddressesView, StorefrontAddressDetailView,
    StorefrontAccountReviewsView, StorefrontReviewCreateView,
    StorefrontEmptyNotificationsView, StorefrontSessionsView, StorefrontChangePasswordView,
    StorefrontOrderActionView, StorefrontAdminOverviewView, StorefrontLogoutView,
    StorefrontReviewDeleteView,
)

urlpatterns = [
    path("healthz/", HealthCheckView.as_view(), name="health-check"),
    path("django-admin/", admin.site.urls),
    # OpenAPI schema & docs
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    # Compatibility endpoints used by the React storefront. Django is the only commerce backend.
    path("api/catalog/bootstrap", CatalogBootstrapView.as_view(), name="storefront-catalog-bootstrap"),
    path("api/auth/setup-status", SetupStatusView.as_view(), name="storefront-setup-status"),
    path("api/auth/login", StorefrontLoginView.as_view(), name="storefront-login"),
    path("api/auth/logout", StorefrontLogoutView.as_view(), name="storefront-logout"),
    path("api/auth/register", StorefrontRegisterView.as_view(), name="storefront-register"),
    path("api/auth/setup-admin", StorefrontAdminSetupView.as_view(), name="storefront-admin-setup"),
    path("api/auth/profile", StorefrontProfileView.as_view(), name="storefront-profile"),
    path("api/auth/change-password", StorefrontChangePasswordView.as_view(), name="storefront-change-password"),
    path("api/auth/sessions", StorefrontSessionsView.as_view(), name="storefront-sessions"),
    path("api/auth/sessions/revoke-others", StorefrontSessionsView.as_view(), name="storefront-revoke-sessions"),
    path("api/account/overview", StorefrontAccountOverviewView.as_view(), name="storefront-account-overview"),
    path("api/account/orders", StorefrontAccountOrdersView.as_view(), name="storefront-account-orders"),
    path("api/account/orders/<str:order_number>/<str:action>", StorefrontOrderActionView.as_view(), name="storefront-order-action"),
    path("api/account/addresses", StorefrontAddressesView.as_view(), name="storefront-addresses"),
    path("api/account/addresses/<int:address_id>", StorefrontAddressDetailView.as_view(), name="storefront-address-detail"),
    path("api/account/wishlist", StorefrontWishlistView.as_view(), name="storefront-wishlist"),
    path("api/account/wishlist/<int:product_id>", StorefrontWishlistView.as_view(), name="storefront-wishlist-item"),
    path("api/account/reviews", StorefrontAccountReviewsView.as_view(), name="storefront-account-reviews"),
    path("api/account/notifications", StorefrontEmptyNotificationsView.as_view(), name="storefront-notifications"),
    path("api/reviews", StorefrontReviewCreateView.as_view(), name="storefront-review-create"),
    path("api/account/reviews/<int:review_id>", StorefrontReviewDeleteView.as_view(), name="storefront-review-delete"),
    path("api/orders", StorefrontOrderCreateView.as_view(), name="storefront-order-create"),
    path("api/admin/overview", StorefrontAdminOverviewView.as_view(), name="storefront-admin-overview"),
    # REST API v1
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/catalog/", include("apps.catalog.urls")),
    path("api/v1/cart/", include("apps.cart.urls")),
    path("api/v1/wishlist/", include("apps.wishlist.urls")),
    path("api/v1/coupons/", include("apps.coupons.urls")),
    path("api/v1/orders/", include("apps.orders.urls")),
    path("api/v1/payments/", include("apps.payments.urls")),
    path("api/v1/inventory/", include("apps.inventory.urls")),
    path("api/v1/reviews/", include("apps.reviews.urls")),
    path("api/v1/shipping/", include("apps.shipping.urls")),
    path("api/v1/returns/", include("apps.returns.urls")),
    path("api/v1/analytics/", include("apps.analytics.urls")),
    path("api/v1/ai/", include("apps.recommendations.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/support/", include("apps.support.urls")),
    path("api/v1/audit/", include("apps.audit.urls")),
    # Server-rendered Bootstrap 5 pages
    path("", TemplateView.as_view(template_name="storefront/home.html"), name="home"),
    path("catalog/", TemplateView.as_view(template_name="storefront/catalog.html"), name="catalog"),
    path("product/<slug:slug>/", TemplateView.as_view(template_name="storefront/product_detail.html"), name="product_detail"),
    path("checkout/", TemplateView.as_view(template_name="storefront/checkout.html"), name="checkout"),
    path("admin-dashboard/", TemplateView.as_view(template_name="admin/dashboard.html"), name="admin_dashboard"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
