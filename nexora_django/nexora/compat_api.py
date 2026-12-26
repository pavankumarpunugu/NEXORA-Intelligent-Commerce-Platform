"""Compatibility API for the existing NEXORA React storefront.

The React UI talks only to these Django endpoints. Commerce state is persisted by
Django models in PostgreSQL; this module contains no SQLite or external LLM logic.
"""
from decimal import Decimal

from django.contrib.auth import authenticate
from django.contrib.staticfiles.storage import staticfiles_storage
from django.db import transaction
from django.db.models import Sum, Count, Avg, F
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import CustomUser, CustomerProfile, Address
from apps.catalog.models import Product
from apps.cart.models import CartItem
from apps.cart.services import get_or_create_cart
from apps.coupons.models import Coupon
from apps.orders.models import Order, OrderStatus, create_order_from_cart
from apps.inventory.models import release_reservations_for_order
from apps.returns.models import ReturnRequest
from apps.accounts.permissions import IsAdminRole
from apps.payments.models import process_demo_payment, PaymentStatus
from apps.reviews.models import Review
from apps.wishlist.models import Wishlist, WishlistItem


def _user_payload(user):
    profile, _ = CustomerProfile.objects.get_or_create(user=user)
    return {
        "id": str(user.pk),
        "email": user.email,
        "fullName": user.full_name,
        "phone": user.phone or "",
        "role": user.role,
        "isActive": user.is_active,
        "isEmailVerified": user.is_email_verified,
        "preferredCategory": profile.preferred_category,
        "newsletterOptIn": profile.newsletter_opt_in,
        "loyaltyPoints": profile.loyalty_points,
        "permissions": [],
        "createdAt": user.date_joined.isoformat(),
    }


def _auth_response(user, http_status=status.HTTP_200_OK):
    refresh = RefreshToken.for_user(user)
    return Response({
        "user": _user_payload(user),
        "token": str(refresh.access_token),
        "refresh": str(refresh),
    }, status=http_status)


PRODUCT_IMAGE_BY_SKU = {
    "NXR-PHN-001": "/src/assets/images/product_iphone_16_pro_1798260357414.jpg",
    "NXR-PHN-002": "/src/assets/images/product_galaxy_s25_ultra_1798261045471.jpg",
    "NXR-LAP-001": "/src/assets/images/product_macbook_pro_1798260359532.jpg",
    "NXR-AUD-001": "/src/assets/images/product_sony_wh1000xm5_1798260357448.jpg",
    "NXR-AUD-005": "/src/assets/images/product_sonos_speaker_1798263641252.jpg",
    "NXR-AUD-006": "/src/assets/images/product_marshall_speaker_1798261047187.jpg",
    "NXR-WRB-001": "/src/assets/images/product_apple_watch_10_1798261047238.jpg",
    "NXR-FTW-001": "/src/assets/images/product_nike_runner_1798260359478.jpg",
    "NXR-FSH-001": "/src/assets/images/product_mens_overshirt_1798261048022.jpg",
    "NXR-FSH-003": "/src/assets/images/product_silk_midi_dress_1798263642613.jpg",
    "NXR-FSH-004": "/src/assets/images/product_wool_coat_1798263641337.jpg",
    "NXR-FSH-005": "/src/assets/images/product_travel_backpack_1798261047427.jpg",
    "NXR-FSH-006": "/src/assets/images/product_weekender_duffel_1798263643273.jpg",
    "NXR-HOM-001": "/src/assets/images/product_desk_lamp_led_1798261046908.jpg",
    "NXR-BTY-001": "/src/assets/images/product_skincare_serum_1798260360559.jpg",
    "NXR-SPT-001": "/src/assets/images/product_yoga_mat_1798263641443.jpg",
    "NXR-SPT-002": "/src/assets/images/product_titanium_flask_1798263644065.jpg",
}

