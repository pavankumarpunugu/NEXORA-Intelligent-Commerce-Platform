"""Serializers, filters, views, and URLs for NEXORA catalog."""
import django_filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import serializers, viewsets, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import F

from apps.accounts.permissions import IsAdminOrReadOnly
from apps.audit.models import log_admin_action
from .models import (
    Brand, Category, Product, ProductAttribute, ProductImage, ProductVariant, RecentlyViewedProduct,
)


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "parent", "description", "image_path", "is_active", "product_count"]


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "name", "slug", "description", "logo_path", "is_featured"]


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "image_path", "alt_text", "source", "license_info", "is_primary", "sort_order"]


class ProductVariantSerializer(serializers.ModelSerializer):
    effective_price = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = ProductVariant
        fields = ["id", "variant_sku", "label", "color", "size_or_storage", "price_delta", "effective_price", "stock", "is_active"]


class ProductAttributeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductAttribute
        fields = ["name", "value"]


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    brand_name = serializers.CharField(source="brand.name", read_only=True)
    discount_percent = serializers.ReadOnlyField()
    images = ProductImageSerializer(many=True, read_only=True)
    variants = ProductVariantSerializer(many=True, read_only=True)
    attributes = ProductAttributeSerializer(many=True, read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "sku", "name", "slug", "short_description", "description",
            "category", "category_name", "brand", "brand_name",
            "price", "original_price", "discount_percent",
            "stock", "low_stock_threshold", "status",
            "rating_avg", "rating_count", "view_count", "sold_count",
            "is_featured", "is_trending", "is_bestseller", "is_new_arrival",
            "tags", "images", "variants", "attributes", "created_at",
        ]


class ProductFilter(django_filters.FilterSet):
    min_price = django_filters.NumberFilter(field_name="price", lookup_expr="gte")
    max_price = django_filters.NumberFilter(field_name="price", lookup_expr="lte")
    min_rating = django_filters.NumberFilter(field_name="rating_avg", lookup_expr="gte")
    in_stock = django_filters.BooleanFilter(method="filter_in_stock")
    category = django_filters.CharFilter(field_name="category__slug")
    brand = django_filters.CharFilter(field_name="brand__slug")

    class Meta:
        model = Product
        fields = ["category", "brand", "is_featured", "is_trending", "is_bestseller", "is_new_arrival", "status"]

    def filter_in_stock(self, queryset, name, value):
        return queryset.filter(stock__gt=0) if value else queryset


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.filter(is_active=True)
    serializer_class = CategorySerializer
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"


class BrandViewSet(viewsets.ModelViewSet):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    permission_classes = [IsAdminOrReadOnly]
    lookup_field = "slug"


class ProductViewSet(viewsets.ModelViewSet):
    queryset = (
        Product.objects.select_related("category", "brand")
        .prefetch_related("images", "variants", "attributes")
        .all()
    )
    serializer_class = ProductSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_class = ProductFilter
    filter_backends = [django_filters.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "sku", "brand__name", "category__name", "short_description", "description"]
    ordering_fields = ["price", "rating_avg", "sold_count", "created_at"]
    lookup_field = "slug"

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        Product.objects.filter(pk=instance.pk).update(view_count=F("view_count") + 1)
        if request.user.is_authenticated:
            RecentlyViewedProduct.objects.update_or_create(user=request.user, product=instance)
        return super().retrieve(request, *args, **kwargs)

    def perform_create(self, serializer):
        product = serializer.save()
        log_admin_action(
            self.request.user, "PRODUCT_CREATED", "Product", product.id,
            f"Created product {product.sku} ({product.name})", request=self.request,
        )

    def perform_update(self, serializer):
        product = serializer.save()
        log_admin_action(
            self.request.user, "PRODUCT_UPDATED", "Product", product.id,
            f"Updated product {product.sku}", request=self.request,
        )

    @action(detail=False, methods=["get"], url_path="suggestions")
    def suggestions(self, request):
        q = request.query_params.get("q", "").strip()
        if len(q) < 2:
            return Response({"results": [], "categories": []})
        products = (
            Product.objects.filter(name__icontains=q, status="ACTIVE")
            .select_related("brand", "category")
            .prefetch_related("images")[:6]
        )
        categories = Category.objects.filter(name__icontains=q, is_active=True)[:4]
        return Response({
            "results": [
                {
                    "slug": p.slug,
                    "name": p.name,
                    "brand": p.brand.name,
                    "price": str(p.price),
                    "image": p.images.first().image_path if p.images.exists() else "",
                }
                for p in products
            ],
            "categories": [{"name": c.name, "slug": c.slug} for c in categories],
        })
