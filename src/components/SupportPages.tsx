import { useState } from 'react';
import type { InfoPageKey } from '../types';

export function SupportPages({ page, onSelect }: { page: InfoPageKey; onSelect: (p: InfoPageKey) => void }) {
  const [sent, setSent] = useState(false);

  const tabs: { key: InfoPageKey; label: string }[] = [
    { key: 'about', label: 'About' },
    { key: 'contact', label: 'Contact' },
    { key: 'faq', label: 'FAQ' },
    { key: 'shipping', label: 'Shipping' },
    { key: 'returns', label: 'Returns' },
    { key: 'privacy', label: 'Privacy' },
    { key: 'terms', label: 'Terms' },
  ];

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <div className="mb-8 flex flex-wrap gap-1 border-b border-slate-200 pb-4">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => { setSent(false); onSelect(t.key); }}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${
              page === t.key ? 'bg-[#101426] text-white' : 'text-[#777E93] hover:text-[#171A2B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {page === 'about' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">About NEXORA</h1>
          <p className="text-[#777E93] leading-relaxed">
            NEXORA curates everyday technology, apparel, footwear, home essentials, and skincare with honest pricing, fast nationwide shipping, and responsive customer support.
          </p>
        </div>
      )}

      {page === 'contact' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">Contact Support</h1>
          {sent ? (
            <div className="rounded-xl border border-[#20C997]/40 bg-[#20C997]/5 p-5 text-sm text-[#171A2B]">
              Thank you—your message has been received. Our support team typically replies within 24 hours.
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); setSent(true); }} className="space-y-4 max-w-lg">
              <input required type="email" placeholder="Your email" className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm" />
              <input required placeholder="Subject" className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm" />
              <textarea required rows={4} placeholder="How can we help?" className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm" />
              <button type="submit" className="rounded-lg bg-[#101426] px-6 py-2.5 text-sm font-medium text-white">Submit Request</button>
            </form>
          )}
        </div>
      )}

      {page === 'faq' && (
        <div className="space-y-5">
          <h1 className="text-3xl font-bold text-[#171A2B]">Frequently Asked Questions</h1>
          {[
            ['Is real money charged during checkout?', 'No. All payments run through a simulated demo gateway and never collect real card numbers, CVV, PIN, or OTP.'],
            ['How are taxes and shipping calculated?', 'GST is computed at 18% on the discounted subtotal. Standard shipping is free at or above ₹2,999, otherwise ₹149. Express shipping is ₹349 flat.'],
            ['How long does delivery take?', 'Standard delivery arrives in 3–5 business days across India. Express air delivery arrives in 1–2 business days.'],
          ].map(([q, a]) => (
            <div key={q} className="border-t border-slate-200 pt-4">
              <h2 className="text-base font-semibold text-[#171A2B]">{q}</h2>
              <p className="mt-1 text-sm text-[#777E93]">{a}</p>
            </div>
          ))}
        </div>
      )}

      {page === 'shipping' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">Shipping Policy</h1>
          <p className="text-sm text-[#777E93] leading-relaxed">Standard delivery takes 3–5 business days across India and is free on orders above ₹2,999 (₹149 below threshold). Express air delivery takes 1–2 business days for a flat ₹349 fee.</p>
        </div>
      )}

      {page === 'returns' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">Return & Refund Policy</h1>
          <p className="text-sm text-[#777E93] leading-relaxed">Eligible items may be returned within 14 days of delivery in unused condition with original packaging. Refunds are processed back to your original payment method once inspected (simulated in demo mode).</p>
        </div>
      )}

      {page === 'privacy' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">Privacy Policy</h1>
          <p className="text-sm text-[#777E93] leading-relaxed">We collect only the details needed to manage your account, wishlist, and orders. Passwords are stored securely hashed, and no real card or banking credentials are ever collected.</p>
        </div>
      )}

      {page === 'terms' && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold text-[#171A2B]">Terms of Use</h1>
          <p className="text-sm text-[#777E93] leading-relaxed">Prices include applicable offers and exclude GST unless otherwise stated. Checkout runs in simulated demo mode—no real charges are processed.</p>
        </div>
      )}
    </div>
  );
}
