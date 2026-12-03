import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Box,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  KeyRound,
  Layers,
  Megaphone,
  PackageCheck,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import { ACCENT_TOKENS, formatMoney, GARMENT_HUES } from '../config/themeConfig';
import { apiRequest } from '../lib/api';
import type {
  AccentColorKey,
  OrderStatus,
  Product,
  WorkspaceOverview,
} from '../types';
import { Sneaker3DShowcase, type ShowcaseControlState } from './Sneaker3DShowcase';

interface WorkspaceViewProps {
  accentColor: AccentColorKey;
  onRefreshStorefront: () => Promise<void>;
  onSwitchToCustomerView: () => void;
  onLogout: () => void;
}

type WorkspaceTab = 'orders' | 'analytics' | 'catalog' | 'payments' | 'ads' | 'studio';

const ORDER_LANES: Array<{ key: OrderStatus; label: string }> = [
  { key: 'new', label: 'New / Placed' },
  { key: 'confirmed', label: 'Confirmed / Packed' },
  { key: 'shipped', label: 'Shipped / Out for Delivery' },
  { key: 'delivered', label: 'Delivered & Paid' },
  { key: 'cancelled', label: 'Cancelled / Returned' },
];

const AD_PLATFORMS = [
  'Instagram',
  'Facebook',
  'YouTube',
  'Pinterest',
  'X',
  'WhatsApp',
] as const;

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  accentColor,
  onRefreshStorefront,
  onSwitchToCustomerView,
  onLogout,
}) => {
  const [tab, setTab] = useState<WorkspaceTab>('orders');
  const [data, setData] = useState<WorkspaceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Product Form State
  const [pTitle, setPTitle] = useState('');
  const [pSubtitle, setPSubtitle] = useState('');
  const [pCaption, setPCaption] = useState('');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pSourceUrl, setPSourceUrl] = useState('');
  const [pRegularPrice, setPRegularPrice] = useState('');
  const [pOfferPrice, setPOfferPrice] = useState('');
  const [pOfferTag, setPOfferTag] = useState('');
  const [pSizes, setPSizes] = useState('US 7, US 8, US 9, US 10, US 11, US 12');
  const [pHue, setPHue] = useState<string>(GARMENT_HUES[0].hex);
  const [pSoleSpec, setPSoleSpec] = useState('Pebax Dual-Density & Ti-Shank');
  const [pSplitPct, setPSplitPct] = useState('70');

  // Seller Source Form State
  const [sName, setSName] = useState('');
  const [sFeedUrl, setSFeedUrl] = useState('');
  const [sFeedType, setSFeedType] = useState<'json' | 'csv'>('json');
  const [sPayoutAcct, setSPayoutAcct] = useState('');
  const [sSplitPct, setSSplitPct] = useState('70');
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Campaign Form State
  const [cPlatform, setCPlatform] = useState<(typeof AD_PLATFORMS)[number]>('Instagram');
  const [cTitle, setCTitle] = useState('');
  const [cTargetProductId, setCTargetProductId] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Settings & Passcode Form State
  const [setAccent, setSetAccent] = useState<AccentColorKey>(accentColor);
  const [setScrollVh, setSetScrollVh] = useState(135);
  const [setHeroMedia, setSetHeroMedia] = useState('');
  const [setPolicy, setSetPolicy] = useState('');
  const [setAdminAcct, setSetAdminAcct] = useState('');
  const [setDefaultSplit, setSetDefaultSplit] = useState(70);
  const [setCurrency, setSetCurrency] = useState('USD');

  const [curPasscode, setCurPasscode] = useState('');
  const [nextPasscode, setNextPasscode] = useState('');

  // 3D Control Bridge
  const [showcaseState, setShowcaseState] = useState<Partial<ShowcaseControlState>>({
    angleDeg: 32,
    elevationDeg: 18,
    exploded: false,
    speed: 0.5,
    hueHex: GARMENT_HUES[0].hex,
  });

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  const loadWorkspace = async () => {
    setError('');
    try {
      const res = await apiRequest<WorkspaceOverview>('/api/workspace/overview');
      setData(res);
      setSetAccent(res.settings.accentColor);
      setSetScrollVh(res.settings.heroScrollVh);
      setSetHeroMedia(res.settings.heroMediaUrl);
      setSetPolicy(res.settings.privacyPolicy);
      setSetAdminAcct(res.settings.adminPayoutAccount);
      setSetDefaultSplit(res.settings.defaultSellerSplitPct);
      setSetCurrency(res.settings.currency);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  const flashMsg = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Image must be under 3 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/workspace/products', {
        method: 'POST',
        body: JSON.stringify({
          title: pTitle,
          subtitle: pSubtitle,
          caption: pCaption,
          imageUrl: pImageUrl,
          sourceUrl: pSourceUrl,
          regularPrice: Number(pRegularPrice),
          offerPrice: pOfferPrice ? Number(pOfferPrice) : null,
          offerTag: pOfferTag,
          sizes: pSizes.split(',').map((s) => s.trim()).filter(Boolean),
          hue: pHue,
          soleSpec: pSoleSpec,
          sellerSharePct: Number(pSplitPct),
          approveImmediately: true,
        }),
      });
      setPTitle('');
      setPSubtitle('');
      setPCaption('');
      setPImageUrl('');
      setPSourceUrl('');
      setPRegularPrice('');
      setPOfferPrice('');
      setPOfferTag('');
      await Promise.all([loadWorkspace(), onRefreshStorefront()]);
      flashMsg('Silhouette published to customer storefront.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product');
    }
  };

  const handleProductDecision = async (id: string, decision: Product['status']) => {
    setError('');
    try {
      await apiRequest(`/api/workspace/products/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await Promise.all([loadWorkspace(), onRefreshStorefront()]);
      flashMsg(
        decision === 'approved'
          ? 'Silhouette approved for storefront.'
          : 'Silhouette removed from storefront (ഇഷ്ടപ്പെടാത്തത് ഒഴിവാക്കി).',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleAddSellerSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = await apiRequest<{ id: string }>('/api/workspace/seller-sources', {
        method: 'POST',
        body: JSON.stringify({
          name: sName,
          feedUrl: sFeedUrl,
          feedType: sFeedType,
          sellerPayoutAccount: sPayoutAcct,
          splitPct: Number(sSplitPct),
        }),
      });
      setSName('');
      setSFeedUrl('');
      setSPayoutAcct('');
      setSyncingId(created.id);
      const syncRes = await apiRequest<{
        imported: number;
        updated: number;
        skippedDiscarded: number;
      }>(`/api/workspace/seller-sources/${created.id}/sync`, { method: 'POST' });
      setSyncingId(null);
      await loadWorkspace();
      flashMsg(
        `Source connected & synced: ${syncRes.imported} imported, ${syncRes.updated} updated.`,
      );
    } catch (err) {
      setSyncingId(null);
      setError(err instanceof Error ? err.message : 'Unable to connect seller feed');
    }
  };

  const handleSyncSource = async (sourceId: string) => {
    setError('');
    setSyncingId(sourceId);
    try {
      const syncRes = await apiRequest<{
        imported: number;
        updated: number;
        skippedDiscarded: number;
      }>(`/api/workspace/seller-sources/${sourceId}/sync`, { method: 'POST' });
      await loadWorkspace();
      flashMsg(
        `Synced: ${syncRes.imported} new, ${syncRes.updated} updated, ${syncRes.skippedDiscarded} discarded skipped.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncingId(null);
    }
  };

  const handleOrderStatusChange = async (orderId: string, orderStatus: OrderStatus) => {
    setError('');
    try {
      await apiRequest(`/api/workspace/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus }),
      });
      await loadWorkspace();
      flashMsg(
        orderStatus === 'delivered'
          ? 'Order marked Delivered & Paid — settlement ledger updated.'
          : `Order moved to ${orderStatus}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/workspace/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          platform: cPlatform,
          title: cTitle || `${cPlatform} Drop`,
          targetProductId: cTargetProductId || null,
          baseOrigin: window.location.origin,
        }),
      });
      setCTitle('');
      await loadWorkspace();
      flashMsg('Campaign UTM deep link generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create campaign');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/workspace/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          accentColor: setAccent,
          heroScrollVh: setScrollVh,
          heroMediaUrl: setHeroMedia,
          privacyPolicy: setPolicy,
          adminPayoutAccount: setAdminAcct,
          defaultSellerSplitPct: setDefaultSplit,
          currency: setCurrency,
        }),
      });
      await Promise.all([loadWorkspace(), onRefreshStorefront()]);
      flashMsg('Studio theme, policy, and payout settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/workspace/passcode', {
        method: 'POST',
        body: JSON.stringify({ currentPasscode: curPasscode, nextPasscode }),
      });
      setCurPasscode('');
      setNextPasscode('');
      flashMsg('Passcode updated securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update passcode');
    }
  };

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  const openShareIntent = (platform: string, targetUrl: string, title: string) => {
    const encodedUrl = encodeURIComponent(targetUrl);
    const encodedText = encodeURIComponent(`KINETIC SOLE — ${title}`);
    let shareUrl = targetUrl;
    if (platform === 'WhatsApp') shareUrl = `https://wa.me/?text=${encodedText}%20${encodedUrl}`;
    else if (platform === 'X')
      shareUrl = `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`;
    else if (platform === 'Facebook')
      shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    else if (platform === 'Pinterest')
      shareUrl = `https://pinterest.com/pin/create/button/?url=${encodedUrl}&description=${encodedText}`;
    else if (platform === 'Instagram') shareUrl = 'https://www.instagram.com/';
    else if (platform === 'YouTube') shareUrl = 'https://studio.youtube.com/';

    copyText(`intent_${platform}`, targetUrl);
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#07070A] text-[#F8F6F3] flex items-center justify-center">
        <p className="font-metric text-xs uppercase tracking-[0.22em] text-[#9CA3AF]">
          Loading Studio Operations...
        </p>
      </div>
    );
  }

  const maxChartOrders = Math.max(1, ...data.analytics.chartDays.map((d) => d.orders));
  const maxChartVisitors = Math.max(1, ...data.analytics.chartDays.map((d) => d.visitors));

  return (
    <div className="min-h-screen bg-[#07070A] text-[#F8F6F3]">
      {/* Workspace Top Bar */}
      <header className="sticky top-0 z-40 bg-[#07070A] border-b ks-hairline">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="font-editorial text-2xl text-[#F8F6F3] whitespace-nowrap">
              KINETIC SOLE
            </span>
            <span className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
              Studio Operations
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onSwitchToCustomerView}
              className="inline-flex items-center gap-2 px-4 py-2 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              Switch to Customer View
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-[1440px] mx-auto px-6 border-t ks-hairline flex items-center gap-2 overflow-x-auto">
          {(
            [
              { key: 'orders', label: 'Today & Orders', icon: PackageCheck },
              { key: 'analytics', label: 'Traffic & Exits', icon: BarChart3 },
              { key: 'catalog', label: 'Catalog & Sync', icon: Layers },
              { key: 'payments', label: 'Split Ledger', icon: CreditCard },
              { key: 'ads', label: 'Ads & Publicity', icon: Megaphone },
              { key: 'studio', label: '3D & Settings', icon: Settings },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className="inline-flex items-center gap-2 px-4 py-3.5 text-[11px] uppercase tracking-[0.18em] border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  borderColor: active ? accent.hex : 'transparent',
                  color: active ? '#F8F6F3' : '#9CA3AF',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-6 py-8 space-y-8">
        {feedback && (
          <div
            className="px-4 py-3 border text-xs flex items-center justify-between"
            style={{ borderColor: accent.hex, backgroundColor: accent.softRgba }}
          >
            <span>{feedback}</span>
          </div>
        )}
        {error && (
          <div className="px-4 py-3 border border-red-500/60 bg-red-950/30 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* TAB 1: TODAY'S ORDERS, CHARTS & 5 SEPARATE STATUS LANES */}
        {tab === 'orders' && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Today&apos;s Orders
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.analytics.todayOrdersCount}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Today&apos;s Revenue
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {formatMoney(data.analytics.todayRevenueCents, data.settings.currency)}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Total Active Orders
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.orders.filter((o) => o.orderStatus !== 'cancelled').length}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Split Settlements
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">{data.ledger.length}</p>
              </div>
            </div>

            {/* 7-Day Order Velocity Chart */}
            <div className="border ks-hairline bg-[#05070F] p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                    7-Day Order Velocity
                  </p>
                  <h2 className="font-editorial text-2xl text-[#F8F6F3] mt-1">
                    Daily Orders &amp; Revenue
                  </h2>
                </div>
                <span className="font-metric text-xs text-[#9CA3AF]">LIVE DB TELEMETRY</span>
              </div>

              <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4">
                {data.analytics.chartDays.map((day) => {
                  const pct = Math.round((day.orders / maxChartOrders) * 100);
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                      <span className="font-metric text-[11px] text-[#F8F6F3]">{day.orders}</span>
                      <div className="w-full max-w-[44px] bg-[#202023] h-28 flex items-end border ks-hairline">
                        <div
                          className="w-full transition-all duration-300"
                          style={{
                            height: `${Math.max(day.orders > 0 ? 12 : 2, pct)}%`,
                            backgroundColor: day.orders > 0 ? accent.hex : 'rgba(248,246,243,0.1)',
                          }}
                        />
                      </div>
                      <span className="font-metric text-[10px] text-[#9CA3AF]">
                        {day.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 5 Separate Dedicated Status Columns / Lanes */}
            <div>
              <h2 className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-4">
                Order Fulfillment Lanes
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 items-start">
                {ORDER_LANES.map((lane) => {
                  const laneOrders = data.orders.filter((o) => o.orderStatus === lane.key);
                  return (
                    <div key={lane.key} className="border ks-hairline bg-[#05070F] min-h-[260px]">
                      <div className="px-4 py-3 border-b ks-hairline flex items-center justify-between">
                        <span className="text-[11px] uppercase tracking-[0.16em] text-[#F8F6F3]">
                          {lane.label}
                        </span>
                        <span className="font-metric text-xs text-[#9CA3AF]">
                          {laneOrders.length}
                        </span>
                      </div>
                      <div className="p-3 space-y-3">
                        {laneOrders.length === 0 ? (
                          <p className="text-xs text-[#6B7280] py-8 text-center">No orders</p>
                        ) : (
                          laneOrders.map((ord) => (
                            <div
                              key={ord.id}
                              className="border ks-hairline bg-[#07070A] p-3.5 space-y-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-metric text-[#F8F6F3]">
                                  {ord.orderNumber}
                                </span>
                                <span className="font-metric text-[#BADCE4]">
                                  {formatMoney(ord.totalCents, ord.currency)}
                                </span>
                              </div>
                              <p className="text-[#E5E7EB] font-medium">{ord.customerName}</p>
                              <p className="text-[#9CA3AF] truncate">
                                {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus} · via{' '}
                                {ord.utmSource}
                              </p>
                              <div className="pt-2 border-t ks-hairline">
                                <label className="block text-[10px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                                  Move Status
                                </label>
                                <select
                                  value={ord.orderStatus}
                                  onChange={(e) =>
                                    handleOrderStatusChange(ord.id, e.target.value as OrderStatus)
                                  }
                                  className="w-full bg-[#05070F] border ks-hairline px-2 py-1.5 text-xs text-[#F8F6F3]"
                                >
                                  {ORDER_LANES.map((opt) => (
                                    <option key={opt.key} value={opt.key}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: VISITOR & TRAFFIC ANALYTICS CHARTS */}
        {tab === 'analytics' && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Visitors Arrived
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.analytics.totalVisitors}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Page Views
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.analytics.totalPageViews}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Sessions Exited
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.analytics.totalExits}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Traffic Sources
                </p>
                <p className="font-metric text-3xl text-[#F8F6F3] mt-2">
                  {data.analytics.sourceBreakdown.length}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 7-Day Visitor Arrival Chart */}
              <div className="lg:col-span-7 border ks-hairline bg-[#05070F] p-6">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF] mb-1">
                  Arrival Trend
                </p>
                <h3 className="font-editorial text-2xl text-[#F8F6F3] mb-6">
                  Daily Unique Visitors
                </h3>
                <div className="grid grid-cols-7 gap-3 items-end h-44">
                  {data.analytics.chartDays.map((day) => {
                    const pct = Math.round((day.visitors / maxChartVisitors) * 100);
                    return (
                      <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                        <span className="font-metric text-[11px] text-[#F8F6F3]">
                          {day.visitors}
                        </span>
                        <div className="w-full max-w-[40px] bg-[#202023] h-28 flex items-end border ks-hairline">
                          <div
                            className="w-full"
                            style={{
                              height: `${Math.max(day.visitors > 0 ? 12 : 2, pct)}%`,
                              backgroundColor:
                                day.visitors > 0 ? accent.hex : 'rgba(248,246,243,0.1)',
                            }}
                          />
                        </div>
                        <span className="font-metric text-[10px] text-[#9CA3AF]">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* How Visitors Arrived (UTM / Referrer Breakdown) */}
              <div className="lg:col-span-5 border ks-hairline bg-[#05070F] p-6">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF] mb-1">
                  Channel Attribution
                </p>
                <h3 className="font-editorial text-2xl text-[#F8F6F3] mb-6">
                  How Visitors Arrived
                </h3>
                {data.analytics.sourceBreakdown.length === 0 ? (
                  <p className="text-sm text-[#9CA3AF]">
                    No visitor channel events recorded yet.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {data.analytics.sourceBreakdown.map((src) => {
                      const pct = Math.round(
                        (src.visitors / Math.max(1, data.analytics.totalVisitors)) * 100,
                      );
                      return (
                        <div key={src.source} className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="uppercase tracking-[0.14em] text-[#F8F6F3]">
                              {src.source}
                            </span>
                            <span className="font-metric text-[#9CA3AF]">
                              {src.visitors} visitors · {pct}%
                            </span>
                          </div>
                          <div className="h-2 bg-[#202023] w-full">
                            <div
                              className="h-full"
                              style={{ width: `${pct}%`, backgroundColor: accent.hex }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Session Arrival & Exit Table */}
            <div className="border ks-hairline bg-[#05070F] overflow-x-auto">
              <div className="px-6 py-4 border-b ks-hairline">
                <h3 className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Recent Session Arrivals &amp; Exits
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b ks-hairline text-[#9CA3AF] uppercase tracking-[0.16em]">
                  <tr>
                    <th className="px-6 py-3">Session</th>
                    <th className="px-6 py-3">Source</th>
                    <th className="px-6 py-3">Device</th>
                    <th className="px-6 py-3">Path</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Arrived</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(248,246,243,0.1)]">
                  {data.analytics.recentSessions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-[#9CA3AF]">
                        0 sessions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.analytics.recentSessions.map((s) => (
                      <tr key={s.session_id}>
                        <td className="px-6 py-3 font-metric text-[#F8F6F3]">
                          {s.session_id.slice(0, 14)}
                        </td>
                        <td className="px-6 py-3 uppercase">{s.utm_source}</td>
                        <td className="px-6 py-3 uppercase text-[#9CA3AF]">{s.device_type}</td>
                        <td className="px-6 py-3 font-metric text-[#9CA3AF]">{s.last_path}</td>
                        <td className="px-6 py-3">
                          {s.exited ? (
                            <span className="text-[#9CA3AF]">Exited</span>
                          ) : (
                            <span style={{ color: accent.hex }}>Active</span>
                          )}
                        </td>
                        <td className="px-6 py-3 font-metric text-right text-[#9CA3AF]">
                          {s.arrived_at.replace('T', ' ').slice(0, 19)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: CATALOG MANAGEMENT & SELLER AUTO-SYNC */}
        {tab === 'catalog' && (
          <div className="space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Add Product with Offer Price & Photo Upload */}
              <form
                onSubmit={handleAddProduct}
                className="lg:col-span-7 border ks-hairline bg-[#05070F] p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b ks-hairline pb-4">
                  <h2 className="font-editorial text-3xl text-[#F8F6F3]">
                    Add Custom Silhouette
                  </h2>
                  <span className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                    Offer Pricing Supported
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      required
                      value={pTitle}
                      onChange={(e) => setPTitle(e.target.value)}
                      placeholder="KS-01 Basalt Runner"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Subtitle / Series
                    </label>
                    <input
                      type="text"
                      value={pSubtitle}
                      onChange={(e) => setPSubtitle(e.target.value)}
                      placeholder="Austin Atelier Edition"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                    Caption / Engineering Story
                  </label>
                  <textarea
                    rows={2}
                    value={pCaption}
                    onChange={(e) => setPCaption(e.target.value)}
                    placeholder="Milled carbon shank paired with a dual-density outsole..."
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Photo URL or Upload
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={pImageUrl}
                        onChange={(e) => setPImageUrl(e.target.value)}
                        placeholder="https://... or upload"
                        className="flex-1 bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                      />
                      <label className="px-3 py-2 border ks-hairline text-xs inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/5 shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      External Source Link (Optional)
                    </label>
                    <input
                      type="url"
                      value={pSourceUrl}
                      onChange={(e) => setPSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Regular Price ({data.settings.currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={pRegularPrice}
                      onChange={(e) => setPRegularPrice(e.target.value)}
                      placeholder="280"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Offer Price (Optional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={pOfferPrice}
                      onChange={(e) => setPOfferPrice(e.target.value)}
                      placeholder="225"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Offer Label
                    </label>
                    <input
                      type="text"
                      value={pOfferTag}
                      onChange={(e) => setPOfferTag(e.target.value)}
                      placeholder="Launch Window"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Sizes (Comma Separated)
                    </label>
                    <input
                      type="text"
                      value={pSizes}
                      onChange={(e) => setPSizes(e.target.value)}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-xs text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Sole Spec
                    </label>
                    <input
                      type="text"
                      value={pSoleSpec}
                      onChange={(e) => setPSoleSpec(e.target.value)}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-xs text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Seller Split %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={pSplitPct}
                      onChange={(e) => setPSplitPct(e.target.value)}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {GARMENT_HUES.map((h) => (
                    <button
                      key={h.hex}
                      type="button"
                      onClick={() => setPHue(h.hex)}
                      className="px-2.5 py-1 border text-[11px] flex items-center gap-1.5 cursor-pointer"
                      style={{
                        borderColor: pHue === h.hex ? accent.hex : 'rgba(248,246,243,0.14)',
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: h.hex }}
                      />
                      {h.name}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  className="ks-btn-sweep inline-flex items-center gap-2 px-6 py-3 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer"
                  style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Publish Silhouette
                </button>
              </form>

              {/* Connect Live Seller Auto-Sync Source */}
              <div className="lg:col-span-5 border ks-hairline bg-[#05070F] p-6 space-y-6">
                <div className="border-b ks-hairline pb-4">
                  <h2 className="font-editorial text-3xl text-[#F8F6F3]">Seller Feed Auto-Sync</h2>
                  <p className="text-xs text-[#9CA3AF] mt-1">
                    Connect external JSON, Shopify, WooCommerce, or CSV endpoints to auto-import
                    catalog links, images, and pricing for review.
                  </p>
                </div>

                <form onSubmit={handleAddSellerSource} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="Seller Partner Name"
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                  />
                  <input
                    type="url"
                    required
                    value={sFeedUrl}
                    onChange={(e) => setSFeedUrl(e.target.value)}
                    placeholder="https://partner.example.com/products.json"
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={sFeedType}
                      onChange={(e) => setSFeedType(e.target.value as 'json' | 'csv')}
                      className="bg-[#07070A] border ks-hairline px-2 py-2 text-xs text-[#F8F6F3]"
                    >
                      <option value="json">JSON / API</option>
                      <option value="csv">CSV Feed</option>
                    </select>
                    <input
                      type="text"
                      value={sPayoutAcct}
                      onChange={(e) => setSPayoutAcct(e.target.value)}
                      placeholder="acct_... / acc_..."
                      className="bg-[#07070A] border ks-hairline px-2 py-2 font-metric text-xs text-[#F8F6F3]"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={sSplitPct}
                      onChange={(e) => setSSplitPct(e.target.value)}
                      placeholder="Split %"
                      className="bg-[#07070A] border ks-hairline px-2 py-2 font-metric text-xs text-[#F8F6F3]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
                  >
                    Connect &amp; Sync Feed
                  </button>
                </form>

                <div className="space-y-3 pt-2 border-t ks-hairline">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                    Connected Sources ({data.sources.length})
                  </p>
                  {data.sources.map((src) => (
                    <div
                      key={src.id}
                      className="border ks-hairline bg-[#07070A] p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#F8F6F3] truncate">{src.name}</p>
                        <p className="font-metric text-[11px] text-[#9CA3AF] truncate">
                          {src.feedType.toUpperCase()} · {src.splitPct}% seller split
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={syncingId === src.id}
                        onClick={() => handleSyncSource(src.id)}
                        className="px-2.5 py-1.5 border ks-hairline inline-flex items-center gap-1 hover:bg-white/5 cursor-pointer shrink-0"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${syncingId === src.id ? 'animate-spin' : ''}`}
                        />
                        Sync
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Catalog Curation Table (Approve / Remove "ഇഷ്ടപ്പെടാത്തത് ഒഴിവാക്കുക") */}
            <div className="border ks-hairline bg-[#05070F]">
              <div className="px-6 py-4 border-b ks-hairline flex items-center justify-between">
                <h3 className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Catalog Curation &amp; Approval ({data.products.length})
                </h3>
              </div>
              {data.products.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-[#9CA3AF]">
                  0 products in catalog. Add a silhouette above or sync a connected Seller feed.
                </p>
              ) : (
                <div className="divide-y divide-[rgba(248,246,243,0.1)]">
                  {data.products.map((prod) => (
                    <div
                      key={prod.id}
                      className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-16 h-12 bg-[#202023] border ks-hairline shrink-0 overflow-hidden">
                          {prod.imageUrl && (
                            <img
                              src={prod.imageUrl}
                              alt={prod.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F8F6F3] truncate">
                            {prod.title}
                          </p>
                          <p className="font-metric text-xs text-[#9CA3AF]">
                            {formatMoney(prod.regularPriceCents, data.settings.currency)}
                            {prod.offerPriceCents
                              ? ` → Offer ${formatMoney(prod.offerPriceCents, data.settings.currency)}`
                              : ''}{' '}
                            · Status: {prod.status.toUpperCase()}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {prod.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleProductDecision(prod.id, 'approved')}
                            className="px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] cursor-pointer"
                            style={{ backgroundColor: accent.hex, color: accent.textOnAccent }}
                          >
                            Approve to Storefront
                          </button>
                        )}
                        {prod.status !== 'discarded' && (
                          <button
                            type="button"
                            onClick={() => handleProductDecision(prod.id, 'discarded')}
                            className="px-3 py-1.5 text-[11px] border ks-hairline text-red-300 hover:bg-red-950/30 cursor-pointer"
                          >
                            Remove / ഇഷ്ടപ്പെടാത്തത് ഒഴിവാക്കുക
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/workspace/products/${prod.id}`, {
                              method: 'DELETE',
                            });
                            await Promise.all([loadWorkspace(), onRefreshStorefront()]);
                          }}
                          aria-label="Delete permanently"
                          className="p-2 border ks-hairline text-[#9CA3AF] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: PAYMENT SPLIT LEDGER & GATEWAY STATUS */}
        {tab === 'payments' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Stripe Connect
                </p>
                <p className="text-sm font-medium mt-2 text-[#F8F6F3]">
                  {data.settings.gateways.stripeConfigured
                    ? 'Configured (Live Secret Detected)'
                    : 'Awaiting STRIPE_SECRET_KEY in Secrets'}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Razorpay Route
                </p>
                <p className="text-sm font-medium mt-2 text-[#F8F6F3]">
                  {data.settings.gateways.razorpayConfigured
                    ? 'Configured (Live Keys Detected)'
                    : 'Awaiting RAZORPAY_KEY_ID & SECRET'}
                </p>
              </div>
              <div className="border ks-hairline bg-[#05070F] p-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                  Admin Payout Account
                </p>
                <p className="font-metric text-sm mt-2 text-[#F8F6F3] truncate">
                  {data.settings.adminPayoutAccount || 'Configure in Settings tab'}
                </p>
              </div>
            </div>

            <div className="border ks-hairline bg-[#05070F] overflow-x-auto">
              <div className="px-6 py-4 border-b ks-hairline">
                <h2 className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Automated Split Settlement Ledger ({data.ledger.length})
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b ks-hairline text-[#9CA3AF] uppercase tracking-[0.14em]">
                  <tr>
                    <th className="px-6 py-3">Order</th>
                    <th className="px-6 py-3">Method</th>
                    <th className="px-6 py-3">Transfer ID</th>
                    <th className="px-6 py-3 text-right">Gross</th>
                    <th className="px-6 py-3 text-right">Admin Share</th>
                    <th className="px-6 py-3 text-right">Seller Share</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(248,246,243,0.1)]">
                  {data.ledger.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-8 text-center text-[#9CA3AF]">
                        0 split settlements recorded yet. Settlements execute automatically upon
                        Stripe/Razorpay capture or COD delivery confirmation.
                      </td>
                    </tr>
                  ) : (
                    data.ledger.map((l) => (
                      <tr key={l.id}>
                        <td className="px-6 py-3 font-metric text-[#F8F6F3]">{l.orderNumber}</td>
                        <td className="px-6 py-3 uppercase">{l.settlementMethod}</td>
                        <td className="px-6 py-3 font-metric text-[#9CA3AF]">{l.transferId}</td>
                        <td className="px-6 py-3 font-metric text-right">
                          {formatMoney(l.grossCents, data.settings.currency)}
                        </td>
                        <td className="px-6 py-3 font-metric text-right">
                          {formatMoney(l.adminCents, data.settings.currency)}
                        </td>
                        <td className="px-6 py-3 font-metric text-right" style={{ color: accent.hex }}>
                          {formatMoney(l.sellerCents, data.settings.currency)}
                        </td>
                        <td className="px-6 py-3 uppercase">{l.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border ks-hairline bg-[#05070F] overflow-x-auto">
              <div className="px-6 py-4 border-b ks-hairline">
                <h3 className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Payment Gateway Webhook Audit Logs ({data.webhookLogs.length})
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b ks-hairline text-[#9CA3AF] uppercase tracking-[0.14em]">
                  <tr>
                    <th className="px-6 py-3">Provider</th>
                    <th className="px-6 py-3">Event</th>
                    <th className="px-6 py-3">Reference</th>
                    <th className="px-6 py-3">Signature</th>
                    <th className="px-6 py-3 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(248,246,243,0.1)]">
                  {data.webhookLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-6 text-center text-[#9CA3AF]">
                        No webhook deliveries received yet.
                      </td>
                    </tr>
                  ) : (
                    data.webhookLogs.map((w) => (
                      <tr key={w.id}>
                        <td className="px-6 py-3 uppercase">{w.provider}</td>
                        <td className="px-6 py-3 font-metric">{w.eventType}</td>
                        <td className="px-6 py-3 font-metric text-[#9CA3AF]">{w.referenceId}</td>
                        <td className="px-6 py-3">{w.signatureValid ? 'Verified' : 'Invalid'}</td>
                        <td className="px-6 py-3 font-metric text-right text-[#9CA3AF]">
                          {w.createdAt.slice(0, 19)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: QUICK ADS LAUNCHER & SOCIAL MEDIA PUBLICITY HUB */}
        {tab === 'ads' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleCreateCampaign}
              className="lg:col-span-5 border ks-hairline bg-[#05070F] p-6 space-y-4 self-start"
            >
              <h2 className="font-editorial text-3xl text-[#F8F6F3]">
                Quick Ads &amp; Social Launcher
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Generate tracked UTM links pointing straight to the storefront or a specific
                silhouette, then launch to any platform in one tap.
              </p>

              <div>
                <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1.5">
                  Platform
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {AD_PLATFORMS.map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => setCPlatform(plat)}
                      className="py-2 text-xs border transition-colors cursor-pointer"
                      style={
                        cPlatform === plat
                          ? {
                              backgroundColor: accent.hex,
                              color: accent.textOnAccent,
                              borderColor: accent.hex,
                            }
                          : { borderColor: 'rgba(248,246,243,0.14)', color: '#E5E7EB' }
                      }
                    >
                      {plat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                  Campaign Title
                </label>
                <input
                  type="text"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder={`${cPlatform} Drop Spotlight`}
                  className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                  Deep-Link Target Silhouette
                </label>
                <select
                  value={cTargetProductId}
                  onChange={(e) => setCTargetProductId(e.target.value)}
                  className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                >
                  <option value="">Main Storefront Landing</option>
                  {data.products
                    .filter((p) => p.status === 'approved')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </div>

              <button
                type="submit"
                className="ks-btn-sweep w-full py-3 text-[11px] uppercase tracking-[0.2em] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
              >
                Generate Deep Link
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="lg:col-span-7 border ks-hairline bg-[#05070F] p-6 space-y-4">
              <h3 className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                Active Campaign Links ({data.campaigns.length})
              </h3>
              {data.campaigns.length === 0 ? (
                <p className="text-sm text-[#9CA3AF] py-8 text-center">
                  No campaigns created yet. Generate your first one-tap deep link on the left.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.campaigns.map((camp) => (
                    <div
                      key={camp.id}
                      className="border ks-hairline bg-[#07070A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs mb-1">
                          <span className="uppercase tracking-[0.16em]" style={{ color: accent.hex }}>
                            {camp.platform}
                          </span>
                          <span className="text-[#9CA3AF]">·</span>
                          <span className="font-medium text-[#F8F6F3]">{camp.title}</span>
                          <span className="text-[#9CA3AF]">·</span>
                          <span className="font-metric text-[#E5E7EB]">{camp.clicks} clicks</span>
                        </div>
                        <p className="font-metric text-[11px] text-[#9CA3AF] truncate">
                          {camp.targetUrl}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText(camp.id, camp.targetUrl)}
                          className="px-3 py-1.5 text-xs border ks-hairline inline-flex items-center gap-1.5 hover:bg-white/5 cursor-pointer"
                        >
                          {copiedId === camp.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === camp.id ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openShareIntent(camp.platform, camp.targetUrl, camp.title)
                          }
                          className="px-3 py-1.5 text-xs border ks-hairline inline-flex items-center gap-1.5 hover:bg-white/5 cursor-pointer"
                          style={{ borderColor: accent.hex, color: accent.hex }}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Launch
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: 3D SHOWCASE CONTROL, THEME TUNING, PRIVACY & PASSCODE */}
        {tab === 'studio' && (
          <div className="space-y-10">
            <div className="border ks-hairline bg-[#05070F] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b ks-hairline pb-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
                    Interactive 3D Controls
                  </p>
                  <h2 className="font-editorial text-3xl text-[#F8F6F3]">
                    3D Footwear &amp; Motion Studio
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setShowcaseState((prev) => ({
                        ...prev,
                        exploded: !prev.exploded,
                      }))
                    }
                    className="px-3.5 py-2 text-xs border ks-hairline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Box className="w-3.5 h-3.5" />
                    Toggle Exploded Chassis
                  </button>
                </div>
              </div>
              <Sneaker3DShowcase
                accentColor={setAccent}
                externalState={showcaseState}
                onStateChange={setShowcaseState}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 border ks-hairline bg-[#05070F] p-6 space-y-5"
              >
                <h3 className="font-editorial text-3xl text-[#F8F6F3]">
                  Document Props, Payouts &amp; Policy
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1.5">
                      Accent Color Token
                    </label>
                    <select
                      value={setAccent}
                      onChange={(e) => setSetAccent(e.target.value as AccentColorKey)}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    >
                      <option value="pale-blue">Pale Blue (#BADCE4)</option>
                      <option value="mid-blue">Mid Blue (#677284)</option>
                      <option value="deep-slate-blue">Deep Slate Blue (#222845)</option>
                      <option value="warm-sand">Warm Sand (#F5EBD5)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1.5">
                      Hero Screen Scroll Depth (80–260 vh)
                    </label>
                    <input
                      type="number"
                      min={80}
                      max={260}
                      value={setScrollVh}
                      onChange={(e) => setSetScrollVh(Number(e.target.value))}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                    Hero Replaceable Media URL (Image or MP4 Video, blank for studio default)
                  </label>
                  <input
                    type="text"
                    value={setHeroMedia}
                    onChange={(e) => setSetHeroMedia(e.target.value)}
                    placeholder="https://.../hero-loop.mp4"
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Admin Payout Account ID
                    </label>
                    <input
                      type="text"
                      value={setAdminAcct}
                      onChange={(e) => setSetAdminAcct(e.target.value)}
                      placeholder="acct_... / primary_bank"
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-xs text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Default Seller Split %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={setDefaultSplit}
                      onChange={(e) => setSetDefaultSplit(Number(e.target.value))}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                      Storefront Currency
                    </label>
                    <select
                      value={setCurrency}
                      onChange={(e) => setSetCurrency(e.target.value)}
                      className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-sm text-[#F8F6F3]"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="INR">INR (₹)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                    Storefront Privacy &amp; Policy Copy
                  </label>
                  <textarea
                    rows={6}
                    value={setPolicy}
                    onChange={(e) => setSetPolicy(e.target.value)}
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 text-xs text-[#F8F6F3] leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  className="ks-btn-sweep px-6 py-3 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer"
                  style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                >
                  Save Studio Configuration
                </button>
              </form>

              <form
                onSubmit={handleChangePasscode}
                className="lg:col-span-5 border ks-hairline bg-[#05070F] p-6 space-y-4 self-start"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4" style={{ color: accent.hex }} />
                  <h3 className="font-editorial text-3xl text-[#F8F6F3]">Change Passcode</h3>
                </div>
                <p className="text-xs text-[#9CA3AF]">
                  Passcodes are hashed with scrypt on the backend. Changing the passcode updates
                  access for the authorized studio accounts immediately.
                </p>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                    Current Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={curPasscode}
                    onChange={(e) => setCurPasscode(e.target.value)}
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mb-1">
                    New Passcode (4+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={nextPasscode}
                    onChange={(e) => setNextPasscode(e.target.value)}
                    className="w-full bg-[#07070A] border ks-hairline px-3 py-2 font-metric text-sm text-[#F8F6F3]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
                >
                  Update Passcode
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
