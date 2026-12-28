"""Safe, idempotent database seeder for NEXORA (50 products, 8 categories, demo orders & ML data).

Credentials are read strictly from environment variables (NEXORA_DEMO_ADMIN_EMAIL / PASSWORD).
No production secrets are hardcoded.
"""
from datetime import timedelta
from decimal import Decimal
import os
import random

from django.core.management.base import BaseCommand
from django.utils import timezone
from django.utils.text import slugify

from apps.accounts.models import CustomerProfile, CustomUser, UserRole
from apps.catalog.models import (
    Brand, Category, Product, ProductAttribute, ProductImage, ProductVariant,
)
from apps.coupons.models import Coupon, DiscountType
from apps.orders.models import Order, OrderItem, OrderStatus
from apps.payments.models import PaymentMethod, PaymentStatus, PaymentTransaction
from apps.reviews.models import Review

CATEGORIES = [
    ("Smartphones", "smartphones", "Flagship mobile devices with studio-grade optics."),
    ("Laptops & Computing", "laptops", "Precision aluminum workstations and ultrabooks."),
    ("Audio & Sound", "audio", "Active noise-cancelling headphones and reference speakers."),
    ("Wearables", "wearables", "Connected smartwatches and health telemetry bands."),
    ("Footwear", "footwear", "Engineered performance runners and minimalist leather silhouettes."),
    ("Fashion & Bags", "fashion", "Architectural outerwear, everyday tailoring, and travel carry."),
    ("Home & Living", "home", "Sculptural desk lighting, acoustic decor, and modern furniture."),
    ("Beauty & Skincare", "beauty", "Botanical serums, barrier care, and clean daily formulations."),
]

