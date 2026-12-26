"""Product reviews with automated sentiment label & rating aggregation."""
from decimal import Decimal
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Avg, Count

from apps.catalog.models import Product
from apps.recommendations.sentiment import classify_review_sentiment


class SentimentLabel(models.TextChoices):
    POSITIVE = "POSITIVE", "Positive"
    NEUTRAL = "NEUTRAL", "Neutral"
    NEGATIVE = "NEGATIVE", "Negative"


class Review(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="reviews")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews")
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    title = models.CharField(max_length=140)
    body = models.TextField()
    is_verified_purchase = models.BooleanField(default=False)
    sentiment = models.CharField(max_length=12, choices=SentimentLabel.choices, default=SentimentLabel.NEUTRAL)
    sentiment_score = models.FloatField(default=0.0)
    is_approved = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "nx_reviews"
        unique_together = ("product", "user")
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        label, score = classify_review_sentiment(f"{self.title} {self.body}", self.rating)
        self.sentiment = label
        self.sentiment_score = score
        super().save(*args, **kwargs)
        agg = Review.objects.filter(product=self.product, is_approved=True).aggregate(
            avg=Avg("rating"), cnt=Count("id")
        )
        Product.objects.filter(pk=self.product_id).update(
            rating_avg=Decimal(str(round(agg["avg"] or 0, 2))),
            rating_count=agg["cnt"] or 0,
        )
