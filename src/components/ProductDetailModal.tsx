import React, { useEffect, useState } from 'react';
import { Check, Heart, Share2, ShoppingBag, Star, X } from 'lucide-react';
import { ACCENT_TOKENS, formatMoney } from '../config/themeConfig';
import { apiRequest, trackAnalyticsEvent } from '../lib/api';
import type { AccentColorKey, Product, ProductReview, UserSession } from '../types';

interface ProductDetailModalProps {
  product: Product | null;
  accentColor: AccentColorKey;
  currency: string;
  isFavorite: boolean;
  session: UserSession | null;
  onClose: () => void;
  onAddToBag: (product: Product, size: string) => void;
  onBuyNow: (product: Product, size: string) => void;
  onToggleFavorite: (productId: string) => void;
  onRequireAuth: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  accentColor,
  currency,
  isFavorite,
  session,
  onClose,
  onAddToBag,
  onBuyNow,
  onToggleFavorite,
  onRequireAuth,
}) => {
  const [selectedSize, setSelectedSize] = useState('US 9');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  useEffect(() => {
    if (!product) return;
    setSelectedSize(product.sizes[0] || 'US 9');
    setReviewError('');
    setLoadingReviews(true);
    trackAnalyticsEvent({
      eventType: 'product_view',
      productId: product.id,
      path: `/?product=${product.id}`,
    });

    apiRequest<{ product: Product; reviews: ProductReview[] }>(`/api/products/${product.id}`)
      .then((res) => setReviews(res.reviews))
      .catch(() => setReviews([]))
      .finally(() => setLoadingReviews(false));
  }, [product?.id]);

  if (!product) return null;

  const hasOffer =
    product.offerPriceCents !== null && product.offerPriceCents < product.regularPriceCents;
  const activePrice = hasOffer ? product.offerPriceCents! : product.regularPriceCents;
  const savingsCents = hasOffer ? product.regularPriceCents - activePrice : 0;

  const handleShareLink = async () => {
    const url = `${window.location.origin}/?product=${encodeURIComponent(product.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    setReviewError('');
    setSubmittingReview(true);
    try {
      const res = await apiRequest<{ review: ProductReview }>(
        `/api/products/${product.id}/reviews`,
        {
          method: 'POST',
          body: JSON.stringify({ rating, comment }),
        },
      );
      setReviews((prev) => [res.review, ...prev]);
      setComment('');
      setRating(5);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to post review');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl border ks-hairline bg-[#07070A] text-[#F8F6F3] my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b ks-hairline">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF]">
            Silhouette Specification
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] border ks-hairline text-[#E5E7EB] hover:bg-white/5 cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close silhouette details"
              className="h-9 w-9 flex items-center justify-center border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-6 border-b md:border-b-0 md:border-r ks-hairline bg-[#05070F] flex flex-col">
            <div className="aspect-[4/3] w-full overflow-hidden">
              {product.imageUrl ? (
                <img
                  src={product.imageUrl}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-xs uppercase tracking-[0.2em] text-[#9CA3AF]">
                  {product.title}
                </div>
              )}
            </div>
            <div className="p-5 border-t ks-hairline flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>Chassis: {product.soleSpec}</span>
              <span className="inline-flex items-center gap-2">
                Finish
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/25"
                  style={{ backgroundColor: product.hue }}
                />
              </span>
            </div>
          </div>

          <div className="md:col-span-6 p-6 md:p-8 flex flex-col justify-between gap-6">
            <div>
              {product.subtitle && (
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF] mb-2">
                  {product.subtitle}
                </p>
              )}
              <h2 className="font-editorial text-4xl text-[#F8F6F3] mb-3">{product.title}</h2>
              <p className="text-sm text-[#E5E7EB] leading-relaxed mb-5">
                {product.caption || 'Custom-lasted footwear engineered for responsive energy return.'}
              </p>

              <div className="flex flex-wrap items-baseline gap-3 pb-5 border-b ks-hairline">
                <span className="font-metric text-2xl text-[#F8F6F3]">
                  {formatMoney(activePrice, currency)}
                </span>
                {hasOffer && (
                  <>
                    <span className="font-metric text-sm text-[#9CA3AF] line-through">
                      {formatMoney(product.regularPriceCents, currency)}
                    </span>
                    <span className="font-metric text-xs" style={{ color: accent.hex }}>
                      Save {formatMoney(savingsCents, currency)}
                    </span>
                  </>
                )}
              </div>

              <div className="pt-5">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF] mb-3">
                  Select Size
                </p>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((sz) => {
                    const active = selectedSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className="px-3.5 py-2 font-metric text-xs border transition-colors cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: accent.hex,
                                color: accent.textOnAccent,
                                borderColor: accent.hex,
                              }
                            : { borderColor: 'rgba(248,246,243,0.14)', color: '#E5E7EB' }
                        }
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-4 border-t ks-hairline">
              <button
                type="button"
                onClick={() => onBuyNow(product, selectedSize)}
                className="ks-btn-sweep flex-1 py-3 px-5 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer"
                style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
              >
                Buy Now
              </button>
              <button
                type="button"
                onClick={() => onAddToBag(product, selectedSize)}
                className="inline-flex items-center gap-2 py-3 px-4 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Add to Bag
              </button>
              <button
                type="button"
                onClick={() => onToggleFavorite(product.id)}
                aria-label="Toggle favorite"
                className="h-11 w-11 flex items-center justify-center border ks-hairline cursor-pointer"
              >
                <Heart
                  className="w-4 h-4"
                  style={isFavorite ? { fill: accent.hex, color: accent.hex } : undefined}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Verified Reviews Section */}
        <div className="border-t ks-hairline p-6 md:p-8 bg-[#05070F]">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
            <div className="flex-1">
              <h3 className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-4">
                Customer Reviews ({reviews.length})
              </h3>
              {loadingReviews ? (
                <p className="text-sm text-[#9CA3AF]">Loading reviews...</p>
              ) : reviews.length === 0 ? (
                <p className="text-sm text-[#9CA3AF]">
                  No reviews submitted yet for this silhouette.
                </p>
              ) : (
                <div className="space-y-4">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="border-b ks-hairline pb-4 last:border-b-0">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-[#F8F6F3]">{rev.authorName}</span>
                        <span className="font-metric text-[#9CA3AF]">
                          {rev.rating}/5 · {rev.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-sm text-[#E5E7EB]">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleReviewSubmit} className="w-full md:w-80 space-y-3">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                Leave a Review
              </p>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 cursor-pointer"
                    aria-label={`${star} stars`}
                  >
                    <Star
                      className="w-4 h-4"
                      style={{
                        color: star <= rating ? accent.hex : '#6B7280',
                        fill: star <= rating ? accent.hex : 'none',
                      }}
                    />
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  session
                    ? 'Share fit, sole feel, and material feedback...'
                    : 'Sign in to leave a verified review'
                }
                className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3] placeholder:text-[#6B7280] focus:outline-none focus:border-[#BADCE4]"
              />
              {reviewError && <p className="text-xs text-red-400">{reviewError}</p>}
              <button
                type="submit"
                disabled={submittingReview}
                className="w-full py-2.5 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer disabled:opacity-50"
              >
                {session ? (submittingReview ? 'Submitting...' : 'Submit Review') : 'Sign in to Review'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
