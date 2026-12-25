export const BACHS_MOBILE_PROTOCOL = 'bachs:mobile:v1' as const;

export type BridgeMessage = Record<string, unknown> & {
  protocol: typeof BACHS_MOBILE_PROTOCOL;
  type: string;
};

const BACHS_RETURN_PATH_RE = /(?:^|\/v1\/public)\/checkouts\/[^/]+\/charges\/[^/]+\/return\/?$/;

/**
 * True when `url` is Bachs' server-side return endpoint that records buyer
 * return before redirecting to the merchant's `success_url`.
 */
export function isBachsReturnPath(url: string): boolean {
  try {
    const parsed = new URL(url);
    return BACHS_RETURN_PATH_RE.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * True when `url` is the post-return destination carrying Bachs' return query
 * parameters (`checkout_id` and `redirect_status`) or matching `returnUrlPrefix`.
 */
export function isReturnDestination(url: string, returnUrlPrefix?: string): boolean {
  const prefix = returnUrlPrefix?.trim();
  if (prefix && url.startsWith(prefix)) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.searchParams.has('checkout_id') && parsed.searchParams.has('redirect_status');
  } catch {
    return false;
  }
}

/**
 * Extracts `browser_fallback_url` from an Android `intent://` URI when present.
 */
export function extractIntentFallbackUrl(rawUrl: string): string | null {
  const match = rawUrl.match(/S\.browser_fallback_url=([^;]+)/);
  if (!match?.[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]);
    const parsed = new URL(decoded);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Turns an Android `intent://pay#Intent;scheme=opay;...;end` link into the
 * `opay://pay` link it stands for. React Native cannot open `intent://` links.
 */
export function intentToAppUrl(rawUrl: string): string {
  const match = rawUrl.match(/^intent:(\/\/.*?)#Intent;(.*)$/i);
  const scheme = match?.[2]?.match(/(?:^|;)scheme=([a-z][a-z0-9+.-]*)(?:;|$)/i)?.[1];
  return match && scheme ? `${scheme}:${match[1]}` : rawUrl;
}

export function isUnsafeUrlScheme(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith('javascript:') || lower.startsWith('file:') || lower.startsWith('data:');
}

export function parseBridgeMessage(raw: string): BridgeMessage | null {
  try {
    const decoded = JSON.parse(raw) as unknown;
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      (decoded as { protocol?: unknown }).protocol === BACHS_MOBILE_PROTOCOL &&
      typeof (decoded as { type?: unknown }).type === 'string'
    ) {
      return decoded as BridgeMessage;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildReceiveScript(message: Record<string, unknown>): string {
  const encoded = JSON.stringify({ protocol: BACHS_MOBILE_PROTOCOL, ...message });
  return `window.__bachsReceive && window.__bachsReceive(${encoded}); true;`;
}
