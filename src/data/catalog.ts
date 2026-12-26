import type { CategorySlug, Coupon, OrderRecord, Product, Review } from '../types';

export const HERO_IMAGE_URL = '/src/assets/images/hero_nexora_flagship_1798260359236.jpg';

const IMG_PHONE = '/src/assets/images/product_iphone_16_pro_1798260357414.jpg';
const IMG_GALAXY = '/src/assets/images/product_galaxy_s25_ultra_1798261045471.jpg';
const IMG_HEADPHONES = '/src/assets/images/product_sony_wh1000xm5_1798260357448.jpg';
const IMG_SPEAKER = '/src/assets/images/product_marshall_speaker_1798261047187.jpg';
const IMG_LAPTOP = '/src/assets/images/product_macbook_pro_1798260359532.jpg';
const IMG_WATCH = '/src/assets/images/product_apple_watch_10_1798261047238.jpg';
const IMG_SHOE = '/src/assets/images/product_nike_runner_1798260359478.jpg';
const IMG_OVERSHIRT = '/src/assets/images/product_mens_overshirt_1798261048022.jpg';
const IMG_BACKPACK = '/src/assets/images/product_travel_backpack_1798261047427.jpg';
const IMG_LAMP = '/src/assets/images/product_desk_lamp_led_1798261046908.jpg';
const IMG_SERUM = '/src/assets/images/product_skincare_serum_1798260360559.jpg';
const IMG_DUFFEL = '/src/assets/images/product_weekender_duffel_1798263643273.jpg';
const IMG_WOOL_COAT = '/src/assets/images/product_wool_coat_1798263641337.jpg';
const IMG_SILK_DRESS = '/src/assets/images/product_silk_midi_dress_1798263642613.jpg';
const IMG_SONOS = '/src/assets/images/product_sonos_speaker_1798263641252.jpg';
const IMG_FLASK = '/src/assets/images/product_titanium_flask_1798263644065.jpg';
const IMG_YOGA_MAT = '/src/assets/images/product_yoga_mat_1798263641443.jpg';

export const CATEGORY_THUMBS: Record<CategorySlug, string> = {
  smartphones: IMG_PHONE,
  laptops: IMG_LAPTOP,
  audio: IMG_HEADPHONES,
  wearables: IMG_WATCH,
  footwear: IMG_SHOE,
  fashion: IMG_OVERSHIRT,
  home: IMG_LAMP,
  beauty: IMG_SERUM,
};

export const CATEGORIES: { slug: CategorySlug; label: string; description: string }[] = [
  { slug: 'smartphones', label: 'Mobiles', description: 'Flagship titanium devices and optics' },
  { slug: 'laptops', label: 'Laptops', description: 'Aluminum workstations and ultrabooks' },
  { slug: 'audio', label: 'Audio', description: 'Noise-cancelling sound and speakers' },
  { slug: 'wearables', label: 'Watches', description: 'Connected watches and health sensors' },
  { slug: 'footwear', label: 'Footwear', description: 'Performance runners and clean sneakers' },
  { slug: 'fashion', label: 'Fashion', description: 'Outerwear, tailoring, and travel bags' },
  { slug: 'home', label: 'Home & Decor', description: 'Lighting, seating, and desk craft' },
  { slug: 'beauty', label: 'Beauty', description: 'Botanical serums and barrier care' },
];

type RawTuple = [
  string, string, CategorySlug, string, number, number, number, string[], string?
];

const CATEGORY_LABELS: Record<CategorySlug, string> = {
  smartphones: 'Mobiles',
  laptops: 'Laptops',
  audio: 'Audio',
  wearables: 'Watches',
  footwear: 'Footwear',
  fashion: 'Fashion',
  home: 'Home & Decor',
  beauty: 'Beauty',
};

