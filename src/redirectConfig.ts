import { Dimensions, Linking } from 'react-native';
import {
  isDarkAppearance,
  type BachsAppearance,
  type BachsRedirectSheetHeaderState,
  type BachsRedirectSheetStyle,
} from './appearance';
import {
  extractIntentFallbackUrl,
  intentToAppUrl,
  isBachsReturnPath,
  isReturnDestination,
  isUnsafeUrlScheme,
} from './protocol';

export type { BachsRedirectSheetHeaderState, BachsRedirectSheetStyle };

export type ResolvedRedirectSheetConfig = {
  bg: string;
  headerBg: string;
  fg: string;
  muted: string;
  accent: string;
  divider: string;
  pillBg: string;
  radius: number;
  sheetHeight: number;
  title: string;
  showDragHandle: boolean;
};

export function resolveRedirectSheetConfig(
  appearance?: BachsAppearance,
  style?: BachsRedirectSheetStyle,
): ResolvedRedirectSheetConfig {
  const isDark = isDarkAppearance(appearance);
  const bg =
    style?.backgroundColor ??
    appearance?.variables?.colorBackground ??
    (isDark ? '#181818' : '#FFFFFF');
  const headerBg = style?.headerColor ?? bg;
  const fg =
    style?.textColor ?? appearance?.variables?.colorText ?? (isDark ? '#EDEDED' : '#141414');
  const muted =
    style?.mutedTextColor ??
    appearance?.variables?.colorTextSecondary ??
    (isDark ? '#9CA3AF' : '#6B7280');
  const accent =
    style?.accentColor ?? appearance?.variables?.colorPrimary ?? (isDark ? '#5B73FF' : '#2F4BF5');
  const divider = style?.borderColor ?? (isDark ? '#2B2B2B' : '#EAEAEA');
  const pillBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.045)';
  const radius = style?.borderRadius ?? 22;
  const fraction = Math.min(0.96, Math.max(0.5, style?.heightFraction ?? 0.9));
  const sheetHeight = Math.round(Dimensions.get('window').height * fraction);
  const title = style?.title?.trim() || 'Secure checkout';
  const showDragHandle = style?.showDragHandle ?? true;

  return {
    bg,
    headerBg,
    fg,
    muted,
    accent,
    divider,
    pillBg,
    radius,
    sheetHeight,
    title,
    showDragHandle,
  };
}

export function isHttpUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://');
}

export type RedirectUrlClassification =
  | 'invalid'
  | 'external'
  | 'bachs_return'
  | 'return_destination'
  | 'allow';

export function classifyRedirectUrl(
  targetUrl: string,
  returnUrlPrefix?: string,
): RedirectUrlClassification {
  if (!targetUrl) return 'invalid';
  if (!isHttpUrl(targetUrl)) return 'external';
  if (isBachsReturnPath(targetUrl)) return 'bachs_return';
  if (isReturnDestination(targetUrl, returnUrlPrefix)) return 'return_destination';
  return 'allow';
}

export function isFailedReturnUrl(url: string | undefined, returnUrlPrefix?: string): boolean {
  return Boolean(url && (isBachsReturnPath(url) || isReturnDestination(url, returnUrlPrefix)));
}

/**
 * Hands custom schemes (`opay://`, `intent://`) to the OS via `Linking.openURL`.
 * Falls back to `browser_fallback_url` inside Android `intent://` URIs when the
 * target app is unavailable.
 */
export async function openExternalRedirectUrl(
  rawUrl: string,
  callbacks: {
    onLaunched: () => void;
    onLaunchFailed: () => void;
    onFallbackUrl: (fallbackUrl: string) => void;
  },
): Promise<void> {
  const appUrl = intentToAppUrl(rawUrl);
  if (isUnsafeUrlScheme(appUrl)) return;
  // Do not ask canOpenURL first: Android answers "no" for an installed app
  // unless the merchant lists it in their manifest. openURL needs no listing.
  try {
    callbacks.onLaunched();
    await Linking.openURL(appUrl);
    return;
  } catch {
    callbacks.onLaunchFailed();
  }
  const fallback = extractIntentFallbackUrl(rawUrl);
  if (fallback) {
    callbacks.onFallbackUrl(fallback);
  }
}
