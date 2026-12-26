"""Comprehensive pytest-django test suite covering core NEXORA workflows."""
from decimal import Decimal
import pytest
from django.utils import timezone
from datetime import timedelta

from apps.accounts.models import CustomUser, UserRole
from apps.catalog.models import Brand, Category, Product
from apps.cart.models import Cart, CartItem
from apps.cart.services import merge_guest_cart_to_user
from apps.coupons.models import Coupon, DiscountType, validate_and_calculate_coupon
from apps.inventory.models import InsufficientStockError, reserve_stock_for_order
from apps.orders.models import DeliveryMethod, OrderStatus, compute_order_totals, create_order_from_cart
from apps.payments.models import PaymentMethod, PaymentStatus, process_demo_payment
from apps.recommendations.sentiment import classify_review_sentiment


@pytest.fixture
def sample_product(db):
    cat = Category.objects.create(name="Smartphones", slug="smartphones")
    brand = Brand.objects.create(name="Apple", slug="apple")
    return Product.objects.create(
        sku="NXR-TST-001",
        name="Test Flagship Phone",
        slug="test-flagship-phone",
        description="High-end titanium smartphone for testing.",
        category=cat,
        brand=brand,
        price=Decimal("50000.00"),
        original_price=Decimal("55000.00"),
        stock=5,
    )


@pytest.fixture
def customer(db):
    return CustomUser.objects.create_user(
        email="buyer@nexora.example", password="StrongTestPassword123!", role=UserRole.CUSTOMER
    )


def test_server_side_decimal_totals():
    totals = compute_order_totals(Decimal("10000.00"), Decimal("1000.00"), DeliveryMethod.STANDARD)
    assert totals["subtotal"] == Decimal("10000.00")
    assert totals["discount_amount"] == Decimal("1000.00")
    assert totals["tax_amount"] == Decimal("1620.00")  # 18% of 9000
    assert totals["shipping_fee"] == Decimal("0.00")  # Free >= 2999
    assert totals["total_amount"] == Decimal("10620.00")


def test_express_shipping_fee_below_threshold():
    totals = compute_order_totals(Decimal("1000.00"), Decimal("0.00"), DeliveryMethod.EXPRESS)
    assert totals["shipping_fee"] == Decimal("349.00")
    assert totals["total_amount"] == Decimal("1529.00")


def test_guest_to_user_cart_merge(sample_product, customer):
    guest_cart = Cart.objects.create(session_key="guest-abc-123")
    CartItem.objects.create(cart=guest_cart, product=sample_product, quantity=2)
    merged = merge_guest_cart_to_user("guest-abc-123", customer)
    assert merged.items.count() == 1
    assert merged.items.first().quantity == 2
    assert not Cart.objects.filter(session_key="guest-abc-123").exists()


def test_coupon_validation_percent(sample_product, customer):
    now = timezone.now()
    Coupon.objects.create(
        code="SAVE10",
        discount_type=DiscountType.PERCENT,
        value=Decimal("10.00"),
        min_order_amount=Decimal("5000.00"),
        valid_from=now - timedelta(days=1),
        valid_until=now + timedelta(days=10),
    )
    cart = Cart.objects.create(user=customer)
    item = CartItem.objects.create(cart=cart, product=sample_product, quantity=1)
    coupon, discount, err = validate_and_calculate_coupon("SAVE10", Decimal("50000.00"), [item], customer)
    assert err is None
    assert coupon.code == "SAVE10"
    assert discount == Decimal("5000.00")


def test_checkout_idempotency_and_demo_payment_success(sample_product, customer):
    cart = Cart.objects.create(user=customer)
    CartItem.objects.create(cart=cart, product=sample_product, quantity=2)
    order1 = create_order_from_cart(
        cart,
        customer_info={"email": customer.email, "name": "Test Buyer", "phone": "9999999999"},
        shipping_address={"city": "Bengaluru", "country": "India"},
        idempotency_key="idem-key-001",
        user=customer,
    )
    order2 = create_order_from_cart(
        cart,
        customer_info={"email": customer.email, "name": "Test Buyer", "phone": "9999999999"},
        shipping_address={"city": "Bengaluru", "country": "India"},
        idempotency_key="idem-key-001",
        user=customer,
    )
    assert order1.order_number == order2.order_number
    sample_product.refresh_from_db()
    assert sample_product.stock == 3

    tx = process_demo_payment(order1, PaymentMethod.UPI, PaymentStatus.SUCCESS)
    assert tx.is_demo is True
    order1.refresh_from_db()
    assert order1.status == OrderStatus.CONFIRMED