const RAW_PRODUCTS: RawTuple[] = [
  ['NXR-PHN-001', 'iPhone 16 Pro Titanium 256GB', 'smartphones', 'Apple', 119900, 129900, 24, ['titanium', '5g', 'pro', 'camera', 'flagship'], IMG_PHONE],
  ['NXR-PHN-002', 'Galaxy S25 Ultra 512GB', 'smartphones', 'Samsung', 124999, 134999, 18, ['stylus', 'amoled', '5g', 'camera'], IMG_GALAXY],
  ['NXR-LAP-001', 'MacBook Pro 14 M4 Pro', 'laptops', 'Apple', 199900, 214900, 11, ['m4', 'creator', 'laptop', 'retina', 'workstation'], IMG_LAPTOP],
  ['NXR-AUD-001', 'WH-1000XM5 Wireless Headphones', 'audio', 'Sony', 29990, 34990, 38, ['anc', 'headphones', 'wireless', 'hi-res'], IMG_HEADPHONES],
  ['NXR-WRB-001', 'Apple Watch Series 10 46mm', 'wearables', 'Apple', 49900, 52900, 29, ['watch', 'ecg', 'titanium', 'health'], IMG_WATCH],
  ['NXR-AUD-006', 'Stanmore III Bluetooth Speaker', 'audio', 'Marshall', 37999, 41999, 13, ['retro', 'speaker', 'bluetooth'], IMG_SPEAKER],
  ['NXR-FTW-001', 'Pegasus 41 Road Runner', 'footwear', 'Nike', 11895, 13995, 42, ['running', 'cushion', 'knit', 'sneaker'], IMG_SHOE],
  ['NXR-FSH-001', 'Merino Tailored Overshirt', 'fashion', 'Uniqlo', 4990, 5990, 54, ['merino', 'mens', 'minimal', 'shirt'], IMG_OVERSHIRT],
  ['NXR-FSH-005', 'Travel Pack 35L Cordura', 'fashion', 'Aer', 18900, 21500, 23, ['backpack', 'carry-on', 'cordura', 'travel'], IMG_BACKPACK],
  ['NXR-HOM-001', 'Architectural LED Desk Lamp', 'home', 'BenQ', 18990, 21990, 25, ['lighting', 'workspace', 'led', 'desk'], IMG_LAMP],
  ['NXR-BTY-002', 'Botanical Vitamin C Drops 30ml', 'beauty', 'Aesop', 6890, 7490, 27, ['vitamin-c', 'serum', 'skincare', 'antioxidant'], IMG_SERUM],
  ['NXR-PHN-003', 'Pixel 9 Pro 256GB', 'smartphones', 'Google', 99999, 109999, 16, ['camera', 'android', 'oled', '5g']],
  ['NXR-PHN-004', 'OnePlus 13 256GB', 'smartphones', 'OnePlus', 69999, 74999, 32, ['fast-charge', '5g', 'flagship']],
  ['NXR-PHN-005', 'Xiaomi 15 Ultra 512GB', 'smartphones', 'Xiaomi', 84999, 92999, 14, ['leica', 'optics', '5g', 'camera']],
  ['NXR-LAP-002', 'Dell XPS 15 OLED', 'laptops', 'Dell', 168900, 184900, 9, ['oled', 'intel', 'workstation', 'laptop']],
  ['NXR-LAP-003', 'ThinkPad X1 Carbon Gen 12', 'laptops', 'Lenovo', 154999, 172000, 12, ['business', 'ultralight', 'carbon', 'laptop']],
  ['NXR-LAP-004', 'ROG Zephyrus G16', 'laptops', 'ASUS', 179990, 199990, 7, ['gaming', 'oled', 'rtx', 'laptop']],
  ['NXR-LAP-005', 'MacBook Air 13 M3', 'laptops', 'Apple', 114900, 124900, 26, ['portable', 'silent', 'laptop', 'm3']],
  ['NXR-AUD-002', 'QuietComfort Ultra Headphones', 'audio', 'Bose', 32900, 35900, 22, ['anc', 'spatial', 'travel', 'headphones']],
  ['NXR-AUD-003', 'AirPods Pro 2 USB-C', 'audio', 'Apple', 24900, 26900, 46, ['earbuds', 'anc', 'spatial', 'wireless']],
  ['NXR-AUD-004', 'Momentum 4 Wireless', 'audio', 'Sennheiser', 27990, 34990, 15, ['audiophile', 'battery', 'anc', 'headphones']],
  ['NXR-AUD-005', 'Era 300 Spatial Speaker', 'audio', 'Sonos', 44999, 49999, 10, ['dolby', 'wifi', 'speaker', 'spatial'], IMG_SONOS],
  ['NXR-WRB-002', 'Galaxy Watch Ultra 47mm', 'wearables', 'Samsung', 59999, 64999, 12, ['gps', 'rugged', 'health', 'watch']],
  ['NXR-WRB-003', 'Garmin Fenix 8 Solar', 'wearables', 'Garmin', 86990, 94990, 6, ['solar', 'running', 'multisport', 'watch']],
  ['NXR-WRB-004', 'Whoop 4.0 Performance Band', 'wearables', 'Whoop', 21999, 24999, 20, ['recovery', 'sleep', 'health', 'band']],
  ['NXR-FTW-002', 'Ultraboost Light 24', 'footwear', 'Adidas', 16999, 18999, 28, ['running', 'boost', 'marathon', 'sneaker']],
  ['NXR-FTW-003', '990v6 Made in USA', 'footwear', 'New Balance', 19999, 22999, 15, ['heritage', 'lifestyle', 'suede', 'sneaker']],
  ['NXR-FTW-004', 'Gel-Kayano 31 Stability', 'footwear', 'ASICS', 15999, 17999, 21, ['stability', 'marathon', 'running', 'sneaker']],
  ['NXR-FTW-005', 'Classic Leather Minimal Sneaker', 'footwear', 'Veja', 12990, 14990, 19, ['minimal', 'leather', 'everyday', 'sneaker']],
  ['NXR-FSH-002', 'Technical Shell Parka', 'fashion', "Arc'teryx", 38900, 42900, 5, ['waterproof', 'outerwear', 'mens']],
  ['NXR-FSH-003', 'Structured Silk Midi Dress', 'fashion', 'COS', 14900, 17500, 17, ['womens', 'editorial', 'silk'], IMG_SILK_DRESS],
  ['NXR-FSH-004', 'Double-Breasted Wool Coat', 'fashion', 'Mango', 12990, 15990, 14, ['womens', 'winter', 'tailored', 'coat'], IMG_WOOL_COAT],
  ['NXR-FSH-006', 'Full-Grain Weekender Duffel', 'fashion', 'Bellroy', 22900, 25900, 11, ['leather', 'bag', 'travel'], IMG_DUFFEL],
  ['NXR-HOM-002', 'Sculptural Oak Lounge Chair', 'home', 'Muuto', 48900, 56000, 4, ['furniture', 'oak', 'scandinavian', 'chair']],
  ['NXR-HOM-003', 'Acoustic Felt Desk Mat Large', 'home', 'Orbitkey', 4990, 5990, 62, ['workspace', 'desk', 'minimal']],
  ['NXR-HOM-004', 'Matte Ceramic Pour-Over Set', 'home', 'Fellow', 7490, 8990, 34, ['coffee', 'ceramic', 'kitchen']],
  ['NXR-HOM-005', 'Smart Air Purifier Core 400S', 'home', 'Dyson', 42900, 46900, 10, ['hepa', 'smart-home', 'air']],
  ['NXR-BTY-001', 'Niacinamide Barrier Serum 30ml', 'beauty', 'The Ordinary', 1299, 1599, 88, ['serum', 'niacinamide', 'skincare']],
  ['NXR-BTY-003', 'Ceramide Hydra Cream 50ml', 'beauty', 'CeraVe', 1799, 2099, 75, ['moisturizer', 'ceramide', 'barrier', 'skincare']],
  ['NXR-BTY-004', 'Mineral Matte SPF 50 Fluid', 'beauty', 'La Roche-Posay', 2499, 2899, 49, ['sunscreen', 'spf50', 'daily', 'skincare']],
  ['NXR-SPT-001', 'Grip-Pro Natural Rubber Mat', 'footwear', 'Lululemon', 7990, 8990, 31, ['yoga', 'fitness', 'mat', 'wellness'], IMG_YOGA_MAT],
  ['NXR-SPT-002', 'Insulated Titanium Flask 750ml', 'home', 'Hydro Flask', 3890, 4490, 44, ['bottle', 'travel', 'hydration'], IMG_FLASK],
  ['NXR-TAB-001', 'iPad Air 11-inch M2 Wi-Fi', 'laptops', 'Apple', 59900, 64900, 18, ['tablet', 'm2', 'portable', 'creative']],
  ['NXR-AUD-007', 'HomePod Mini Smart Speaker', 'audio', 'Apple', 10900, 11900, 25, ['smart-speaker', 'home-audio', 'siri']],
  ['NXR-HOM-006', 'UltraWide 34-inch QHD Monitor', 'home', 'LG', 32990, 36990, 13, ['monitor', 'ultrawide', 'workspace']],
  ['NXR-HOM-007', 'Mechanical Wireless Keyboard', 'home', 'Logitech', 8995, 9995, 36, ['keyboard', 'wireless', 'workspace']],
  ['NXR-FTW-006', 'Cloud 5 Everyday Running Shoes', 'footwear', 'On', 14999, 16999, 22, ['running', 'comfort', 'everyday']],
  ['NXR-FSH-007', 'Lightweight Everyday Bomber Jacket', 'fashion', 'Uniqlo', 6990, 7990, 31, ['jacket', 'outerwear', 'everyday']],
  ['NXR-BTY-005', 'Hydrating Hyaluronic Acid Serum', 'beauty', 'The Ordinary', 999, 1299, 64, ['serum', 'hydration', 'skincare']],
  ['NXR-HOM-008', 'Compact Espresso Coffee Machine', 'home', 'DeLonghi', 24990, 27990, 8, ['coffee', 'espresso', 'kitchen']],
];

