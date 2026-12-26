from django.urls import path
from rest_framework import generics, permissions, serializers

from .models import Review


class ReviewSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Review
        fields = [
            "id", "product", "author_name", "rating", "title", "body",
            "is_verified_purchase", "sentiment", "sentiment_score", "created_at",
        ]
        read_only_fields = ["is_verified_purchase", "sentiment", "sentiment_score", "created_at"]


class ReviewListCreateView(generics.ListCreateAPIView):
    serializer_class = ReviewSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = Review.objects.filter(is_approved=True).select_related("user")
        product_id = self.request.query_params.get("product")
        return qs.filter(product_id=product_id) if product_id else qs

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


urlpatterns = [path("", ReviewListCreateView.as_view(), name="reviews-list-create")]
