"""Review sentiment analysis classifier (Positive / Neutral / Negative)."""
import re

POSITIVE_WORDS = {
    "excellent", "amazing", "great", "love", "loved", "fast", "premium", "solid",
    "comfortable", "sharp", "crisp", "reliable", "worth", "best", "smooth", "sleek",
    "outstanding", "superb", "impressive", "quiet", "durable", "happy", "perfect",
}
NEGATIVE_WORDS = {
    "bad", "poor", "terrible", "broken", "slow", "heavy", "cheap", "disappointed",
    "return", "defect", "defective", "worst", "noisy", "uncomfortable", "heating",
    "damaged", "late", "overpriced", "issue", "problem", "useless", "flimsy",
}


def classify_review_sentiment(text: str, rating: int = 3) -> tuple[str, float]:
    tokens = re.findall(r"[a-z]+", (text or "").lower())
    pos = sum(1 for t in tokens if t in POSITIVE_WORDS)
    neg = sum(1 for t in tokens if t in NEGATIVE_WORDS)
    lex_score = (pos - neg) / max(1, pos + neg)
    rating_signal = (rating - 3) / 2.0  # -1.0 to +1.0
    score = round(0.6 * rating_signal + 0.4 * lex_score, 3)
    if score >= 0.25:
        return "POSITIVE", score
    if score <= -0.25:
        return "NEGATIVE", score
    return "NEUTRAL", score