export const INITIAL_PRODUCTS: Product[] = RAW_PRODUCTS.map(
  ([sku, name, category, brand, price, originalPrice, stock, tags, imageUrl], idx) => ({
    id: `p-${idx + 1}`,
    sku,
    name,
    brand,
    category,
    categoryLabel: CATEGORY_LABELS[category],
    price,
    originalPrice,
    stock,
    rating: Number((4.2 + ((idx * 17) % 8) * 0.1).toFixed(1)),
    ratingCount: 38 + ((idx * 23) % 210),
    soldCount: 45 + ((idx * 31) % 340),
    isFeatured: idx < 6,
    isTrending: idx % 3 === 0,
    isBestseller: idx % 4 === 0,
    isNewArrival: idx >= 30,
    shortDescription: `Precision-crafted ${brand} ${name.toLowerCase()} engineered for balanced daily performance.`,
    description: `Curated for the NEXORA catalog, the ${brand} ${name} pairs restrained industrial design with verified build tolerances and long-term serviceability. Ships with official manufacturer warranty and 14-day hassle-free returns.`,
    tags,
    specs: {
      Brand: brand,
      SKU: sku,
      Category: CATEGORY_LABELS[category],
      Warranty: '1 Year Official India Warranty',
      Returns: '14-Day Return Window',
    },
    variants:
      category === 'smartphones' || category === 'laptops'
        ? [
            { id: `${sku}-v1`, label: 'Base Storage / Graphite', priceDelta: 0, stock: Math.max(2, Math.floor(stock * 0.6)) },
            { id: `${sku}-v2`, label: 'Upgraded / Titanium', priceDelta: 12000, stock: Math.max(1, Math.ceil(stock * 0.4)) },
          ]
        : category === 'footwear'
        ? [
            { id: `${sku}-v1`, label: 'UK 8 / Chalk', priceDelta: 0, stock: Math.max(2, Math.floor(stock * 0.35)) },
            { id: `${sku}-v2`, label: 'UK 9 / Slate', priceDelta: 0, stock: Math.max(2, Math.floor(stock * 0.4)) },
            { id: `${sku}-v3`, label: 'UK 10 / Obsidian', priceDelta: 0, stock: Math.max(1, Math.ceil(stock * 0.25)) },
          ]
        : [
            { id: `${sku}-v1`, label: 'Standard Edition', priceDelta: 0, stock },
            { id: `${sku}-v2`, label: 'Studio Matte', priceDelta: 0, stock: Math.max(2, Math.floor(stock * 0.3)) },
          ],
    imageUrl,
  }),
);

