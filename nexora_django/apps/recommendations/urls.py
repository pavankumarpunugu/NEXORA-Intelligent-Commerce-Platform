from django.urls import path
from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsStaffOrAdmin
from apps.reviews.models import Review
from .assistant import answer_shopping_query
from .rfm_segmentation import run_rfm_segmentation
from .sales_forecasting import forecast_daily_sales
from .tfidf_recommender import get_personalized_recommendations, get_similar_products


class SimilarProductsView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, product_id):
        limit = min(12, max(1, int(request.query_params.get("limit", 6))))
        return Response({"product_id": product_id, "recommendations": get_similar_products(product_id, limit)})


class PersonalizedRecommendationsView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response({"recommendations": get_personalized_recommendations(request.user)})


class RFMSegmentationView(APIView):
    permission_classes = [IsStaffOrAdmin]

    def get(self, request):
        return Response(run_rfm_segmentation())


class SalesForecastView(APIView):
    permission_classes = [IsStaffOrAdmin]

    def get(self, request):
        horizon = min(60, max(7, int(request.query_params.get("horizon", 14))))
        return Response(forecast_daily_sales(horizon))


class SentimentSummaryView(APIView):
    permission_classes = [IsStaffOrAdmin]

    def get(self, request):
        total = Review.objects.count()
        pos = Review.objects.filter(sentiment="POSITIVE").count()
        neu = Review.objects.filter(sentiment="NEUTRAL").count()
        neg = Review.objects.filter(sentiment="NEGATIVE").count()
        return Response({"total": total, "positive": pos, "neutral": neu, "negative": neg})


class AssistantQueryView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        msg = str(request.data.get("message", "")).strip()
        if not msg:
            return Response({"detail": "Message is required."}, status=400)
        return Response(answer_shopping_query(msg))


urlpatterns = [
    path("similar/<int:product_id>/", SimilarProductsView.as_view(), name="ai-similar"),
    path("personalized/", PersonalizedRecommendationsView.as_view(), name="ai-personalized"),
    path("segments/", RFMSegmentationView.as_view(), name="ai-rfm-segments"),
    path("forecast/", SalesForecastView.as_view(), name="ai-sales-forecast"),
    path("sentiment/", SentimentSummaryView.as_view(), name="ai-sentiment"),
    path("assistant/", AssistantQueryView.as_view(), name="ai-assistant"),
]
