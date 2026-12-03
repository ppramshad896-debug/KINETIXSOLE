// In-memory auth bearer token (never stored in localStorage/sessionStorage)
let memoryBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryBearerToken = token;
}

// Anonymous visitor session ID (non-sensitive identifier for bag, favorites & traffic telemetry)
const SESSION_KEY_STORAGE = 'ks_visitor_sid_v1';
export function getVisitorSessionId(): string {
  try {
    let sid = window.sessionStorage.getItem(SESSION_KEY_STORAGE);
    if (!sid) {
      sid = `vs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(SESSION_KEY_STORAGE, sid);
    }
    return sid;
  } catch {
    return `vs_${Date.now().toString(36)}`;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Session-Id', getVisitorSessionId());
  headers.set('X-Requested-With', 'KineticSoleSPA');
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      (parsed as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return parsed as T;
}

export function trackAnalyticsEvent(payload: {
  eventType: 'page_view' | 'page_exit' | 'product_view' | 'ad_click';
  path?: string;
  productId?: string | null;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}) {
  const params = new URLSearchParams(window.location.search);
  const utmSource =
    payload.utmSource ||
    params.get('utm_source') ||
    params.get('ref') ||
    (document.referrer ? (() => {
      try {
        const host = new URL(document.referrer).hostname.toLowerCase();
        if (host.includes('instagram')) return 'instagram';
        if (host.includes('pinterest')) return 'pinterest';
        if (host.includes('facebook') || host.includes('fb.')) return 'facebook';
        if (host.includes('youtube')) return 'youtube';
        if (host.includes('t.co') || host.includes('twitter') || host.includes('x.com')) return 'x';
        return host;
      } catch {
        return 'referral';
      }
    })() : 'direct');

  const body = JSON.stringify({
    sessionId: getVisitorSessionId(),
    eventType: payload.eventType,
    path: payload.path || window.location.pathname,
    productId: payload.productId || null,
    utmSource,
    utmMedium: payload.utmMedium || params.get('utm_medium') || '',
    utmCampaign: payload.utmCampaign || params.get('utm_campaign') || '',
    referrer: document.referrer || '',
    deviceType: window.innerWidth < 768 ? 'mobile' : 'desktop',
  });

  if (payload.eventType === 'page_exit' && navigator.sendBeacon) {
    navigator.sendBeacon('/api/analytics/event', body);
    return;
  }

  fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: payload.eventType === 'page_exit',
  }).catch(() => {});
}
