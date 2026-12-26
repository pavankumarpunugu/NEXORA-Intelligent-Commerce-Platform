"""Role-based access control permissions for NEXORA."""
from rest_framework.permissions import BasePermission, SAFE_METHODS
from .models import UserRole


class IsSuperAdminRole(BasePermission):
    """Allow access only to authenticated SUPER_ADMIN users or Django superusers."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and (user.is_superuser or user.role == UserRole.SUPER_ADMIN)
        )


class IsAdminRole(BasePermission):
    """Allow access only to authenticated ADMIN / SUPER_ADMIN users or superusers."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_superuser or user.role in (UserRole.ADMIN, UserRole.SUPER_ADMIN))
        )


class IsStaffOrAdmin(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_superuser or user.role in (UserRole.STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN))
        )


class IsAdminOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_superuser or user.role in (UserRole.ADMIN, UserRole.SUPER_ADMIN))
        )


class IsOwnerOrAdmin(BasePermission):
    def has_object_permission(self, request, view, obj):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.is_superuser or user.role in (UserRole.ADMIN, UserRole.SUPER_ADMIN):
            return True
        owner = getattr(obj, "user", None)
        return owner == user