export const INITIAL_COUPONS: Coupon[] = [
  {
    code: 'NEXORA10',
    type: 'PERCENT',
    value: 10,
    maxDiscount: 5000,
    minOrder: 4999,
    description: '10% off orders ₹4,999+ (max ₹5,000)',
    active: true,
  },
  {
    code: 'WELCOME1000',
    type: 'FIXED',
    value: 1000,
    minOrder: 10000,
    description: '₹1,000 flat off orders ₹10,000+',
    active: true,
  },
];

export const INITIAL_REVIEWS: Review[] = [
  {
    id: 'r-1',
    productId: 'p-1',
    author: 'Rohan Kulkarni',
    rating: 5,
    title: 'Outstanding titanium finish',
    body: 'Solid build, sharp low-light optics, and reliable battery through long workdays. Worth the upgrade.',
    sentiment: 'POSITIVE',
    score: 0.88,
    date: '2026-12-12',
    verified: true,
  },
  {
    id: 'r-2',
    productId: 'p-1',
    author: 'Ananya Nair',
    rating: 4,
    title: 'Clean hardware and fast delivery',
    body: 'Smooth display and great everyday ergonomics. Slightly pricey but clearly built to last.',
    sentiment: 'POSITIVE',
    score: 0.62,
    date: '2026-12-08',
    verified: true,
  },
  {
    id: 'r-3',
    productId: 'p-3',
    author: 'Vikram Deshmukh',
    rating: 5,
    title: 'Best silence on flights',
    body: 'Extremely comfortable and quiet noise cancellation. Smooth multipoint pairing with my laptop.',
    sentiment: 'POSITIVE',
    score: 0.91,
    date: '2026-12-15',
    verified: true,
  },
  {
    id: 'r-4',
    productId: 'p-2',
    author: 'Meera Iyer',
    rating: 5,
    title: 'Silent power for dev workloads',
    body: 'Crisp display, solid keyboard, and runs local builds effortlessly without fan noise.',
    sentiment: 'POSITIVE',
    score: 0.85,
    date: '2026-12-05',
    verified: true,
  },
  {
    id: 'r-5',
    productId: 'p-4',
    author: 'Siddharth Rao',
    rating: 3,
    title: 'Comfortable daily trainer',
    body: 'Decent cushioning for 10K runs though the toe box feels slightly narrow out of the box.',
    sentiment: 'NEUTRAL',
    score: 0.08,
    date: '2026-12-01',
    verified: true,
  },
  {
    id: 'r-6',
    productId: 'p-5',
    author: 'Priya Menon',
    rating: 2,
    title: 'Slow absorption on humid days',
    body: 'Packaged cleanly, however I was disappointed by the heavy texture in coastal weather.',
    sentiment: 'NEGATIVE',
    score: -0.58,
    date: '2026-11-28',
    verified: true,
  },
];

