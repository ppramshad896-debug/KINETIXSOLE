import React, { useCallback, useEffect, useState } from 'react';
import { Download, ShoppingBag, User } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { BagAndCheckoutDrawer } from './components/BagAndCheckoutDrawer';
import { CatalogSection } from './components/CatalogSection';
import { EditorialFooter } from './components/EditorialFooter';
import { InstallSheet } from './components/InstallSheet';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ScrollHero } from './components/ScrollHero';
import { Sneaker3DShowcase } from './components/Sneaker3DShowcase';
import { StudioSection } from './components/StudioSection';
import { WorkspaceView } from './components/WorkspaceView';
import { ACCENT_TOKENS, DEFAULT_DOCUMENT_PROPS } from './config/themeConfig';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { apiRequest, setAuthToken, trackAnalyticsEvent } from './lib/api';
import type { BagItem, Product, StorefrontConfig, UserSession } from './types';

const INITIAL_CONFIG: StorefrontConfig = {
  accentColor: DEFAULT_DOCUMENT_PROPS.accentColor,
  heroScrollVh: DEFAULT_DOCUMENT_PROPS.heroScreenScrollVh,
  heroMediaUrl: '',
  privacyPolicy: '',
  currency: 'USD',
  googleClientId: '',googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  gateways: {
    stripeConfigured: false,
    stripePublishableKey: '',
    razorpayConfigured: false,
    razorpayKeyId: '',
  },
};