def test_demo_payment_failure_releases_stock(sample_product, customer):
    cart = Cart.objects.create(user=customer)
    CartItem.objects.create(cart=cart, product=sample_product, quantity=2)
    order = create_order_from_cart(
        cart,
        customer_info={"email": customer.email, "name": "Test Buyer", "phone": "9999999999"},
        shipping_address={"city": "Mumbai", "country": "India"},
        user=customer,
    )
    process_demo_payment(order, PaymentMethod.CARD, PaymentStatus.FAILED)
    sample_product.refresh_from_db()
    order.refresh_from_db()
    assert sample_product.stock == 5
    assert order.status == OrderStatus.CANCELLED


def test_overselling_blocked(sample_product):
    class _Item:
        product_id = sample_product.id
        variant_id = None
        quantity = 99

    with pytest.raises(InsufficientStockError):
        reserve_stock_for_order("NXR-OVER-1", [_Item()])


def test_sentiment_classifier():
    pos_label, pos_score = classify_review_sentiment("Excellent, sleek and reliable product!", 5)
    neg_label, neg_score = classify_review_sentiment("Terrible, broken and disappointed.", 1)
    assert pos_label == "POSITIVE" and pos_score > 0
    assert neg_label == "NEGATIVE" and neg_score < 0


def test_storefront_catalog_bootstrap_uses_database_products(sample_product):
    from rest_framework.test import APIClient

    response = APIClient().get("/api/catalog/bootstrap")
    assert response.status_code == 200
    assert any(item["sku"] == sample_product.sku for item in response.data["products"])


@pytest.mark.django_db
def test_storefront_registration_and_authenticated_profile():
    from rest_framework.test import APIClient

    client = APIClient()
    response = client.post("/api/auth/register", {
        "fullName": "Nexora Buyer",
        "email": "storefront-buyer@nexora.example",
        "phone": "9876543210",
        "password": "StorefrontStrongPass!2026",
        "confirmPassword": "StorefrontStrongPass!2026",
        "acceptTerms": True,
    }, format="json")
    assert response.status_code == 201
    assert response.data["user"]["fullName"] == "Nexora Buyer"
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['token']}")
    profile = client.get("/api/auth/profile")
    assert profile.status_code == 200
    assert profile.data["user"]["email"] == "storefront-buyer@nexora.example"


def test_storefront_checkout_requires_login_and_creates_demo_order(sample_product, customer):
    from rest_framework.test import APIClient
    from apps.orders.models import Order

    payload = {
        "customerName": "Registered Buyer",
        "customerEmail": customer.email,
        "customerPhone": "9876543210",
        "address": "12 Test Street",
        "city": "Anantapur",
        "pincode": "515001",
        "deliveryMethod": "STANDARD",
        "paymentMethod": "UPI",
        "simulatedOutcome": "SUCCESS",
        "items": [{"productId": sample_product.pk, "variantId": None, "quantity": 2}],
    }

    anonymous = APIClient().post("/api/orders", payload, format="json")
    assert anonymous.status_code == 401
    assert Order.objects.count() == 0
    assert sample_product.stock == 5

    client = APIClient()
    client.force_authenticate(user=customer)
    response = client.post("/api/orders", payload, format="json")
    assert response.status_code == 201
    order_data = response.data["order"]
    assert order_data["paymentStatus"] == "SUCCESS"
    assert order_data["isDemo"] is True
    assert order_data["total"] > 0
    assert Order.objects.get(order_number=order_data["orderNumber"]).user == customer
    sample_product.refresh_from_db()
    assert sample_product.stock == 3


@pytest.mark.django_db
def test_one_time_admin_setup_and_admin_overview():
    from rest_framework.test import APIClient

    client = APIClient()
    payload = {
        "fullName": "NEXORA Owner",
        "email": "owner@nexora.example",
        "password": "NexoraOwnerStrong!2026",
    }
    created = client.post("/api/auth/setup-admin", payload, format="json")
    assert created.status_code == 201
    assert created.data["user"]["role"] == UserRole.SUPER_ADMIN
    blocked = client.post("/api/auth/setup-admin", payload, format="json")
    assert blocked.status_code == 403

    client.credentials(HTTP_AUTHORIZATION=f"Bearer {created.data['token']}")
    overview = client.get("/api/admin/overview?days=7")
    assert overview.status_code == 200
    assert "totalRevenue" in overview.data["kpis"]
    assert "dailySeries" in overview.data

def test_react_storefront_uses_django_same_origin_fallback():
    from django.urls import resolve
    from nexora.storefront import frontend_asset_redirect, storefront_app

    assert resolve("/").func is storefront_app
    assert resolve("/catalog/").func is storefront_app
    assert resolve("/product/test-product/").func is storefront_app
    assert resolve("/checkout/").func is storefront_app
    assert resolve("/src/assets/images/demo.jpg").func is frontend_asset_redirect
    # API endpoints must remain API views rather than falling through to the SPA.
    assert resolve("/api/catalog/bootstrap").func.view_class.__name__ == "CatalogBootstrapView"

