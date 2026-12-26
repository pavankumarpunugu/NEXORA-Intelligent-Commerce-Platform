"""Authentication, profile, and address API views."""
from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from apps.cart.services import merge_guest_cart_to_user
from .models import Address
from .permissions import IsOwnerOrAdmin
from .serializers import (
    AddressSerializer,
    PasswordChangeSerializer,
    RegisterSerializer,
    UserProfileSerializer,
)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        if request.session.session_key:
            merge_guest_cart_to_user(request.session.session_key, user)
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": UserProfileSerializer(user).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = UserProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


class PasswordChangeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["current_password"]):
            return Response(
                {"detail": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        return Response({"detail": "Password updated successfully."})


class AddressViewSet(viewsets.ModelViewSet):
    serializer_class = AddressSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwnerOrAdmin]

    def get_queryset(self):
        return Address.objects.filter(user=self.request.user)


class ForgotPasswordView(APIView):
    """Generates a hashed one-time password reset token (valid 30 minutes)."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        import hashlib
        import secrets
        from datetime import timedelta
        from django.utils import timezone
        from .models import CustomUser, PasswordResetToken

        email = str(request.data.get("email", "")).strip().lower()
        user = CustomUser.objects.filter(email=email, is_active=True).first()
        if user:
            raw = secrets.token_hex(16)
            digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
            PasswordResetToken.objects.create(
                user=user,
                token_hash=digest,
                expires_at=timezone.now() + timedelta(minutes=30),
            )
            # Send via configured EMAIL_BACKEND in production
        return Response(
            {"detail": "If an eligible account exists for that email, a reset link has been prepared."}
        )


class ResetPasswordView(APIView):
    """Validates hashed one-time reset token and updates password."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        import hashlib
        from django.contrib.auth.password_validation import validate_password
        from django.utils import timezone
        from .models import PasswordResetToken

        raw = str(request.data.get("token", "")).strip()
        new_pw = str(request.data.get("new_password", ""))
        if not raw or not new_pw:
            return Response({"detail": "Token and new_password are required."}, status=400)
        validate_password(new_pw)
        digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        record = PasswordResetToken.objects.filter(token_hash=digest, used_at__isnull=True).select_related("user").first()
        if not record or not record.is_valid:
            return Response({"detail": "Invalid or expired reset token."}, status=400)
        record.user.set_password(new_pw)
        record.user.save(update_fields=["password", "updated_at"])
        record.used_at = timezone.now()
        record.save(update_fields=["used_at"])
        return Response({"detail": "Password reset successfully."})


class AdminCustomerListView(generics.ListAPIView):
    """Admin-only customer listing (never exposes password hashes)."""

    serializer_class = UserProfileSerializer
    permission_classes = [__import__("apps.accounts.permissions", fromlist=["IsAdminRole"]).IsAdminRole]

    def get_queryset(self):
        from .models import CustomUser, UserRole
        return CustomUser.objects.filter(role=UserRole.CUSTOMER)


class AdminToggleActiveView(APIView):
    """Admin-only endpoint to activate or deactivate a customer account."""

    permission_classes = [__import__("apps.accounts.permissions", fromlist=["IsAdminRole"]).IsAdminRole]

    def patch(self, request, user_id):
        from .models import CustomUser, UserRole
        target = CustomUser.objects.filter(pk=user_id, role=UserRole.CUSTOMER).first()
        if not target:
            return Response({"detail": "Customer not found."}, status=404)
        target.is_active = bool(request.data.get("is_active", not target.is_active))
        target.save(update_fields=["is_active", "updated_at"])
        return Response({"id": target.id, "is_active": target.is_active})

