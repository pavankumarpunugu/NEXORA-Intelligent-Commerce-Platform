import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Printer,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuthUser, CartItem, Coupon, OrderRecord, Product } from '../types';
import { computeTotals, formatINR, validateCoupon } from '../utils/commerce';

interface Props {
  currentUser: AuthUser | null;
  items: CartItem[];
  products: Product[];
  coupons: Coupon[];
  appliedCoupon: string;
  onOrderCreated: (order: OrderRecord) => void;
  onCancel: () => void;
  onViewOrders: () => void;
}

const UPI_APPS = [
  { id: 'gpay', name: 'Google Pay', tag: 'G', accent: 'from-[#4285F4] to-[#34A853]' },
  { id: 'phonepe', name: 'PhonePe', tag: 'P', accent: 'from-[#5F259F] to-[#7657FF]' },
  { id: 'paytm', name: 'Paytm UPI', tag: '₹', accent: 'from-[#00B9F1] to-[#002970]' },
  { id: 'bhim', name: 'BHIM', tag: 'B', accent: 'from-[#FF7B29] to-[#138808]' },
];

const TEST_CARDS = [
  {
    id: 'visa',
    network: 'VISA',
    label: 'Visa Test Card',
    last4: '4242',
    expiry: '12/28',
    gradient: 'from-[#101426] via-[#262E59] to-[#7657FF]',
  },
  {
    id: 'mc',
    network: 'MASTERCARD',
    label: 'Mastercard Test',
    last4: '5555',
    expiry: '08/29',
    gradient: 'from-[#181B2C] via-[#3B2654] to-[#C84B6E]',
  },
  {
    id: 'rupay',
    network: 'RUPAY',
    label: 'RuPay Test Card',
    last4: '0008',
    expiry: '04/30',
    gradient: 'from-[#0D2B38] via-[#135A6B] to-[#20C997]',
  },
];

const BANKS = [
  { id: 'hdfc', name: 'HDFC Bank', code: 'HDFC', color: 'bg-[#004C8F]' },
  { id: 'icici', name: 'ICICI Bank', code: 'ICIC', color: 'bg-[#F37021]' },
  { id: 'sbi', name: 'State Bank', code: 'SBI', color: 'bg-[#22409A]' },
  { id: 'axis', name: 'Axis Bank', code: 'AXIS', color: 'bg-[#97144D]' },
  { id: 'kotak', name: 'Kotak', code: 'KTK', color: 'bg-[#ED1C24]' },
  { id: 'indus', name: 'IndusInd', code: 'IND', color: 'bg-[#8D181B]' },
];

const WALLETS = [
  { id: 'paytm_w', name: 'Paytm Wallet', note: 'Simulated instant debit' },
  { id: 'amazon', name: 'Amazon Pay', note: 'Demo wallet balance' },
  { id: 'phonepe_w', name: 'PhonePe Wallet', note: 'No OTP requested' },
  { id: 'mobikwik', name: 'MobiKwik', note: 'Sandbox authorization' },
];

// Deterministic decorative matrix representing a simulated QR graphic (not scannable).
function DemoQrGraphic() {
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const corner =
        (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      if (corner) {
        cells.push({ x: c * 8, y: r * 8 });
      } else if ((r * 7 + c * 13 + r * c) % 3 === 0) {
        cells.push({ x: c * 8, y: r * 8 });
      }
    }
  }
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" className="rounded-lg bg-white p-1.5 border border-slate-200" aria-hidden="true">
      {cells.map((pt, i) => (
        <rect key={i} x={pt.x} y={pt.y} width="6.5" height="6.5" rx="1.2" fill="#101426" />
      ))}
    </svg>
  );
}