# (sku, name, category_slug, brand, price, original_price, stock, image_folder, tags)
SEED_PRODUCTS = [
    ("NXR-PHN-001", "iPhone 16 Pro Titanium 256GB", "smartphones", "Apple", 119900, 129900, 24, "electronics", ["titanium", "5g", "pro", "camera"]),
    ("NXR-PHN-002", "Galaxy S25 Ultra 512GB", "smartphones", "Samsung", 124999, 134999, 18, "electronics", ["stylus", "amoled", "5g", "ai"]),
    ("NXR-PHN-003", "Pixel 9 Pro 256GB", "smartphones", "Google", 99999, 109999, 16, "electronics", ["camera", "android", "oled"]),
    ("NXR-PHN-004", "OnePlus 13 256GB", "smartphones", "OnePlus", 69999, 74999, 32, "electronics", ["fast-charge", "5g", "flagship"]),
    ("NXR-PHN-005", "Xiaomi 15 Ultra 512GB", "smartphones", "Xiaomi", 84999, 92999, 14, "electronics", ["leica", "optics", "5g"]),
    ("NXR-LAP-001", "MacBook Pro 14 M4 Pro", "laptops", "Apple", 199900, 214900, 11, "electronics", ["m4", "creator", "laptop", "liquid-retina"]),
    ("NXR-LAP-002", "Dell XPS 15 OLED", "laptops", "Dell", 168900, 184900, 9, "electronics", ["oled", "intel", "workstation"]),
    ("NXR-LAP-003", "ThinkPad X1 Carbon Gen 12", "laptops", "Lenovo", 154999, 172000, 12, "electronics", ["business", "ultralight", "carbon"]),
    ("NXR-LAP-004", "ROG Zephyrus G16", "laptops", "ASUS", 179990, 199990, 7, "electronics", ["gaming", "oled", "rtx"]),
    ("NXR-LAP-005", "MacBook Air 13 M3", "laptops", "Apple", 114900, 124900, 26, "electronics", ["portable", "silent", "student"]),
    ("NXR-AUD-001", "WH-1000XM5 Wireless Headphones", "audio", "Sony", 29990, 34990, 38, "electronics", ["anc", "headphones", "hi-res"]),
    ("NXR-AUD-002", "QuietComfort Ultra Headphones", "audio", "Bose", 32900, 35900, 22, "electronics", ["anc", "spatial", "travel"]),
    ("NXR-AUD-003", "AirPods Pro 2 USB-C", "audio", "Apple", 24900, 26900, 46, "electronics", ["earbuds", "anc", "spatial"]),
    ("NXR-AUD-004", "Momentum 4 Wireless", "audio", "Sennheiser", 27990, 34990, 15, "electronics", ["audiophile", "battery", "anc"]),
    ("NXR-AUD-005", "Era 300 Spatial Speaker", "audio", "Sonos", 44999, 49999, 10, "electronics", ["dolby-atmos", "wifi", "speaker"]),
    ("NXR-AUD-006", "Stanmore III Bluetooth Speaker", "audio", "Marshall", 37999, 41999, 13, "electronics", ["retro", "speaker", "bluetooth"]),
    ("NXR-WRB-001", "Apple Watch Series 10 46mm", "wearables", "Apple", 49900, 52900, 29, "electronics", ["watch", "ecg", "titanium"]),
    ("NXR-WRB-002", "Galaxy Watch Ultra 47mm", "wearables", "Samsung", 59999, 64999, 12, "electronics", ["gps", "rugged", "health"]),
    ("NXR-WRB-003", "Garmin Fenix 8 Solar", "wearables", "Garmin", 86990, 94990, 6, "sports", ["solar", "running", "multisport"]),
    ("NXR-WRB-004", "Whoop 4.0 Performance Band", "wearables", "Whoop", 21999, 24999, 20, "sports", ["recovery", "sleep", "telemetry"]),
    ("NXR-FTW-001", "Pegasus 41 Road Runner", "footwear", "Nike", 11895, 13995, 42, "footwear", ["running", "cushion", "knit"]),
    ("NXR-FTW-002", "Ultraboost Light 24", "footwear", "Adidas", 16999, 18999, 28, "footwear", ["running", "boost", "marathon"]),
    ("NXR-FTW-003", "990v6 Made in USA", "footwear", "New Balance", 19999, 22999, 15, "footwear", ["heritage", "lifestyle", "suede"]),
    ("NXR-FTW-004", "Gel-Kayano 31 Stability", "footwear", "ASICS", 15999, 17999, 21, "footwear", ["stability", "marathon", "running"]),
    ("NXR-FTW-005", "Classic Leather Minimal Sneaker", "footwear", "Veja", 12990, 14990, 19, "footwear", ["minimal", "leather", "everyday"]),
    ("NXR-FSH-001", "Merino Tailored Overshirt", "fashion", "Uniqlo", 4990, 5990, 54, "fashion", ["merino", "mens", "minimal"]),
    ("NXR-FSH-002", "Technical Shell Parka", "fashion", "Arc'teryx", 38900, 42900, 8, "fashion", ["waterproof", "outerwear", "mens"]),
    ("NXR-FSH-003", "Structured Silk Midi Dress", "fashion", "COS", 14900, 17500, 17, "fashion", ["womens", "editorial", "silk"]),
    ("NXR-FSH-004", "Double-Breasted Wool Coat", "fashion", "Mango", 12990, 15990, 14, "fashion", ["womens", "winter", "tailored"]),
    ("NXR-FSH-005", "Travel Pack 35L Cordura", "fashion", "Aer", 18900, 21500, 23, "fashion", ["backpack", "carry-on", "cordura"]),
    ("NXR-FSH-006", "Full-Grain Weekender Duffel", "fashion", "Bellroy", 22900, 25900, 11, "fashion", ["leather", "bag", "travel"]),
    ("NXR-HOM-001", "Architectural LED Desk Lamp", "home", "BenQ", 18990, 21990, 25, "home", ["lighting", "workspace", "led"]),
    ("NXR-HOM-002", "Sculptural Oak Lounge Chair", "home", "Muuto", 48900, 56000, 5, "home", ["furniture", "oak", "scandinavian"]),
    ("NXR-HOM-003", "Acoustic Felt Desk Mat Large", "home", "Orbitkey", 4990, 5990, 62, "home", ["workspace", "desk", "minimal"]),
    ("NXR-HOM-004", "Matte Ceramic Pour-Over Set", "home", "Fellow", 7490, 8990, 34, "home", ["coffee", "ceramic", "kitchen"]),
    ("NXR-HOM-005", "Smart Air Purifier Core 400S", "home", "Dyson", 42900, 46900, 10, "home", ["hepa", "smart-home", "air"]),
    ("NXR-BTY-001", "Niacinamide Barrier Serum 30ml", "beauty", "The Ordinary", 1299, 1599, 88, "beauty", ["serum", "niacinamide", "skincare"]),
    ("NXR-BTY-002", "Botanical Vitamin C Drops", "beauty", "Aesop", 6890, 7490, 27, "beauty", ["vitamin-c", "antioxidant", "glow"]),
    ("NXR-BTY-003", "Ceramide Hydra Cream 50ml", "beauty", "CeraVe", 1799, 2099, 75, "beauty", ["moisturizer", "ceramide", "barrier"]),
    ("NXR-BTY-004", "Mineral Matte SPF 50 Fluid", "beauty", "La Roche-Posay", 2499, 2899, 49, "beauty", ["sunscreen", "spf50", "daily"]),
    ("NXR-SPT-001", "Grip-Pro Natural Rubber Yoga Mat", "footwear", "Lululemon", 7990, 8990, 31, "sports", ["yoga", "fitness", "mat"]),
    ("NXR-SPT-002", "Insulated Titanium Flask 750ml", "home", "Hydro Flask", 3890, 4490, 44, "sports", ["bottle", "travel", "hydration"]),
    ("NXR-TAB-001", "iPad Air 11-inch M2 Wi-Fi", "laptops", "Apple", 59900, 64900, 18, "electronics", ["tablet", "m2", "portable", "creative"]),
    ("NXR-AUD-007", "HomePod Mini Smart Speaker", "audio", "Apple", 10900, 11900, 25, "electronics", ["smart-speaker", "home-audio", "siri"]),
    ("NXR-HOM-006", "UltraWide 34-inch QHD Monitor", "home", "LG", 32990, 36990, 13, "home", ["monitor", "ultrawide", "workspace"]),
    ("NXR-HOM-007", "Mechanical Wireless Keyboard", "home", "Logitech", 8995, 9995, 36, "home", ["keyboard", "wireless", "workspace"]),
    ("NXR-FTW-006", "Cloud 5 Everyday Running Shoes", "footwear", "On", 14999, 16999, 22, "footwear", ["running", "comfort", "everyday"]),
    ("NXR-FSH-007", "Lightweight Everyday Bomber Jacket", "fashion", "Uniqlo", 6990, 7990, 31, "fashion", ["jacket", "outerwear", "everyday"]),
    ("NXR-BTY-005", "Hydrating Hyaluronic Acid Serum", "beauty", "The Ordinary", 999, 1299, 64, "beauty", ["serum", "hydration", "skincare"]),
    ("NXR-HOM-008", "Compact Espresso Coffee Machine", "home", "DeLonghi", 24990, 27990, 8, "home", ["coffee", "espresso", "kitchen"]),
]


