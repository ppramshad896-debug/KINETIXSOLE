export type AccentColorKey = 'pale-blue' | 'mid-blue' | 'deep-slate-blue' | 'warm-sand';

export interface Product {
  id: string;
  title: string;
  subtitle: string;
  caption: string;
  imageUrl: string;
  galleryUrls: string[];
  sourceUrl: string;
  sourceId: string | null;
  regularPriceCents: number;
  offerPriceCents: number | null;
  offerTag: string;
  sizes: string[];
  hue: string;
  soleSpec: string;
  sellerId: string | null;
  sellerSharePct: number;
  status: 'approved' | 'pending' | 'discarded';
  createdAt: string;
  updatedAt: string;
  reviewCount?: number;
  averageRating?: number;
}

export interface ProductReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface BagItem {
  bagItemId: string;
  size: string;
  quantity: number;
  product: Product;
}

export interface UserSession {
  email: string;
  name: string;
  provider: 'google' | 'email';
  picture: string;
  viewMode: 'customer' | 'workspace';
  workspaceAvailable: boolean;
}

export interface StorefrontConfig {
  accentColor: AccentColorKey;
  heroScrollVh: number;
  heroMediaUrl: string;
  privacyPolicy: string;
  currency: string;
  googleClientId: string;
  gateways: {
    stripeConfigured: boolean;
    stripePublishableKey: string;
    razorpayConfigured: boolean;
    razorpayKeyId: string;
  };
}

export type OrderStatus = 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  postalCode: string;
  items: Array<{
    productId: string;
    title: string;
    size: string;
    quantity: number;
    unitPriceCents: number;
    sellerId: string;
    sellerSharePct: number;
  }>;
  totalCents: number;
  currency: string;
  paymentMethod: 'card' | 'online_upi' | 'cod';
  paymentStatus: 'pending' | 'paid' | 'failed';
  orderStatus: OrderStatus;
  gatewayProvider: string;
  gatewayReference: string;
  utmSource: string;
  createdAt: string;
}

export interface SellerSource {
  id: string;
  name: string;
  feedUrl: string;
  feedType: 'json' | 'csv';
  sellerPayoutAccount: string;
  splitPct: number;
  lastSyncedAt: string | null;
  status: string;
}

export interface SplitLedgerEntry {
  id: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  sellerAccount: string;
  adminAccount: string;
  grossCents: number;
  adminCents: number;
  sellerCents: number;
  settlementMethod: string;
  transferId: string;
  status: string;
  webhookEvent: string;
  createdAt: string;
}

export interface AdCampaign {
  id: string;
  platform: string;
  title: string;
  targetProductId: string | null;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  targetUrl: string;
  clicks: number;
  createdAt: string;
}

export interface WorkspaceOverview {
  products: Product[];
  sources: SellerSource[];
  orders: OrderRecord[];
  ledger: SplitLedgerEntry[];
  webhookLogs: Array<{
    id: string;
    provider: string;
    eventType: string;
    referenceId: string;
    signatureValid: boolean;
    createdAt: string;
  }>;
  campaigns: AdCampaign[];
  analytics: {
    todayOrdersCount: number;
    todayRevenueCents: number;
    totalVisitors: number;
    totalPageViews: number;
    totalExits: number;
    sourceBreakdown: Array<{ source: string; visitors: number; views: number }>;
    recentSessions: Array<{
      session_id: string;
      utm_source: string;
      device_type: string;
      exited: number;
      arrived_at: string;
      last_event_at: string;
      last_path: string;
    }>;
    chartDays: Array<{
      date: string;
      orders: number;
      revenueCents: number;
      visitors: number;
    }>;
  };
  settings: StorefrontConfig & {
    adminPayoutAccount: string;
    defaultSellerSplitPct: number;
  };
}