export const INITIAL_ORDERS: OrderRecord[] = [
  {
    orderNumber: 'NXR-DEMO-1048',
    date: '2026-12-23',
    customerName: 'Aarav Mehta',
    customerEmail: 'aarav.mehta@example.com',
    customerPhone: '+91 98450 11223',
    city: 'Bengaluru',
    address: '42 Indiranagar 100ft Rd, Bengaluru 560038',
    deliveryMethod: 'STANDARD',
    paymentMethod: 'UPI',
    paymentStatus: 'SUCCESS',
    transactionRef: 'TXN-DEMO-8F29A1',
    status: 'DELIVERED',
    items: [
      { sku: 'NXR-AUD-001', name: 'WH-1000XM5 Wireless Headphones', variantLabel: 'Standard Edition', unitPrice: 29990, quantity: 1, lineTotal: 29990 },
    ],
    subtotal: 29990,
    discount: 0,
    tax: 5398.2,
    shipping: 0,
    total: 35388.2,
    isDemo: true,
  },
  {
    orderNumber: 'NXR-DEMO-1047',
    date: '2026-12-21',
    customerName: 'Neha Kapoor',
    customerEmail: 'neha.k@example.com',
    customerPhone: '+91 98200 44120',
    city: 'Mumbai',
    address: '14 Pali Hill, Bandra West, Mumbai 400050',
    deliveryMethod: 'EXPRESS',
    paymentMethod: 'CARD',
    paymentStatus: 'SUCCESS',
    transactionRef: 'TXN-DEMO-7C11B4',
    status: 'SHIPPED',
    items: [
      { sku: 'NXR-PHN-001', name: 'iPhone 16 Pro Titanium 256GB', variantLabel: 'Base Storage / Graphite', unitPrice: 119900, quantity: 1, lineTotal: 119900 },
    ],
    subtotal: 119900,
    discount: 5000,
    tax: 20682,
    shipping: 349,
    total: 135931,
    couponCode: 'NEXORA10',
    isDemo: true,
  },
  {
    orderNumber: 'NXR-DEMO-1046',
    date: '2026-12-19',
    customerName: 'Karthik Reddy',
    customerEmail: 'karthik.r@example.com',
    customerPhone: '+91 90001 88776',
    city: 'Hyderabad',
    address: '8 Jubilee Hills Rd 36, Hyderabad 500033',
    deliveryMethod: 'STANDARD',
    paymentMethod: 'NET_BANKING',
    paymentStatus: 'SUCCESS',
    transactionRef: 'TXN-DEMO-4D88E9',
    status: 'PROCESSING',
    items: [
      { sku: 'NXR-FTW-001', name: 'Pegasus 41 Road Runner', variantLabel: 'UK 9 / Slate', unitPrice: 11895, quantity: 1, lineTotal: 11895 },
      { sku: 'NXR-BTY-002', name: 'Botanical Vitamin C Drops 30ml', variantLabel: 'Standard Edition', unitPrice: 6890, quantity: 1, lineTotal: 6890 },
    ],
    subtotal: 18785,
    discount: 1000,
    tax: 3201.3,
    shipping: 0,
    total: 20986.3,
    couponCode: 'WELCOME1000',
    isDemo: true,
  },
  {
    orderNumber: 'NXR-DEMO-1045',
    date: '2026-12-16',
    customerName: 'Divya Sharma',
    customerEmail: 'divya.s@example.com',
    customerPhone: '+91 98111 33450',
    city: 'New Delhi',
    address: '19 Hauz Khas Enclave, New Delhi 110016',
    deliveryMethod: 'STANDARD',
    paymentMethod: 'CARD',
    paymentStatus: 'FAILED',
    transactionRef: 'TXN-DEMO-2A04F1',
    status: 'CANCELLED',
    items: [
      { sku: 'NXR-LAP-001', name: 'MacBook Pro 14 M4 Pro', variantLabel: 'Base Storage / Graphite', unitPrice: 199900, quantity: 1, lineTotal: 199900 },
    ],
    subtotal: 199900,
    discount: 0,
    tax: 35982,
    shipping: 0,
    total: 235882,
    isDemo: true,
  },
];