class Command(BaseCommand):
    help = "Idempotently seed NEXORA with 50 products, categories, coupons, reviews, and demo orders."

    def handle(self, *args, **options):
        cat_map = {}
        for idx, (name, slug, desc) in enumerate(CATEGORIES):
            cat, _ = Category.objects.get_or_create(
                slug=slug,
                defaults={"name": name, "description": desc, "display_order": idx},
            )
            cat_map[slug] = cat

        brand_map = {}
        for _, _, _, bname, *_ in SEED_PRODUCTS:
            b, _ = Brand.objects.get_or_create(
                slug=slugify(bname),
                defaults={"name": bname, "is_featured": bname in ("Apple", "Sony", "Nike", "Samsung", "Aesop")},
            )
            brand_map[bname] = b

        products = []
        for idx, (sku, name, cslug, bname, price, orig, stock, folder, tags) in enumerate(SEED_PRODUCTS):
            prod, _ = Product.objects.get_or_create(
                sku=sku,
                defaults={
                    "name": name,
                    "slug": slugify(f"{name}-{sku}"),
                    "short_description": f"Precision-crafted {bname} {name.lower()} engineered for daily performance.",
                    "description": (
                        f"Experience the {bname} {name}, curated for the NEXORA editorial catalog. "
                        f"Designed with durable materials, balanced ergonomics, and verified quality standards."
                    ),
                    "category": cat_map[cslug],
                    "brand": brand_map[bname],
                    "price": Decimal(str(price)),
                    "original_price": Decimal(str(orig)),
                    "stock": stock,
                    "sold_count": 20 + (idx * 7) % 140,
                    "is_featured": idx < 8,
                    "is_trending": idx % 3 == 0,
                    "is_bestseller": idx % 4 == 0,
                    "is_new_arrival": idx >= 30,
                    "tags": tags,
                },
            )
            products.append(prod)
            ProductImage.objects.get_or_create(
                product=prod,
                is_primary=True,
                defaults={
                    "image_path": f"/static/assets/products/{folder}/{sku.lower()}.jpg",
                    "alt_text": f"{bname} {name} studio photograph",
                    "source": "pending_licensed_download",
                    "license_info": "Use scripts/fetch_product_images.py with Pexels/Unsplash API key",
                },
            )
            ProductVariant.objects.get_or_create(
                variant_sku=f"{sku}-STD",
                defaults={"product": prod, "label": "Standard Edition", "stock": stock, "price_delta": Decimal("0.00")},
            )
            ProductAttribute.objects.get_or_create(product=prod, name="Brand", defaults={"value": bname})
            ProductAttribute.objects.get_or_create(product=prod, name="Warranty", defaults={"value": "1 Year Official"})

        # Coupons
        now = timezone.now()
        Coupon.objects.get_or_create(
            code="NEXORA10",
            defaults={
                "description": "10% off orders above ₹4,999 (max ₹5,000)",
                "discount_type": DiscountType.PERCENT,
                "value": Decimal("10.00"),
                "max_discount": Decimal("5000.00"),
                "min_order_amount": Decimal("4999.00"),
                "per_customer_limit": 2,
                "valid_from": now - timedelta(days=1),
                "valid_until": now + timedelta(days=180),
            },
        )
        Coupon.objects.get_or_create(
            code="WELCOME1000",
            defaults={
                "description": "₹1,000 flat off orders above ₹10,000",
                "discount_type": DiscountType.FIXED,
                "value": Decimal("1000.00"),
                "min_order_amount": Decimal("10000.00"),
                "per_customer_limit": 1,
                "valid_from": now - timedelta(days=1),
                "valid_until": now + timedelta(days=180),
            },
        )

        # Optional env-configured demo admin & customer accounts
        admin_email = os.environ.get("NEXORA_DEMO_ADMIN_EMAIL")
        admin_pw = os.environ.get("NEXORA_DEMO_ADMIN_PASSWORD")
        if admin_email and admin_pw and not CustomUser.objects.filter(email=admin_email).exists():
            CustomUser.objects.create_superuser(email=admin_email, password=admin_pw, first_name="Nexora", last_name="Admin")

        customers = []
        demo_email = os.environ.get("NEXORA_DEMO_CUSTOMER_EMAIL")
        demo_pw = os.environ.get("NEXORA_DEMO_CUSTOMER_PASSWORD")
        if demo_email and demo_pw:
            u, created = CustomUser.objects.get_or_create(
                email=demo_email, defaults={"first_name": "Aarav", "last_name": "Mehta", "role": UserRole.CUSTOMER}
            )
            if created:
                u.set_password(demo_pw)
                u.save()
                CustomerProfile.objects.get_or_create(user=u)
            customers.append(u)

        for i in range(1, 13):
            email = f"demo.shopper{i}@nexora.example"
            u, created = CustomUser.objects.get_or_create(
                email=email, defaults={"first_name": f"Shopper", "last_name": f"{i:02d}", "role": UserRole.CUSTOMER}
            )
            if created:
                u.set_unusable_password()
                u.save()
                CustomerProfile.objects.get_or_create(user=u)
            customers.append(u)

        # Historical demo orders for analytics & ML forecasting
        rng = random.Random(42)
        if Order.objects.count() < 40 and customers and products:
            for idx in range(90):
                cust = rng.choice(customers)
                chosen = rng.sample(products, k=rng.randint(1, 2))
                order_dt = now - timedelta(days=rng.randint(1, 88))
                subtotal = sum((p.price for p in chosen), Decimal("0.00"))
                tax = (subtotal * Decimal("0.18")).quantize(Decimal("0.01"))
                ship = Decimal("0.00") if subtotal >= Decimal("2999.00") else Decimal("149.00")
                total = subtotal + tax + ship
                order = Order.objects.create(
                    order_number=f"NXR-SEED-{idx+1001}",
                    user=cust,
                    customer_email=cust.email,
                    customer_name=cust.full_name,
                    customer_phone="+91-9000000000",
                    shipping_address={"city": rng.choice(["Bengaluru", "Mumbai", "Hyderabad", "Delhi"]), "country": "India"},
                    status=rng.choice([OrderStatus.DELIVERED, OrderStatus.DELIVERED, OrderStatus.SHIPPED, OrderStatus.CONFIRMED]),
                    subtotal=subtotal,
                    tax_amount=tax,
                    shipping_fee=ship,
                    total_amount=total,
                    is_demo_order=True,
                )
                Order.objects.filter(pk=order.pk).update(created_at=order_dt)
                for p in chosen:
                    OrderItem.objects.create(
                        order=order, product=p, product_name=p.name, sku=p.sku,
                        unit_price=p.price, quantity=1, line_total=p.price,
                    )
                PaymentTransaction.objects.create(
                    order=order,
                    transaction_ref=f"TXN-SEED-{idx+1001}",
                    gateway_ref="GW-SEED-DEMO",
                    method=rng.choice(PaymentMethod.values),
                    status=PaymentStatus.SUCCESS,
                    amount=total,
                    is_demo=True,
                )

        # Sample reviews for sentiment engine
        sample_reviews = [
            (5, "Outstanding build quality", "Solid aluminum finish, fast performance, and definitely worth every rupee."),
            (4, "Great everyday pick", "Comfortable and reliable with smooth usability out of the box."),
            (3, "Decent but pricey", "Works fine for standard tasks though slightly overpriced compared to alternatives."),
            (2, "Disappointed with battery", "Heavy feel and slow charging caused issues during travel."),
        ]
        for prod in products[:10]:
            for r_idx, (rating, title, body) in enumerate(sample_reviews[:2]):
                Review.objects.get_or_create(
                    product=prod,
                    user=customers[r_idx % len(customers)],
                    defaults={"rating": rating, "title": title, "body": body, "is_verified_purchase": True},
                )

        self.stdout.write(self.style.SUCCESS(f"Seeded {len(products)} products, {len(CATEGORIES)} categories, coupons, and demo orders."))