export default function App() {
  const [config, setConfig] = useState<StorefrontConfig>(INITIAL_CONFIG);
  const [products, setProducts] = useState<Product[]>([]);
  const [bagItems, setBagItems] = useState<BagItem[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [session, setSession] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [bagDrawerOpen, setBagDrawerOpen] = useState(false);
  const [bagInitialView, setBagInitialView] = useState<'bag' | 'checkout' | 'track'>('bag');

  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();

  const accent = ACCENT_TOKENS[config.accentColor] || ACCENT_TOKENS['pale-blue'];

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ks-accent', accent.hex);
    root.style.setProperty('--ks-accent-soft', accent.softRgba);
    root.style.setProperty('--ks-accent-glow', accent.glowRgba);
    root.style.setProperty('--ks-accent-contrast', accent.textOnAccent);
  }, [accent]);

  const loadStorefront = useCallback(async () => {
    try {
      const [boot, bag, favs] = await Promise.all([
        apiRequest<{
          config: StorefrontConfig;
          products: Product[];
          session: UserSession | null;
        }>('/api/storefront/bootstrap'),
        apiRequest<{ items: BagItem[] }>('/api/bag'),
        apiRequest<{ productIds: string[] }>('/api/favorites'),
      ]);
      setConfig(boot.config);
      setProducts(boot.products);
      setSession(boot.session);
      setBagItems(bag.items);
      setFavoriteIds(favs.productIds);

      // Deep-link handling (?product=<id>) from Instagram / QR / Ads
      const deepProductId = new URLSearchParams(window.location.search).get('product');
      if (deepProductId) {
        const match = boot.products.find((p) => p.id === deepProductId);
        if (match) setSelectedProduct(match);
      }
    } catch {
      // Keep graceful UI if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront();
    trackAnalyticsEvent({ eventType: 'page_view' });

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        trackAnalyticsEvent({ eventType: 'page_exit' });
      }
    };
    window.addEventListener('pagehide', onVisibilityOrHide);
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    return () => {
      window.removeEventListener('pagehide', onVisibilityOrHide);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
    };
  }, [loadStorefront]);

  const handleAddToBag = async (product: Product, size: string) => {
    await apiRequest('/api/bag', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id, size, quantity: 1 }),
    });
    const bag = await apiRequest<{ items: BagItem[] }>('/api/bag');
    setBagItems(bag.items);
    setBagInitialView('bag');
    setBagDrawerOpen(true);
  };

  const handleBuyNow = async (product: Product, size: string) => {
    await apiRequest('/api/bag', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id, size, quantity: 1 }),
    });
    const bag = await apiRequest<{ items: BagItem[] }>('/api/bag');
    setBagItems(bag.items);
    setSelectedProduct(null);
    setBagInitialView('checkout');
    setBagDrawerOpen(true);
  };

  const handleToggleFavorite = async (productId: string) => {
    const res = await apiRequest<{ favorited: boolean }>('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    });
    setFavoriteIds((prev) =>
      res.favorited ? Array.from(new Set([...prev, productId])) : prev.filter((id) => id !== productId),
    );
  };

  const handleUpdateBagQty = async (bagItemId: string, quantity: number) => {
    await apiRequest(`/api/bag/${bagItemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    const bag = await apiRequest<{ items: BagItem[] }>('/api/bag');
    setBagItems(bag.items);
  };

  const handleRemoveBagItem = async (bagItemId: string) => {
    await apiRequest(`/api/bag/${bagItemId}`, { method: 'DELETE' });
    const bag = await apiRequest<{ items: BagItem[] }>('/api/bag');
    setBagItems(bag.items);
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
    setSession(null);
    setAccountModalOpen(false);
    await loadStorefront();
  };

  const handleSwitchView = async (viewMode: 'customer' | 'workspace') => {
    const res = await apiRequest<{ token: string; viewMode: 'customer' | 'workspace' }>(
      '/api/auth/switch-view',
      {
        method: 'POST',
        body: JSON.stringify({ viewMode }),
      },
    );
    setAuthToken(res.token);
    setSession((prev) => (prev ? { ...prev, viewMode: res.viewMode } : null));
  };

  const scrollToId = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  // Protected Studio Operations View (strictly server-verified operator only)
  if (session?.workspaceAvailable && session.viewMode === 'workspace') {
    return (
      <WorkspaceView
        accentColor={config.accentColor}
        onRefreshStorefront={loadStorefront}
        onSwitchToCustomerView={() => handleSwitchView('customer')}
        onLogout={handleLogout}
      />
    );
  }

  const totalBagCount = bagItems.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="min-h-screen bg-[#07070A] text-[#F8F6F3]">
      {/* Fixed Minimal 3-Zone Top Bar (Zero "Admin" trace on customer UI) */}
      <header className="fixed top-0 inset-x-0 z-40 bg-[#07070A]/85 border-b ks-hairline">
        <div className="max-w-[1440px] mx-auto px-6 md:px-14 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-editorial text-2xl text-[#F8F6F3] whitespace-nowrap shrink-0"
          >
            KINETIC SOLE
          </a>

          <nav className="hidden md:flex items-center gap-6 text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
            <button
              type="button"
              onClick={() => scrollToId('silhouettes')}
              className="hover:text-[#F8F6F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Silhouettes
            </button>
            <button
              type="button"
              onClick={() => scrollToId('motion-3d')}
              className="hover:text-[#F8F6F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              3D Study
            </button>
            <button
              type="button"
              onClick={() => scrollToId('studio')}
              className="hover:text-[#F8F6F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => scrollToId('privacy')}
              className="hover:text-[#F8F6F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => {
                setBagInitialView('track');
                setBagDrawerOpen(true);
              }}
              className="hover:text-[#F8F6F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Orders
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {!pwa.isInstalled && (
              <button
                type="button"
                onClick={pwa.triggerInstall}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[11px] uppercase tracking-[0.16em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" style={{ color: accent.hex }} />
                Install
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setBagInitialView('bag');
                setBagDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[11px] uppercase tracking-[0.16em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="font-metric">{totalBagCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] uppercase tracking-[0.16em] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
            >
              <User className="w-3.5 h-3.5" />
              {session ? session.name.split(' ')[0] : 'Sign In'}
            </button>
          </div>
        </div>

        {/* Dedicated Account & Install Banner when signed in via Google */}
        {session && (
          <div className="border-t ks-hairline bg-[#05070F] px-6 md:px-14 py-2 flex items-center justify-between gap-4 text-xs">
            <span className="text-[#9CA3AF] truncate">
              Signed in as <span className="text-[#F8F6F3]">{session.email}</span>
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {!pwa.isInstalled && (
                <button
                  type="button"
                  onClick={pwa.triggerInstall}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] uppercase tracking-[0.16em] font-medium cursor-pointer"
                  style={{ backgroundColor: accent.hex, color: accent.textOnAccent }}
                >
                  <Download className="w-3 h-3" />
                  Install App
                </button>
              )}
              {session.workspaceAvailable && (
                <button
                  type="button"
                  onClick={() => handleSwitchView('workspace')}
                  className="px-3 py-1 text-[11px] uppercase tracking-[0.16em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
                >
                  Open Studio Workspace
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="top">
        <ScrollHero
          accentColor={config.accentColor}
          heroScrollVh={config.heroScrollVh}
          heroMediaUrl={config.heroMediaUrl}
          onShopClick={() => scrollToId('silhouettes')}
          onStudioClick={() => scrollToId('studio')}
        />

        <CatalogSection
          accentColor={config.accentColor}
          currency={config.currency}
          products={products}
          favoriteIds={favoriteIds}
          onSelectProduct={setSelectedProduct}
          onAddToBag={handleAddToBag}
          onBuyNow={handleBuyNow}
          onToggleFavorite={handleToggleFavorite}
          onExplore3D={() => scrollToId('motion-3d')}
        />

        <Sneaker3DShowcase accentColor={config.accentColor} />

        <StudioSection
          accentColor={config.accentColor}
          onStartBuild={() => scrollToId('motion-3d')}
        />

        <EditorialFooter
          accentColor={config.accentColor}
          privacyPolicy={config.privacyPolicy}
        />
      </main>

      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 border ks-hairline bg-[#07070A] px-4 py-2 text-xs text-[#F5EBD5]">
          Offline mode — cached silhouettes available
        </div>
      )}

      {loading && (
        <div className="sr-only" aria-live="polite">
          Loading storefront
        </div>
      )}

      <ProductDetailModal
        product={selectedProduct}
        accentColor={config.accentColor}
        currency={config.currency}
        isFavorite={selectedProduct ? favoriteIds.includes(selectedProduct.id) : false}
        session={session}
        onClose={() => setSelectedProduct(null)}
        onAddToBag={handleAddToBag}
        onBuyNow={handleBuyNow}
        onToggleFavorite={handleToggleFavorite}
        onRequireAuth={() => setAccountModalOpen(true)}
      />

      <AccountModal
        isOpen={accountModalOpen}
        accentColor={config.accentColor}
        googleClientId={config.googleClientId}
        session={session}
        onClose={() => setAccountModalOpen(false)}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setAccountModalOpen(false);
          loadStorefront();
        }}
        onLogout={handleLogout}
        onInstallClick={pwa.triggerInstall}
        isInstalled={pwa.isInstalled}
      />

      <BagAndCheckoutDrawer
        isOpen={bagDrawerOpen}
        initialView={bagInitialView}
        accentColor={config.accentColor}
        config={config}
        bagItems={bagItems}
        session={session}
        onClose={() => setBagDrawerOpen(false)}
        onUpdateQty={handleUpdateBagQty}
        onRemoveItem={handleRemoveBagItem}
        onOrderComplete={() => {
          loadStorefront();
        }}
      />

      <InstallSheet
        isOpen={pwa.showGuideSheet}
        isIOS={pwa.isIOS}
        isInAppBrowser={pwa.isInAppBrowser}
        accentColor={config.accentColor}
        onClose={() => pwa.setShowGuideSheet(false)}
      />
    </div>
  );
}
