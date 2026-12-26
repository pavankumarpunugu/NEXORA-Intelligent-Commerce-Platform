import { useState } from 'react';
import {
  Footprints,
  Headphones,
  Home,
  Laptop,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Watch,
} from 'lucide-react';
import type { Product } from '../types';

export function BrandMark({ dark = false }: { dark?: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill={dark ? '#FFFFFF' : '#101426'} />
      <path
        d="M9 23V9h3.2l7.6 9.8V9H23v14h-3.2l-7.6-9.8V23H9z"
        fill={dark ? '#101426' : '#FFFFFF'}
      />
      <circle cx="22.5" cy="9.5" r="2.4" fill="#42D9E8" />
    </svg>
  );
}

const CATEGORY_ICON_MAP = {
  smartphones: Smartphone,
  laptops: Laptop,
  audio: Headphones,
  wearables: Watch,
  footwear: Footprints,
  fashion: ShoppingBag,
  home: Home,
  beauty: Sparkles,
};

const CATEGORY_TONES = {
  smartphones: 'bg-gradient-to-br from-[#EEF0FF] via-[#F7F8FF] to-[#E2ECFF] text-[#171A2B]',
  laptops: 'bg-gradient-to-br from-[#E6F4F9] via-[#F5FAFC] to-[#E5EBFF] text-[#171A2B]',
  audio: 'bg-gradient-to-br from-[#EFEAFF] via-[#F8F6FF] to-[#E3F5FA] text-[#171A2B]',
  wearables: 'bg-gradient-to-br from-[#E3F8F3] via-[#F4FCFA] to-[#E6EEFF] text-[#171A2B]',
  footwear: 'bg-gradient-to-br from-[#FFEFEA] via-[#FFF7F5] to-[#EAE7FF] text-[#171A2B]',
  fashion: 'bg-gradient-to-br from-[#F7EFE6] via-[#FBF7F2] to-[#EEEBFF] text-[#171A2B]',
  home: 'bg-gradient-to-br from-[#EAF5EE] via-[#F6FAF7] to-[#E7F2F7] text-[#171A2B]',
  beauty: 'bg-gradient-to-br from-[#FCECF0] via-[#FFF7F9] to-[#F0EBFF] text-[#171A2B]',
};

const CATEGORY_ICON_ACCENTS = {
  smartphones: 'text-[#536DFF]',
  laptops: 'text-[#0E9BB0]',
  audio: 'text-[#7657FF]',
  wearables: 'text-[#149F78]',
  footwear: 'text-[#E05F56]',
  fashion: 'text-[#8C6D46]',
  home: 'text-[#208A68]',
  beauty: 'text-[#C85A82]',
};

export function ProductVisual({
  product,
  className = 'aspect-[4/3]',
}: {
  product: Product;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const Icon = CATEGORY_ICON_MAP[product.category];
  const tone = CATEGORY_TONES[product.category];
  const iconAccent = CATEGORY_ICON_ACCENTS[product.category];

  if (product.imageUrl && !failed) {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden bg-white p-2 ${className}`}>
        <img
          src={product.imageUrl}
          alt={`${product.brand} ${product.name}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.06]"
        />
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col justify-between overflow-hidden p-4 ${tone} ${className}`}>
      <div className="flex items-center justify-between text-[11px] font-mono text-[#777E93]">
        <span>{product.sku}</span>
        <span className={`transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${iconAccent}`}>
          <Icon className="h-5 w-5" strokeWidth={1.7} />
        </span>
      </div>
      <div>
        <div className={`text-[11px] font-semibold ${iconAccent}`}>{product.brand}</div>
        <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-[#171A2B]">
          {product.name}
        </div>
      </div>
      <div className="text-[10px] text-[#777E93]">Image coming soon</div>
    </div>
  );
}
