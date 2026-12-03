import React, { useMemo, useState } from 'react';
import { Heart, ShoppingBag, Star } from 'lucide-react';
import { ACCENT_TOKENS, formatMoney } from '../config/themeConfig';
import type { AccentColorKey, Product } from '../types';

interface CatalogSectionProps {
  accentColor: AccentColorKey;
  currency: string;
  products: Product[];
  favoriteIds: string[];
  onSelectProduct: (product: Product) => void;
  onAddToBag: (product: Product, size: string) => void;
  onBuyNow: (product: Product, size: string) => void;
  onToggleFavorite: (productId: string) => void;
  onExplore3D: () => void;
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  accentColor,
  currency,
  products,
  favoriteIds,
  onSelectProduct,
  onAddToBag,
  onBuyNow,
  onToggleFavorite,
  onExplore3D,
}) => {
  const [filter, setFilter] = useState<'all' | 'offers' | 'favorites'>('all');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  const filteredProducts = useMemo(() => {
    if (filter === 'offers') {
      return products.filter(
        (p) => p.offerPriceCents !== null && p.offerPriceCents < p.regularPriceCents,
      );
    }
    if (filter === 'favorites') {
      return products.filter((p) => favoriteIds.includes(p.id));
    }
    return products;
  }, [products, filter, favoriteIds]);

  return (
    <section id="silhouettes" className="bg-[#07070A] border-b ks-hairline py-20 md:py-28">
      <div className="max-w-[1440px] mx-auto px-6 md:px-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b ks-hairline mb-12">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-2">
              Footwear Archive
            </p>
            <h2 className="font-editorial text-4xl md:text-6xl text-[#F8F6F3]">
              Engineered Silhouettes
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: `All (${products.length})` },
                {
                  key: 'offers',
                  label: `Offers (${
                    products.filter(
                      (p) => p.offerPriceCents !== null && p.offerPriceCents < p.regularPriceCents,
                    ).length
                  })`,
                },
                { key: 'favorites', label: `Favorites (${favoriteIds.length})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className="px-4 py-2 text-[11px] uppercase tracking-[0.18em] border transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  style={
                    active
                      ? {
                          backgroundColor: accent.hex,
                          color: accent.textOnAccent,
                          borderColor: accent.hex,
                        }
                      : {
                          borderColor: 'rgba(248,246,243,0.14)',
                          color: '#9CA3AF',
                        }
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="border ks-hairline bg-[#05070F] px-8 py-20 text-center">
            <p className="font-metric text-xs uppercase tracking-[0.24em] text-[#9CA3AF] mb-4">
              {products.length === 0
                ? '0 Silhouettes Released'
                : 'No Silhouettes Match This Selection'}
            </p>
            <h3 className="font-editorial text-3xl md:text-4xl text-[#F8F6F3] mb-4">
              {products.length === 0
                ? 'The studio floor is currently between bespoke drops.'
                : 'Switch filters to inspect available footwear.'}
            </h3>
            <p className="text-sm text-[#9CA3AF] max-w-lg mx-auto mb-8 leading-relaxed">
              {products.length === 0
                ? 'Every silhouette is published directly from the Austin & Kochi last bench once tooling and compound validation conclude.'
                : 'Clear your current filter to view all released editions.'}
            </p>
            <button
              type="button"
              onClick={products.length === 0 ? onExplore3D : () => setFilter('all')}
              className="px-6 py-3 text-[11px] uppercase tracking-[0.2em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors cursor-pointer"
            >
              {products.length === 0 ? 'Inspect 3D Sole Study' : 'Show All Silhouettes'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProducts.map((product) => {
              const hasOffer =
                product.offerPriceCents !== null &&
                product.offerPriceCents < product.regularPriceCents;
              const activePrice = hasOffer ? product.offerPriceCents! : product.regularPriceCents;
              const savingsCents = hasOffer ? product.regularPriceCents - activePrice : 0;
              const discountPct = hasOffer
                ? Math.round((savingsCents / product.regularPriceCents) * 100)
                : 0;
              const isFav = favoriteIds.includes(product.id);
              const defaultSize = product.sizes[0] || 'US 9';

              return (
                <article
                  key={product.id}
                  className="group border ks-hairline bg-[#202023] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div>
                    <div
                      onClick={() => onSelectProduct(product)}
                      className="relative aspect-[4/3] w-full bg-[#05070F] border-b ks-hairline overflow-hidden cursor-pointer"
                    >
                      {product.imageUrl && !brokenImages[product.id] ? (
                        <img
                          src={product.imageUrl}
                          alt={product.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [product.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[#0D1330]/40">
                          <span
                            className="w-8 h-8 rounded-full border border-white/20 mb-3"
                            style={{ backgroundColor: product.hue }}
                          />
                          <span className="text-xs uppercase tracking-[0.2em] text-[#9CA3AF]">
                            {product.title}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(product.id);
                        }}
                        aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
                        className="absolute top-3 right-3 h-10 w-10 flex items-center justify-center bg-[#07070A]/80 border ks-hairline text-[#F8F6F3] hover:bg-[#07070A] transition-colors cursor-pointer"
                      >
                        <Heart
                          className="w-4 h-4"
                          style={isFav ? { fill: accent.hex, color: accent.hex } : undefined}
                        />
                      </button>
                    </div>

                    <div className="p-6">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF] mb-2">
                        <span className="uppercase tracking-[0.16em] truncate">
                          {product.subtitle || product.soleSpec}
                        </span>
                        {product.reviewCount ? (
                          <span className="font-metric inline-flex items-center gap-1 shrink-0 text-[#F8F6F3]">
                            <Star className="w-3 h-3 fill-current" />
                            {product.averageRating} ({product.reviewCount})
                          </span>
                        ) : null}
                      </div>

                      <h3
                        onClick={() => onSelectProduct(product)}
                        className="text-lg font-medium text-[#F8F6F3] mb-2 cursor-pointer hover:underline"
                      >
                        {product.title}
                      </h3>

                      {product.caption && (
                        <p className="text-sm text-[#9CA3AF] line-clamp-2 mb-4 leading-relaxed">
                          {product.caption}
                        </p>
                      )}

                      <div className="flex flex-wrap items-baseline gap-3 pt-2 border-t ks-hairline">
                        <span className="font-metric text-lg text-[#F8F6F3]">
                          {formatMoney(activePrice, currency)}
                        </span>
                        {hasOffer && (
                          <>
                            <span className="font-metric text-xs text-[#9CA3AF] line-through">
                              {formatMoney(product.regularPriceCents, currency)}
                            </span>
                            <span
                              className="font-metric text-[11px] uppercase tracking-[0.14em]"
                              style={{ color: accent.hex }}
                            >
                              Save {formatMoney(savingsCents, currency)} ({discountPct}% off)
                            </span>
                          </>
                        )}
                      </div>
                      {product.offerTag && (
                        <p
                          className="text-[11px] uppercase tracking-[0.18em] mt-1.5"
                          style={{ color: accent.hex }}
                        >
                          {product.offerTag}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 pb-6 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onBuyNow(product, defaultSize)}
                      className="ks-btn-sweep flex-1 py-2.5 px-4 text-[11px] uppercase tracking-[0.18em] font-medium cursor-pointer whitespace-nowrap"
                      style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                    >
                      Buy
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToBag(product, defaultSize)}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      Add to Bag
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
