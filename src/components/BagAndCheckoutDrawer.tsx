import React, { useState } from 'react';
import { CheckCircle2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { ACCENT_TOKENS, formatMoney } from '../config/themeConfig';
import { apiRequest } from '../lib/api';
import type { AccentColorKey, BagItem, StorefrontConfig, UserSession } from '../types';

interface BagAndCheckoutDrawerProps {
  isOpen: boolean;
  initialView?: 'bag' | 'checkout' | 'track';
  accentColor: AccentColorKey;
  config: StorefrontConfig;
  bagItems: BagItem[];
  session: UserSession | null;
  onClose: () => void;
  onUpdateQty: (bagItemId: string, quantity: number) => void;
  onRemoveItem: (bagItemId: string) => void;
  onOrderComplete: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export const BagAndCheckoutDrawer: React.FC<BagAndCheckoutDrawerProps> = ({
  isOpen,
  initialView = 'bag',
  accentColor,
  config,
  bagItems,
  session,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onOrderComplete,
}) => {
  const [view, setView] = useState<'bag' | 'checkout' | 'track'>(initialView);
  const [customerName, setCustomerName] = useState(session?.name || '');
  const [customerEmail, setCustomerEmail] = useState(session?.email || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'online_upi' | 'cod'>('cod');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrderNumber, setConfirmedOrderNumber] = useState('');

  const [trackCode, setTrackCode] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<{
    orderNumber: string;
    totalCents: number;
    currency: string;
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    createdAt: string;
  } | null>(null);
  const [trackError, setTrackError] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setView(initialView);
      if (session?.name && !customerName) setCustomerName(session.name);
      if (session?.email && !customerEmail) setCustomerEmail(session.email);
      setError('');
    }
  }, [isOpen, initialView, session?.email, session?.name]);

  if (!isOpen) return null;

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];
  const subtotalCents = bagItems.reduce((sum, item) => {
    const unit =
      item.product.offerPriceCents !== null &&
      item.product.offerPriceCents < item.product.regularPriceCents
        ? item.product.offerPriceCents
        : item.product.regularPriceCents;
    return sum + unit * item.quantity;
  }, 0);

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const utmSource =
        new URLSearchParams(window.location.search).get('utm_source') || 'direct';

      const res = await apiRequest<{
        orderId: string;
        orderNumber: string;
        paymentMethod: string;
        checkoutUrl?: string;
        razorpay?: {
          razorpayOrderId: string;
          amount: number;
          currency: string;
          keyId: string;
        };
      }>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          postalCode,
          paymentMethod,
          utmSource,
          items: bagItems.map((b) => ({
            productId: b.product.id,
            size: b.size,
            quantity: b.quantity,
          })),
        }),
      });

      if (paymentMethod === 'card' && res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      if (paymentMethod === 'online_upi' && res.razorpay) {
        if (!window.Razorpay) {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load Razorpay SDK'));
            document.head.appendChild(script);
          });
        }
        const rzp = new window.Razorpay!({
          key: res.razorpay.keyId,
          amount: res.razorpay.amount,
          currency: res.razorpay.currency,
          name: 'KINETIC SOLE',
          description: `Order ${res.orderNumber}`,
          order_id: res.razorpay.razorpayOrderId,
          prefill: { name: customerName, email: customerEmail, contact: customerPhone },
          handler: async (paymentResp: Record<string, string>) => {
            await apiRequest('/api/checkout/razorpay-verify', {
              method: 'POST',
              body: JSON.stringify(paymentResp),
            });
            setConfirmedOrderNumber(res.orderNumber);
            onOrderComplete();
          },
        });
        rzp.open();
        setSubmitting(false);
        return;
      }

      setConfirmedOrderNumber(res.orderNumber);
      onOrderComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedOrder(null);
    try {
      const res = await apiRequest<typeof trackedOrder>(
        `/api/orders/track/${encodeURIComponent(trackCode.trim().toUpperCase())}`,
      );
      setTrackedOrder(res);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Order not found');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex justify-end">
      <div className="w-full max-w-lg h-full bg-[#07070A] border-l ks-hairline text-[#F8F6F3] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b ks-hairline">
          <div className="flex items-center gap-4">
            {(
              [
                { key: 'bag', label: `Bag (${bagItems.reduce((s, i) => s + i.quantity, 0)})` },
                { key: 'checkout', label: 'Checkout' },
                { key: 'track', label: 'Track' },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setConfirmedOrderNumber('');
                  setView(t.key);
                }}
                className="text-[11px] uppercase tracking-[0.2em] pb-1 border-b-2 transition-colors cursor-pointer"
                style={{
                  borderColor: view === t.key ? accent.hex : 'transparent',
                  color: view === t.key ? '#F8F6F3' : '#9CA3AF',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag drawer"
            className="h-8 w-8 flex items-center justify-center border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {confirmedOrderNumber ? (
            <div className="border ks-hairline bg-[#05070F] p-6 space-y-4">
              <CheckCircle2 className="w-8 h-8" style={{ color: accent.hex }} />
              <h3 className="font-editorial text-3xl text-[#F8F6F3]">Order Confirmed</h3>
              <p className="text-sm text-[#E5E7EB]">
                Your build request has been recorded under order reference{' '}
                <span className="font-metric text-[#F8F6F3]">{confirmedOrderNumber}</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTrackCode(confirmedOrderNumber);
                  setConfirmedOrderNumber('');
                  setView('track');
                }}
                className="px-5 py-2.5 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
              >
                View Order Status
              </button>
            </div>
          ) : view === 'track' ? (
            <div className="space-y-6">
              <form onSubmit={handleTrackLookup} className="space-y-3">
                <label className="block text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Order Number
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={trackCode}
                    onChange={(e) => setTrackCode(e.target.value)}
                    placeholder="KS-123456-AB"
                    className="flex-1 bg-[#05070F] border ks-hairline px-3.5 py-2.5 font-metric text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 border ks-hairline text-xs uppercase tracking-[0.16em] inline-flex items-center gap-1.5 hover:bg-white/5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Lookup
                  </button>
                </div>
              </form>
              {trackError && <p className="text-xs text-red-400">{trackError}</p>}
              {trackedOrder && (
                <div className="border ks-hairline bg-[#05070F] p-5 space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Reference</span>
                    <span className="font-metric">{trackedOrder.orderNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Status</span>
                    <span className="uppercase tracking-[0.16em]" style={{ color: accent.hex }}>
                      {trackedOrder.orderStatus}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Payment</span>
                    <span className="uppercase">
                      {trackedOrder.paymentMethod} · {trackedOrder.paymentStatus}
                    </span>
                  </div>
                  <div className="flex justify-between border-t ks-hairline pt-3">
                    <span className="text-[#9CA3AF]">Total</span>
                    <span className="font-metric">
                      {formatMoney(trackedOrder.totalCents, trackedOrder.currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : bagItems.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <p className="font-editorial text-3xl text-[#F8F6F3]">Your bag is empty</p>
              <p className="text-sm text-[#9CA3AF]">
                Select an approved silhouette to begin a custom checkout.
              </p>
            </div>
          ) : view === 'bag' ? (
            <div className="space-y-4">
              {bagItems.map((item) => {
                const unitPrice =
                  item.product.offerPriceCents !== null &&
                  item.product.offerPriceCents < item.product.regularPriceCents
                    ? item.product.offerPriceCents
                    : item.product.regularPriceCents;
                return (
                  <div
                    key={item.bagItemId}
                    className="border ks-hairline bg-[#05070F] p-4 flex gap-4 items-center"
                  >
                    <div className="w-20 h-16 bg-[#202023] shrink-0 overflow-hidden">
                      {item.product.imageUrl && (
                        <img
                          src={item.product.imageUrl}
                          alt={item.product.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#F8F6F3] truncate">
                        {item.product.title}
                      </p>
                      <p className="font-metric text-xs text-[#9CA3AF] mt-0.5">
                        {item.size} · {formatMoney(unitPrice, config.currency)}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            item.quantity > 1
                              ? onUpdateQty(item.bagItemId, item.quantity - 1)
                              : onRemoveItem(item.bagItemId)
                          }
                          aria-label="Decrease quantity"
                          className="h-7 w-7 flex items-center justify-center border ks-hairline cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-metric text-xs w-6 text-center">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.bagItemId, item.quantity + 1)}
                          aria-label="Increase quantity"
                          className="h-7 w-7 flex items-center justify-center border ks-hairline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.bagItemId)}
                      aria-label="Remove item"
                      className="text-[#9CA3AF] hover:text-red-400 p-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <form id="ks-checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1">
                  Delivery Address
                </label>
                <textarea
                  rows={2}
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1">
                  Postal Code
                </label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                />
              </div>

              <div className="pt-2">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-2">
                  Payment Method
                </p>
                <div className="space-y-2">
                  {(
                    [
                      {
                        key: 'card',
                        label: 'Card Checkout (Stripe)',
                        sub: config.gateways.stripeConfigured
                          ? 'Instant card settlement & automated split'
                          : 'Requires STRIPE_SECRET_KEY on server',
                      },
                      {
                        key: 'online_upi',
                        label: 'Online / UPI (Razorpay)',
                        sub: config.gateways.razorpayConfigured
                          ? 'UPI, Netbanking & Wallets'
                          : 'Requires RAZORPAY_KEY_ID & SECRET on server',
                      },
                      {
                        key: 'cod',
                        label: 'Cash on Delivery (COD)',
                        sub: 'Pay upon verified courier delivery',
                      },
                    ] as const
                  ).map((method) => (
                    <button
                      key={method.key}
                      type="button"
                      onClick={() => setPaymentMethod(method.key)}
                      className="w-full text-left p-3.5 border transition-colors cursor-pointer"
                      style={{
                        borderColor:
                          paymentMethod === method.key ? accent.hex : 'rgba(248,246,243,0.14)',
                        backgroundColor:
                          paymentMethod === method.key ? accent.softRgba : '#05070F',
                      }}
                    >
                      <p className="text-xs font-medium text-[#F8F6F3]">{method.label}</p>
                      <p className="text-[11px] text-[#9CA3AF] mt-0.5">{method.sub}</p>
                    </button>
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}
            </form>
          )}
        </div>

        {bagItems.length > 0 && !confirmedOrderNumber && view !== 'track' && (
          <div className="p-6 border-t ks-hairline bg-[#05070F] space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#9CA3AF]">Subtotal</span>
              <span className="font-metric text-lg text-[#F8F6F3]">
                {formatMoney(subtotalCents, config.currency)}
              </span>
            </div>
            {view === 'bag' ? (
              <button
                type="button"
                onClick={() => setView('checkout')}
                className="ks-btn-sweep w-full py-3.5 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer"
                style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
              >
                Proceed to Checkout
              </button>
            ) : (
              <button
                type="submit"
                form="ks-checkout-form"
                disabled={submitting}
                className="ks-btn-sweep w-full py-3.5 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
              >
                {submitting ? 'Processing...' : `Place Order (${paymentMethod.toUpperCase()})`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