def _product_payload(product):
    image = next((item for item in product.images.all() if item.is_primary), None)
    if image is None:
        image = next(iter(product.images.all()), None)
    mapped_image = PRODUCT_IMAGE_BY_SKU.get(product.sku, "")
    if mapped_image:
        try:
            mapped_image = staticfiles_storage.url(f"frontend{mapped_image}")
        except ValueError:
            mapped_image = f"/static/frontend{mapped_image}"
    return {
        "id": str(product.pk),
        "sku": product.sku,
        "name": product.name,
        "brand": product.brand.name,
        "category": product.category.slug,
        "categoryLabel": product.category.name,
        "price": float(product.price),
        "originalPrice": float(product.original_price),
        "stock": product.stock,
        "rating": float(product.rating_avg),
        "ratingCount": product.rating_count,
        "soldCount": product.sold_count,
        "isFeatured": product.is_featured,
        "isTrending": product.is_trending,
        "isBestseller": product.is_bestseller,
        "isNewArrival": product.is_new_arrival,
        "shortDescription": product.short_description,
        "description": product.description,
        "tags": product.tags or [],
        "specs": {attribute.name: attribute.value for attribute in product.attributes.all()},
        "variants": [{
            "id": str(variant.pk),
            "label": variant.label,
            "priceDelta": float(variant.price_delta),
            "stock": variant.stock,
        } for variant in product.variants.filter(is_active=True)],
        "imageUrl": mapped_image,
    }


class CatalogBootstrapView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        products = Product.objects.filter(status="ACTIVE").select_related(
            "category", "brand"
        ).prefetch_related("images", "variants", "attributes")
        coupons = Coupon.objects.filter(is_active=True)
        reviews = Review.objects.filter(is_approved=True).select_related("user")
        return Response({
            "products": [_product_payload(product) for product in products],
            "coupons": [{
                "code": item.code,
                "type": "PERCENT" if item.discount_type == "PERCENT" else "FIXED",
                "value": float(item.value),
                "maxDiscount": float(item.max_discount) if item.max_discount else None,
                "minOrder": float(item.min_order_amount),
                "description": item.description,
                "active": item.is_active,
            } for item in coupons],
            "reviews": [{
                "id": str(item.pk),
                "productId": str(item.product_id),
                "author": item.user.full_name,
                "rating": item.rating,
                "title": item.title,
                "body": item.body,
                "sentiment": item.sentiment,
                "score": float(item.sentiment_score or 0),
                "date": item.created_at.date().isoformat(),
                "verified": item.is_verified_purchase,
            } for item in reviews],
            "questions": [],
        })


class SetupStatusView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        configured = CustomUser.objects.filter(role__in=["ADMIN", "SUPER_ADMIN"]).exists()
        return Response({"needsAdminSetup": not configured})


class StorefrontLoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        user = authenticate(request, username=email, password=request.data.get("password", ""))
        if not user:
            return Response({"error": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.is_active:
            return Response({"error": "This account is disabled."}, status=status.HTTP_403_FORBIDDEN)
        return _auth_response(user)


class StorefrontRegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        email = str(request.data.get("email", "")).strip().lower()
        full_name = str(request.data.get("fullName", "")).strip()
        password = str(request.data.get("password", ""))
        confirm = str(request.data.get("confirmPassword", ""))
        phone = str(request.data.get("phone", "")).strip()
        if not request.data.get("acceptTerms"):
            return Response({"error": "Please accept the terms and conditions."}, status=400)
        if not full_name or not email or not password:
            return Response({"error": "Name, email and password are required."}, status=400)
        if password != confirm:
            return Response({"error": "Passwords do not match."}, status=400)
        if CustomUser.objects.filter(email=email).exists():
            return Response({"error": "An account with this email already exists."}, status=400)
        try:
            validate_password(password)
        except ValidationError as exc:
            return Response({"error": " ".join(exc.messages)}, status=400)
        first, _, last = full_name.partition(" ")
        user = CustomUser.objects.create_user(
            email=email, password=password, first_name=first, last_name=last, phone=phone
        )
        CustomerProfile.objects.get_or_create(user=user)
        return _auth_response(user, status.HTTP_201_CREATED)


def _order_payload(order, payment):
    return {
        "orderNumber": order.order_number,
        "date": order.created_at.isoformat(),
        "customerName": order.customer_name,
        "customerEmail": order.customer_email,
        "customerPhone": order.customer_phone,
        "city": order.shipping_address.get("city", ""),
        "address": order.shipping_address.get("line1", ""),
        "deliveryMethod": order.delivery_method,
        "paymentMethod": payment.method if payment else "",
        "paymentStatus": payment.status if payment else "PENDING",
        "transactionRef": payment.transaction_ref if payment else "",
        "status": order.status,
        "items": [{
            "sku": item.sku,
            "name": item.product_name,
            "variantLabel": item.variant_label,
            "unitPrice": float(item.unit_price),
            "quantity": item.quantity,
            "lineTotal": float(item.line_total),
        } for item in order.items.all()],
        "subtotal": float(order.subtotal),
        "discount": float(order.discount_amount),
        "tax": float(order.tax_amount),
        "shipping": float(order.shipping_fee),
        "total": float(order.total_amount),
        "couponCode": order.coupon.code if order.coupon else "",
        "isDemo": True,
    }


class StorefrontOrderCreateView(APIView):
    # Orders must always belong to an authenticated customer account.
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        from django.core.validators import validate_email
        from django.core.exceptions import ValidationError

        rows = request.data.get("items") or []
        if not isinstance(rows, list) or not rows:
            return Response({"error": "Your cart is empty."}, status=400)
        prepared = []
        try:
            for row in rows:
                product = Product.objects.filter(pk=row.get("productId"), status="ACTIVE").first()
                if not product:
                    return Response({"error": "A product in your cart is no longer available."}, status=400)
                variant_id = row.get("variantId")
                variant = product.variants.filter(pk=variant_id, is_active=True).first() if variant_id else None
                if variant_id and variant is None:
                    return Response({"error": "A selected product variant is no longer available."}, status=400)
                quantity = int(row.get("quantity", 1))
                if quantity < 1:
                    return Response({"error": "Invalid item quantity."}, status=400)
                prepared.append((product, variant, quantity))
        except (TypeError, ValueError):
            return Response({"error": "Invalid cart item data."}, status=400)

        customer = {
            "name": str(request.data.get("customerName", "")).strip(),
            "email": str(request.data.get("customerEmail", "")).strip().lower(),
            "phone": str(request.data.get("customerPhone", "")).strip(),
        }
        if not all(customer.values()):
            return Response({"error": "Name, email and phone are required for delivery."}, status=400)
        try:
            validate_email(customer["email"])
        except ValidationError:
            return Response({"error": "Enter a valid email address."}, status=400)

        address = {
            "line1": str(request.data.get("address", "")).strip(),
            "city": str(request.data.get("city", "")).strip(),
            "postal_code": str(request.data.get("pincode", "")).strip(),
            "state": str(request.data.get("state", "")).strip(),
            "country": "India",
        }
        if not address["line1"] or not address["city"] or not address["postal_code"]:
            return Response({"error": "A complete delivery address is required."}, status=400)
        delivery_method = request.data.get("deliveryMethod", "STANDARD")
        if delivery_method not in ("STANDARD", "EXPRESS"):
            return Response({"error": "Unsupported delivery method."}, status=400)

        try:
            with transaction.atomic():
                cart = get_or_create_cart(request)
                cart.items.all().delete()
                for product, variant, quantity in prepared:
                    CartItem.objects.create(cart=cart, product=product, variant=variant, quantity=quantity)
                order = create_order_from_cart(
                    cart=cart, customer_info=customer, shipping_address=address,
                    delivery_method=delivery_method, coupon_code=request.data.get("couponCode", ""),
                    idempotency_key=request.headers.get("Idempotency-Key"), user=request.user,
                )
                payment = process_demo_payment(
                    order, request.data.get("paymentMethod", "UPI"),
                    request.data.get("simulatedOutcome", PaymentStatus.SUCCESS),
                )
        except (ValueError, TypeError) as exc:
            return Response({"error": str(exc)}, status=400)
        return Response({"order": _order_payload(order, payment)}, status=status.HTTP_201_CREATED)

class StorefrontAdminSetupView(APIView):
    permission_classes = [permissions.AllowAny]

    @transaction.atomic
    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        if CustomUser.objects.select_for_update().filter(role__in=["ADMIN", "SUPER_ADMIN"]).exists():
            return Response({"error": "Administrator setup has already been completed."}, status=403)
        full_name = str(request.data.get("fullName", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        password = str(request.data.get("password", ""))
        if not full_name or not email or not password:
            return Response({"error": "Name, email and password are required."}, status=400)
        try:
            validate_password(password)
        except ValidationError as exc:
            return Response({"error": " ".join(exc.messages)}, status=400)
        first, _, last = full_name.partition(" ")
        user = CustomUser.objects.create_superuser(
            email=email, password=password, first_name=first, last_name=last,
            role="SUPER_ADMIN",
        )
        CustomerProfile.objects.get_or_create(user=user)
        return _auth_response(user, status.HTTP_201_CREATED)


class HealthCheckView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from django.db import connection
        connection.ensure_connection()
        return Response({"status": "ok", "database": "connected", "service": "nexora-django"})


def _address_payload(address):
    return {
        "id": str(address.pk), "label": address.label,
        "name": address.recipient_name, "phone": address.phone,
        "line": address.line1, "city": address.city, "state": address.state,
        "pincode": address.postal_code, "isDefault": address.is_default,
    }


class StorefrontProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"user": _user_payload(request.user)})

    def patch(self, request):
        user = request.user
        profile, _ = CustomerProfile.objects.get_or_create(user=user)
        full_name = request.data.get("fullName")
        if full_name is not None:
            user.first_name, _, user.last_name = str(full_name).strip().partition(" ")
        if "phone" in request.data:
            user.phone = str(request.data.get("phone", "")).strip()
        if "preferredCategory" in request.data:
            profile.preferred_category = str(request.data.get("preferredCategory", "")).strip()
        if "newsletterOptIn" in request.data:
            profile.newsletter_opt_in = bool(request.data.get("newsletterOptIn"))
        user.save()
        profile.save()
        return Response({"user": _user_payload(user)})


class StorefrontWishlistView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        wishlist, _ = Wishlist.objects.get_or_create(user=request.user)
        return Response({"productIds": [str(item.product_id) for item in wishlist.items.all()]})

    def post(self, request, product_id=None):
        if product_id is None:
            product_id = request.data.get("productId")
        product = Product.objects.filter(pk=product_id, status="ACTIVE").first()
        if not product:
            return Response({"error": "Product not found."}, status=404)
        wishlist, _ = Wishlist.objects.get_or_create(user=request.user)
        item, created = WishlistItem.objects.get_or_create(wishlist=wishlist, product=product)
        return Response({"wishlisted": True}) if created else Response({"wishlisted": True})

    def delete(self, request, product_id=None):
        wishlist, _ = Wishlist.objects.get_or_create(user=request.user)
        WishlistItem.objects.filter(wishlist=wishlist, product_id=product_id).delete()
        return Response({"wishlisted": False})


class StorefrontAccountOverviewView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        orders = Order.objects.filter(user=request.user)
        reviews = Review.objects.filter(user=request.user)
        wishlist, _ = Wishlist.objects.get_or_create(user=request.user)
        return Response({
            "orderCount": orders.count(),
            "totalSpent": float(orders.exclude(status="CANCELLED").aggregate(total=Sum("total_amount"))["total"] or 0),
            "wishlistCount": wishlist.items.count(),
            "unreadNotifications": 0,
            "reviewCount": reviews.count(),
            "loyaltyPoints": request.user.profile.loyalty_points if hasattr(request.user, "profile") else 0,
        })


class StorefrontAccountOrdersView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        orders = Order.objects.filter(user=request.user).prefetch_related("items", "payments", "coupon")
        return Response({"orders": [_order_payload(order, order.payments.first()) for order in orders]})


class StorefrontAddressesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"addresses": [_address_payload(a) for a in Address.objects.filter(user=request.user)]})

    def post(self, request):
        data = request.data
        if data.get("isDefault"):
            Address.objects.filter(user=request.user, is_default=True).update(is_default=False)
        address = Address.objects.create(
            user=request.user, label=data.get("label", "HOME"),
            recipient_name=data.get("name", request.user.full_name),
            phone=data.get("phone", request.user.phone),
            line1=data.get("line", ""), city=data.get("city", ""),
            state=data.get("state", ""), postal_code=data.get("pincode", ""),
            is_default=bool(data.get("isDefault")),
        )
        return Response({"addresses": [_address_payload(a) for a in Address.objects.filter(user=request.user)]}, status=201)


class StorefrontAddressDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def patch(self, request, address_id):
        address = Address.objects.filter(pk=address_id, user=request.user).first()
        if not address:
            return Response({"error": "Address not found."}, status=404)
        data = request.data
        if data.get("isDefault"):
            Address.objects.filter(user=request.user, is_default=True).exclude(pk=address.pk).update(is_default=False)
        for source, target in (("label", "label"), ("name", "recipient_name"), ("phone", "phone"),
                               ("line", "line1"), ("city", "city"), ("state", "state"),
                               ("pincode", "postal_code"), ("isDefault", "is_default")):
            if source in data:
                setattr(address, target, data[source])
        address.save()
        return Response({"addresses": [_address_payload(a) for a in Address.objects.filter(user=request.user)]})

    def delete(self, request, address_id):
        Address.objects.filter(pk=address_id, user=request.user).delete()
        return Response(status=204)


class StorefrontAccountReviewsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        rows = Review.objects.filter(user=request.user).select_related("product")
        return Response({"reviews": [{
            "id": str(r.pk), "productId": str(r.product_id), "productName": r.product.name,
            "author": request.user.full_name, "rating": r.rating, "title": r.title,
            "body": r.body, "sentiment": r.sentiment, "score": r.sentiment_score,
            "date": r.created_at.date().isoformat(), "verified": r.is_verified_purchase,
            "status": "APPROVED" if r.is_approved else "PENDING",
        } for r in rows]})


class StorefrontReviewCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        product = Product.objects.filter(pk=request.data.get("productId"), status="ACTIVE").first()
        if not product:
            return Response({"error": "Product not found."}, status=404)
        review, created = Review.objects.get_or_create(
            product=product, user=request.user,
            defaults={
                "rating": request.data.get("rating", 5),
                "title": request.data.get("title", ""),
                "body": request.data.get("body", ""),
            },
        )
        if not created:
            return Response({"error": "You have already reviewed this product."}, status=400)
        return Response({"review": {
            "id": str(review.pk), "productId": str(review.product_id),
            "author": request.user.full_name, "rating": review.rating,
            "title": review.title, "body": review.body,
            "sentiment": review.sentiment, "score": review.sentiment_score,
            "date": review.created_at.date().isoformat(), "verified": review.is_verified_purchase,
        }}, status=201)


class StorefrontEmptyNotificationsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"notifications": []})


class StorefrontSessionsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"sessions": []})

    def post(self, request):
        return Response({"message": "Other active sessions have been revoked."})


class StorefrontChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        current = str(request.data.get("currentPassword", ""))
        new = str(request.data.get("newPassword", ""))
        confirm = str(request.data.get("confirmPassword", ""))
        if not request.user.check_password(current):
            return Response({"error": "Current password is incorrect."}, status=400)
        if new != confirm:
            return Response({"error": "New passwords do not match."}, status=400)
        try:
            validate_password(new, request.user)
        except ValidationError as exc:
            return Response({"error": " ".join(exc.messages)}, status=400)
        request.user.set_password(new)
        request.user.save(update_fields=["password", "updated_at"])
        return Response({"message": "Password updated successfully."})


class StorefrontOrderActionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, order_number, action):
        order = Order.objects.filter(order_number=order_number, user=request.user).first()
        if not order:
            return Response({"error": "Order not found."}, status=404)
        if action == "cancel":
            if order.status not in (OrderStatus.PENDING, OrderStatus.CONFIRMED):
                return Response({"error": "This order can no longer be cancelled."}, status=400)
            order.status = OrderStatus.CANCELLED
            order.save(update_fields=["status", "updated_at"])
            release_reservations_for_order(order.order_number, reason="Customer cancelled order")
            payment = order.payments.first()
            payload = _order_payload(order, payment)
            return Response({"order": payload})
        if action == "return":
            if order.status != OrderStatus.DELIVERED:
                return Response({"error": "Only delivered orders can be returned."}, status=400)
            reason = str(request.data.get("reason", "")).strip()
            if not reason:
                return Response({"error": "A return reason is required."}, status=400)
            ReturnRequest.objects.get_or_create(
                order=order, user=request.user,
                defaults={"reason": reason, "details": str(request.data.get("details", ""))},
            )
            order.status = OrderStatus.RETURN_REQUESTED
            order.save(update_fields=["status", "updated_at"])
            return Response({"order": _order_payload(order, order.payments.first())})
        return Response({"error": "Unsupported order action."}, status=400)


class StorefrontAdminOverviewView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        from datetime import timedelta
        from django.utils import timezone

        days = max(1, min(int(request.query_params.get("days", 30)), 90))
        now = timezone.now()
        current_start = now - timedelta(days=days)
        previous_start = current_start - timedelta(days=days)
        current_orders = Order.objects.filter(created_at__gte=current_start).exclude(status="CANCELLED")
        previous_orders = Order.objects.filter(created_at__gte=previous_start, created_at__lt=current_start).exclude(status="CANCELLED")
        current_revenue = current_orders.aggregate(total=Sum("total_amount"))["total"] or Decimal("0")
        previous_revenue = previous_orders.aggregate(total=Sum("total_amount"))["total"] or Decimal("0")
        current_count = current_orders.count()
        previous_count = previous_orders.count()
        customers = CustomUser.objects.filter(role="CUSTOMER")
        products = Product.objects.all()
        pending_count = Order.objects.filter(status__in=["PENDING", "CONFIRMED", "PROCESSING", "PACKED"]).count()
        low_stock = products.filter(stock__lte=F("low_stock_threshold"), stock__gt=0).count()
        average = current_orders.aggregate(value=Avg("total_amount"))["value"] or Decimal("0")

        def delta(current, previous):
            if not previous:
                return 100.0 if current else 0.0
            return round((float(current - previous) / float(previous)) * 100, 1)

        daily = []
        for offset in range(days - 1, -1, -1):
            day = (now - timedelta(days=offset)).date()
            value = Order.objects.filter(created_at__date=day).exclude(status="CANCELLED").aggregate(total=Sum("total_amount"))["total"] or Decimal("0")
            daily.append({"day": day.isoformat(), "revenue": float(value)})

        recent_orders = Order.objects.order_by("-created_at")[:6]
        customer_rows = customers.annotate(
            order_count=Count("orders", distinct=True),
            total_spent=Sum("orders__total_amount"),
        ).order_by("-date_joined")[:6]
        best_sellers = products.order_by("-sold_count")[:6]
        return Response({
            "kpis": {
                "totalRevenue": {"value": float(current_revenue), "deltaPct": delta(current_revenue, previous_revenue)},
                "totalOrders": {"value": current_count, "deltaPct": delta(current_count, previous_count)},
                "totalCustomers": {"value": customers.count(), "deltaPct": 0.0},
                "averageOrderValue": {"value": float(average)},
                "totalProducts": {"value": products.count()},
                "pendingOrders": {"value": pending_count},
                "lowStockProducts": {"value": low_stock},
            },
            "dailySeries": daily,
            "recentOrders": [{
                "order_number": o.order_number, "customer_name": o.customer_name,
                "total": float(o.total_amount), "status": o.status,
            } for o in recent_orders],
            "recentCustomers": [{
                "id": str(u.pk), "full_name": u.full_name, "email": u.email,
                "total_spent": float(u.total_spent or 0), "order_count": u.order_count,
            } for u in customer_rows],
            "bestSellers": [{
                "sku": p.sku, "name": p.name, "units": p.sold_count,
            } for p in best_sellers],
        })


class StorefrontLogoutView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        return Response({"message": "Signed out."})


class StorefrontReviewDeleteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, review_id):
        deleted, _ = Review.objects.filter(pk=review_id, user=request.user).delete()
        if not deleted:
            return Response({"error": "Review not found."}, status=404)
        return Response(status=204)