export function CheckoutView({
  currentUser,
  items,
  products,
  coupons,
  appliedCoupon,
  onOrderCreated,
  onCancel,
  onViewOrders,
}: Props) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(currentUser?.fullName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<'STANDARD' | 'EXPRESS'>('STANDARD');
  const [paymentMethod, setPaymentMethod] = useState<'CARD' | 'UPI' | 'NET_BANKING' | 'WALLET'>('UPI');
  const [selectedUpi, setSelectedUpi] = useState(UPI_APPS[0].id);
  const [selectedCard, setSelectedCard] = useState(TEST_CARDS[0].id);
  const [selectedBank, setSelectedBank] = useState(BANKS[0].id);
  const [selectedWallet, setSelectedWallet] = useState(WALLETS[0].id);
  const [outcome, setOutcome] = useState<'SUCCESS' | 'FAILED' | 'PENDING' | 'CANCELLED'>('SUCCESS');
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [processingPhase, setProcessingPhase] = useState<'connecting' | 'verifying' | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<OrderRecord | null>(null);

  const isEmailValid = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());

  const resolved = items
    .map((item) => {
      const p = products.find((x) => x.id === item.productId);
      if (!p) return null;
      const v = p.variants.find((x) => x.id === item.variantId) || p.variants[0];
      const unitPrice = p.price + (v?.priceDelta || 0);
      return { sku: p.sku, name: p.name, variantLabel: v?.label || 'Standard Edition', unitPrice, quantity: item.quantity, lineTotal: unitPrice * item.quantity };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal = resolved.reduce((s, r) => s + r.lineTotal, 0);
  const couponRes = validateCoupon(appliedCoupon, subtotal, coupons);
  const totals = computeTotals(subtotal, couponRes.discount, deliveryMethod);

  const activeCard = TEST_CARDS.find((c) => c.id === selectedCard) || TEST_CARDS[0];
  const activeUpi = UPI_APPS.find((u) => u.id === selectedUpi) || UPI_APPS[0];
  const activeBank = BANKS.find((b) => b.id === selectedBank) || BANKS[0];
  const activeWallet = WALLETS.find((w) => w.id === selectedWallet) || WALLETS[0];

  const paymentSummaryLabel =
    paymentMethod === 'UPI'
      ? `${activeUpi.name} (demo@nexora.upi)`
      : paymentMethod === 'CARD'
        ? `${activeCard.network} •••• ${activeCard.last4} (Test)`
        : paymentMethod === 'NET_BANKING'
          ? `${activeBank.name} NetBanking`
          : activeWallet.name;

  const handleStep1Next = () => {
    if (!name.trim()) {
      setStepError('Please enter your full name.');
      return;
    }
    if (!isEmailValid(email)) {
      setStepError('Please enter a valid email address.');
      return;
    }
    if (!phone.trim()) {
      setStepError('Please enter your delivery phone number.');
      return;
    }
    setStepError(null);
    setStep(2);
  };

  const handleStep2Next = () => {
    if (!address.trim() || !city.trim() || !pincode.trim()) {
      setStepError('Please enter your street address, city, and postal code.');
      return;
    }
    if (!/^\\d{6}$/.test(pincode.trim())) {
      setStepError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    setStepError(null);
    setStep(3);
  };

  const handlePlaceOrder = async () => {
    if (!items.length) {
      setSubmitError('Your cart is empty. Add a product before completing checkout.');
      return;
    }
    if (!name.trim() || !isEmailValid(email)) {
      setSubmitError('Please enter your full name and a valid email address in Step 1.');
      return;
    }
    if (!address.trim() || !city.trim()) {
      setSubmitError('Please enter your street address and city in Step 2.');
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    setProcessingPhase('connecting');

    try {
      await new Promise((resolve) => setTimeout(resolve, 650));
      setProcessingPhase('verifying');
      const [res] = await Promise.all([
        apiRequest<{ order: OrderRecord }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            customerName: name,
            customerEmail: email,
            customerPhone: phone,
            address,
            city,
            pincode,
            deliveryMethod,
            paymentMethod,
            simulatedOutcome: outcome,
            couponCode: couponRes.coupon?.code || '',
            items: items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity })),
          }),
        }),
        new Promise((resolve) => setTimeout(resolve, 550)),
      ]);
      setConfirmed(res.order);
      onOrderCreated(res.order);
      setStep(6);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setProcessingPhase(null);
      setSubmitting(false);
    }
  };

  if (step === 6 && confirmed) {
    const isSuccess = confirmed.paymentStatus === 'SUCCESS';
    return (
      <div className="nx-animate-fade-up mx-auto max-w-2xl px-6 py-12">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-[#101426]/[0.06]">
          <div className={`px-8 py-8 text-center text-white ${isSuccess ? 'bg-gradient-to-br from-[#101426] via-[#1B2242] to-[#138A68]' : 'bg-gradient-to-br from-[#101426] via-[#2B1B30] to-[#9E2A3B]'}`}>
            {isSuccess ? (
              <CheckCircle2 className="mx-auto h-12 w-12 text-[#20C997]" />
            ) : (
              <AlertTriangle className="mx-auto h-12 w-12 text-[#FF7B72]" />
            )}
            <h1 className="mt-4 text-2xl font-bold tracking-tight">
              {isSuccess ? `Payment Authorized · ${confirmed.orderNumber}` : `Simulated Payment ${confirmed.paymentStatus}`}
            </h1>
            <p className="mt-1.5 text-xs text-slate-200">
              {isSuccess ? 'Thank you for shopping with NEXORA. Your demo receipt is below.' : 'No order funds were charged—this was a simulated gateway test.'}
            </p>
          </div>

          <div className="p-8 space-y-5 text-sm">
            <div className="grid gap-3 sm:grid-cols-2 rounded-2xl bg-[#F8F9FC] p-4 border border-slate-100">
              <div>
                <div className="text-[11px] text-[#777E93]">Transaction Reference</div>
                <div className="font-mono text-xs font-semibold text-[#171A2B] mt-0.5">{confirmed.transactionRef}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#777E93]">Payment Method</div>
                <div className="text-xs font-semibold text-[#171A2B] mt-0.5">{paymentSummaryLabel}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#777E93]">Order Status</div>
                <div className="text-xs font-semibold text-[#171A2B] mt-0.5">{confirmed.status}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#777E93]">Shipping Address</div>
                <div className="text-xs font-semibold text-[#171A2B] mt-0.5">{confirmed.address}</div>
              </div>
            </div>

            {confirmed.items?.length > 0 && (
              <div className="divide-y divide-slate-100 border-y border-slate-100">
                {confirmed.items.map((it) => (
                  <div key={`${it.sku}-${it.variantLabel}`} className="flex justify-between py-2.5 text-xs gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#171A2B] truncate">{it.name}</div>
                      <div className="text-[#777E93]">{it.variantLabel} × {it.quantity}</div>
                    </div>
                    <span className="font-semibold tabular-nums shrink-0">{formatINR(it.lineTotal)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#777E93]"><span>Subtotal</span><span className="tabular-nums">{formatINR(confirmed.subtotal)}</span></div>
              {confirmed.discount > 0 && (
                <div className="flex justify-between text-[#13A67C]"><span>Discount</span><span className="tabular-nums">−{formatINR(confirmed.discount)}</span></div>
              )}
              <div className="flex justify-between text-[#777E93]"><span>GST (18%)</span><span className="tabular-nums">{formatINR(confirmed.tax)}</span></div>
              <div className="flex justify-between text-[#777E93]"><span>Shipping</span><span className="tabular-nums">{confirmed.shipping === 0 ? 'Free' : formatINR(confirmed.shipping)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-[#171A2B]">
                <span>{isSuccess ? 'Paid (Demo)' : 'Order Total (Demo)'}</span>
                <span className="tabular-nums">{formatINR(confirmed.total)}</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onViewOrders}
                className="nx-btn-gradient rounded-xl px-6 py-2.5 text-sm font-semibold text-white"
              >
                View Order History
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-[#171A2B] hover:border-[#7657FF]/40"
              >
                <Printer className="h-4 w-4" /> Print Receipt
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-[#777E93] hover:text-[#171A2B]"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto max-w-5xl px-6 py-10">
      {/* Realistic simulated gateway processing modal */}
      {processingPhase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101426]/65 backdrop-blur-sm px-4">
          <div className="nx-animate-fade-in w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7657FF] to-[#536DFF] text-white shadow-lg shadow-[#7657FF]/30">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <h3 className="mt-5 text-base font-bold text-[#171A2B]">
              {processingPhase === 'connecting' ? 'Connecting to Demo Gateway…' : 'Authorizing Simulated Payment…'}
            </h3>
            <p className="mt-1.5 text-xs text-[#777E93]">
              {paymentSummaryLabel} · <span className="font-semibold tabular-nums">{formatINR(totals.total)}</span>
            </p>
            <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#13A67C]">
              <Lock className="h-3.5 w-3.5" /> Simulated mode — no real money charged
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-xs sm:text-sm font-semibold text-amber-900">
        <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700" />
        <span>DEMO CHECKOUT — NO REAL MONEY CHARGED. Never enter real card numbers, CVV, PIN, or banking passwords.</span>
      </div>

      <button onClick={onCancel} className="mb-6 inline-flex items-center gap-2 text-sm text-[#777E93] hover:text-[#171A2B] transition-colors">
        <ArrowLeft className="h-4 w-4" /> Return to shopping
      </button>

      <div className="mb-8 flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#777E93]">
        {['1. Customer', '2. Address', '3. Delivery', '4. Payment', '5. Review'].map((label, idx) => (
          <button
            key={label}
            onClick={() => idx + 1 <= step && setStep(idx + 1)}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-all ${
              step === idx + 1
                ? 'bg-gradient-to-r from-[#7657FF] to-[#536DFF] text-white shadow-sm'
                : idx + 1 < step
                  ? 'bg-[#EAE7FF] text-[#536DFF]'
                  : 'bg-slate-100 text-[#777E93]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          {step === 1 && (
            <div className="p-6 space-y-5 nx-animate-fade-in">
              <h2 className="text-lg font-bold text-[#171A2B]">Customer Information</h2>
              <input value={name} onChange={(e) => { setName(e.target.value); setStepError(null); }} placeholder="Full name *" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
              <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setStepError(null); }} placeholder="Email address *" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
              {stepError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FF7B72]/40 bg-[#FF7B72]/10 px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF7B72]" />
                  <span>{stepError}</span>
                </div>
              )}
              <button type="button" onClick={handleStep1Next} className="nx-btn-gradient rounded-xl px-6 py-2.5 text-sm font-semibold text-white">Continue to Address</button>
            </div>
          )}

          {step === 2 && (
            <div className="p-6 space-y-5 nx-animate-fade-in">
              <h2 className="text-lg font-bold text-[#171A2B]">Delivery Address</h2>
              <input value={address} onChange={(e) => { setAddress(e.target.value); setStepError(null); }} placeholder="Street address *" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
              <div className="grid grid-cols-2 gap-3">
                <input value={city} onChange={(e) => { setCity(e.target.value); setStepError(null); }} placeholder="City *" className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
                <input value={pincode} onChange={(e) => { setPincode(e.target.value); setStepError(null); }} placeholder="Postal code *" className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#7657FF] focus:outline-none" />
              </div>
              {stepError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FF7B72]/40 bg-[#FF7B72]/10 px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF7B72]" />
                  <span>{stepError}</span>
                </div>
              )}
              <div className="flex gap-3">
                <button type="button" onClick={() => { setStepError(null); setStep(1); }} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium">Back</button>
                <button type="button" onClick={handleStep2Next} className="nx-btn-gradient rounded-xl px-6 py-2.5 text-sm font-semibold text-white">Continue to Delivery</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="p-6 space-y-5 nx-animate-fade-in">
              <h2 className="text-lg font-bold text-[#171A2B]">Delivery Method</h2>
              <div className="space-y-3">
                <button
                  onClick={() => setDeliveryMethod('STANDARD')}
                  className={`w-full rounded-2xl border-2 p-4 text-left transition-all ${deliveryMethod === 'STANDARD' ? 'border-[#7657FF] bg-[#EAE7FF]/30' : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <div className="flex justify-between font-semibold text-sm">
                    <span>Standard Delivery (3–5 Days)</span>
                    <span className="tabular-nums text-[#13A67C]">{subtotal - couponRes.discount >= 2999 ? 'Free' : '₹149'}</span>
                  </div>
                </button>
                <button
                  onClick={() => setDeliveryMethod('EXPRESS')}
                  className={`w-full rounded-2xl border-2 p-4 text-left transition-all ${deliveryMethod === 'EXPRESS' ? 'border-[#7657FF] bg-[#EAE7FF]/30' : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <div className="flex justify-between font-semibold text-sm">
                    <span>Express Air Delivery (1–2 Days)</span>
                    <span className="tabular-nums">₹349</span>
                  </div>
                </button>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(2)} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium">Back</button>
                <button onClick={() => setStep(4)} className="nx-btn-gradient rounded-xl px-6 py-2.5 text-sm font-semibold text-white">Proceed to Payment</button>
              </div>
            </div>
          )}

          {/* Realistic Modern Payment Gateway UI (Simulated, Zero Real Credentials) */}
          {step === 4 && (
            <div className="nx-animate-fade-in">
              <div className="nx-newsletter-surface flex items-center justify-between gap-4 px-6 py-4 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                    <Lock className="h-4 w-4 text-[#42D9E8]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold leading-tight">NEXORA Pay · Demo Gateway</div>
                    <div className="text-[11px] text-slate-300">Simulated authorization · No real funds charged</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-300">Payable amount</div>
                  <div className="text-base font-bold tabular-nums">{formatINR(totals.total)}</div>
                </div>
              </div>

              <div className="grid sm:grid-cols-12 min-h-[300px]">
                {/* Method rail */}
                <div className="sm:col-span-4 border-b sm:border-b-0 sm:border-r border-slate-100 bg-[#F8F9FC] p-3 space-y-1.5">
                  {([
                    { id: 'UPI', label: 'UPI', sub: 'GPay, PhonePe, QR', icon: Smartphone },
                    { id: 'CARD', label: 'Cards', sub: 'Demo Visa, MC, RuPay', icon: CreditCard },
                    { id: 'NET_BANKING', label: 'Net Banking', sub: 'Major Indian banks', icon: Building2 },
                    { id: 'WALLET', label: 'Wallets', sub: 'Paytm, Amazon Pay', icon: Wallet },
                  ] as const).map((m) => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl p-3 text-left transition-all ${
                          active
                            ? 'bg-white text-[#171A2B] shadow-sm border border-[#7657FF]/35'
                            : 'text-[#5F667C] hover:bg-white/70 border border-transparent'
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#7657FF]' : 'text-[#777E93]'}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">{m.label}</div>
                          <div className="truncate text-[10px] text-[#777E93]">{m.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Method details pane */}
                <div className="sm:col-span-8 p-5 space-y-4">
                  {paymentMethod === 'UPI' && (
                    <div className="nx-animate-fade-in space-y-4">
                      <div className="grid grid-cols-2 gap-2">
                        {UPI_APPS.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setSelectedUpi(u.id)}
                            className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all ${
                              selectedUpi === u.id ? 'border-[#7657FF] bg-[#EAE7FF]/35 shadow-sm' : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold text-white ${u.accent}`}>
                              {u.tag}
                            </span>
                            <span className="text-xs font-semibold text-[#171A2B] truncate">{u.name}</span>
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-[#F8F9FC] p-3.5">
                        <DemoQrGraphic />
                        <div className="space-y-1 text-xs">
                          <div className="font-bold text-[#171A2B]">Simulated UPI QR</div>
                          <div className="text-[#777E93]">Demo handle: <span className="font-mono font-semibold text-[#171A2B]">demo@nexora.upi</span></div>
                          <div className="text-[11px] font-medium text-amber-800">Visual demo only — do not scan with a real UPI app.</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'CARD' && (
                    <div className="nx-animate-fade-in space-y-4">
                      <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-lg transition-all duration-300 ${activeCard.gradient}`}>
                        <div className="flex items-center justify-between">
                          <div className="h-7 w-10 rounded-md bg-gradient-to-br from-[#F7D774] to-[#C89B3C] opacity-90" />
                          <span className="font-mono text-xs font-bold tracking-wider text-white/90">{activeCard.network} TEST</span>
                        </div>
                        <div className="mt-6 font-mono text-lg tracking-[0.2em] tabular-nums">
                          •••• •••• •••• {activeCard.last4}
                        </div>
                        <div className="mt-4 flex items-end justify-between text-[11px]">
                          <div>
                            <div className="text-white/60 text-[10px]">Cardholder</div>
                            <div className="font-semibold tracking-wide">{(name || 'DEMO CARDHOLDER').toUpperCase()}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-white/60 text-[10px]">Expires</div>
                            <div className="font-mono font-semibold">{activeCard.expiry}</div>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#777E93]">Select a pre-filled test card (no real input collected)</div>
                        <div className="grid grid-cols-3 gap-2">
                          {TEST_CARDS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setSelectedCard(c.id)}
                              className={`rounded-xl border px-2.5 py-2 text-center text-[11px] font-semibold transition-all ${
                                selectedCard === c.id ? 'border-[#7657FF] bg-[#EAE7FF]/40 text-[#536DFF]' : 'border-slate-200 text-[#5F667C] hover:border-slate-300'
                              }`}
                            >
                              {c.network} · {c.last4}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'NET_BANKING' && (
                    <div className="nx-animate-fade-in space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        {BANKS.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedBank(b.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-all ${
                              selectedBank === b.id ? 'border-[#7657FF] bg-[#EAE7FF]/35' : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[9px] font-bold text-white ${b.color}`}>
                                {b.code.slice(0, 3)}
                              </span>
                              <span className="truncate text-xs font-semibold text-[#171A2B]">{b.name}</span>
                            </div>
                            {selectedBank === b.id && <Check className="h-3.5 w-3.5 text-[#7657FF] shrink-0" />}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-[#777E93]">Simulated bank handoff — no banking username or password will be asked.</p>
                    </div>
                  )}

                  {paymentMethod === 'WALLET' && (
                    <div className="nx-animate-fade-in space-y-2">
                      {WALLETS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setSelectedWallet(w.id)}
                          className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition-all ${
                            selectedWallet === w.id ? 'border-[#7657FF] bg-[#EAE7FF]/35' : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold text-[#171A2B]">{w.name}</div>
                            <div className="text-[10px] text-[#777E93]">{w.note}</div>
                          </div>
                          {selectedWallet === w.id && <Check className="h-4 w-4 text-[#7657FF]" />}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-2 text-[11px] font-semibold text-[#777E93]">Simulate Gateway Response</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['SUCCESS', 'FAILED', 'PENDING', 'CANCELLED'] as const).map((o) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => setOutcome(o)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                            outcome === o
                              ? o === 'SUCCESS'
                                ? 'border-[#13A67C] bg-[#13A67C] text-white'
                                : 'border-[#101426] bg-[#101426] text-white'
                              : 'border-slate-200 text-[#777E93] hover:text-[#171A2B]'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-white px-6 py-4">
                <button type="button" onClick={() => setStep(3)} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium">Back</button>
                <button type="button" onClick={() => setStep(5)} className="nx-btn-gradient rounded-xl px-6 py-2.5 text-sm font-semibold text-white">Review Order</button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="p-6 space-y-5 nx-animate-fade-in">
              <h2 className="text-lg font-bold text-[#171A2B]">Review & Confirm Demo Order</h2>
              <div className="rounded-2xl bg-[#F8F9FC] border border-slate-100 p-4 text-sm text-[#5F667C] space-y-2">
                <p><strong className="text-[#171A2B]">Customer:</strong> {name} ({email})</p>
                <p><strong className="text-[#171A2B]">Address:</strong> {address}, {city} {pincode}</p>
                <p><strong className="text-[#171A2B]">Delivery:</strong> {deliveryMethod === 'EXPRESS' ? 'Express Air (1–2 days)' : 'Standard (3–5 days)'}</p>
                <p><strong className="text-[#171A2B]">Payment:</strong> {paymentSummaryLabel} · Outcome: <span className={outcome === 'SUCCESS' ? 'font-semibold text-[#13A67C]' : 'font-semibold text-[#171A2B]'}>{outcome}</span></p>
              </div>
              {submitError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FF7B72]/40 bg-[#FF7B72]/10 px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF7B72]" />
                  <span>{submitError}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={submitting} onClick={() => { setSubmitError(null); setStep(4); }} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50">Back</button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePlaceOrder}
                  className="nx-btn-gradient inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                  {submitting ? 'Processing Payment…' : `Pay ${formatINR(totals.total)} (Demo)`}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <h3 className="text-base font-bold text-[#171A2B]">Order Summary</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {resolved.map((r) => (
              <div key={`${r.sku}-${r.variantLabel}`} className="flex justify-between py-2.5 gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium text-[#171A2B]">{r.name}</div>
                  <div className="text-xs text-[#777E93]">{r.variantLabel} × {r.quantity}</div>
                </div>
                <span className="tabular-nums font-semibold shrink-0">{formatINR(r.lineTotal)}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#777E93]"><span>Subtotal</span><span className="tabular-nums">{formatINR(totals.subtotal)}</span></div>
            {totals.discount > 0 && (
              <div className="flex justify-between text-[#13A67C]"><span>Discount</span><span className="tabular-nums">−{formatINR(totals.discount)}</span></div>
            )}
            <div className="flex justify-between text-[#777E93]"><span>GST (18%)</span><span className="tabular-nums">{formatINR(totals.tax)}</span></div>
            <div className="flex justify-between text-[#777E93]"><span>Shipping</span><span className="tabular-nums">{totals.shipping === 0 ? 'Free' : formatINR(totals.shipping)}</span></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-[#171A2B]">
              <span>Final Total</span><span className="tabular-nums">{formatINR(totals.total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