export const RFM_SEGMENTS_DATA = [
  { segment: 'Champions', customers: 14, avgRecency: 6, avgFreq: 4.8, avgMonetary: 168400, color: '#42D9E8' },
  { segment: 'Loyal Customers', customers: 22, avgRecency: 14, avgFreq: 3.1, avgMonetary: 84200, color: '#7657FF' },
  { segment: 'Growth Potential', customers: 31, avgRecency: 28, avgFreq: 1.7, avgMonetary: 32500, color: '#20C997' },
  { segment: 'At-Risk / Dormant', customers: 18, avgRecency: 64, avgFreq: 1.1, avgMonetary: 18900, color: '#FF7B72' },
];

export const DAILY_REVENUE_SERIES = [
  { day: 'Dec 12', revenue: 64200, forecast: false },
  { day: 'Dec 13', revenue: 78500, forecast: false },
  { day: 'Dec 14', revenue: 52100, forecast: false },
  { day: 'Dec 15', revenue: 94800, forecast: false },
  { day: 'Dec 16', revenue: 88300, forecast: false },
  { day: 'Dec 17', revenue: 112400, forecast: false },
  { day: 'Dec 18', revenue: 98600, forecast: false },
  { day: 'Dec 19', revenue: 121900, forecast: false },
  { day: 'Dec 20', revenue: 109400, forecast: false },
  { day: 'Dec 21', revenue: 146200, forecast: false },
  { day: 'Dec 22', revenue: 132700, forecast: false },
  { day: 'Dec 23', revenue: 158400, forecast: false },
  { day: 'Dec 24', revenue: 141900, forecast: true },
  { day: 'Dec 25', revenue: 152600, forecast: true },
  { day: 'Dec 26', revenue: 149200, forecast: true },
  { day: 'Dec 27', revenue: 161800, forecast: true },
];
