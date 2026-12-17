import type { ReactNode } from 'react';

export type BachsLayout = 'accordion' | 'tabs';

export type BachsVerificationLayout = 'expand' | 'replace';

export type BachsTheme = 'bachs' | 'night' | 'flat';

export type BachsFont = {
  cssSrc?: string;
  family?: string;
  src?: string;
  weight?: string;
  style?: string;
  display?: string;
};

/**
 * Styling passed to Bachs Elements (`theme`, CSS `variables`, selector `rules`,
 * and optional web `fonts`). Matches the Web Elements and `bachs_flutter` schema.
 */
export type BachsAppearance = {
  theme?: BachsTheme;
  labels?: 'above' | 'floating';
  inputs?: 'spaced' | 'condensed';
  variables?: Record<string, string>;
  rules?: Record<string, Record<string, string>>;
  fonts?: BachsFont[];
};

export type BachsRedirectSheetHeaderState = {
  loading: boolean;
  canGoBack: boolean;
  onClose: () => void;
  onGoBack: () => void;
};

/**
 * Customizes the look and chrome of `BachsRedirectSheet` (used for OPay,
 * bank 3DS redirects, and other external verification URLs).
 *
 * Any omitted color automatically inherits from the active `BachsAppearance`.
 */
export type BachsRedirectSheetStyle = {
  /** Header label. Defaults to `"Secure checkout"`. Raw provider URLs are never shown. */
  title?: string;
  backgroundColor?: string;
  headerColor?: string;
  textColor?: string;
  mutedTextColor?: string;
  accentColor?: string;
  borderColor?: string;
  borderRadius?: number;
  heightFraction?: number;
  showDragHandle?: boolean;
  headerBuilder?: (state: BachsRedirectSheetHeaderState) => ReactNode;
};

export function isDarkAppearance(appearance?: BachsAppearance): boolean {
  return appearance?.theme === 'night';
}

export function isEmptyAppearance(appearance?: BachsAppearance): boolean {
  if (!appearance) return true;
  return (
    !appearance.theme &&
    !appearance.labels &&
    !appearance.inputs &&
    (!appearance.variables || Object.keys(appearance.variables).length === 0) &&
    (!appearance.rules || Object.keys(appearance.rules).length === 0)
  );
}

export function toAppearancePayload(appearance?: BachsAppearance): Record<string, unknown> | undefined {
  if (!appearance || isEmptyAppearance(appearance)) return undefined;
  return {
    ...(appearance.theme ? { theme: appearance.theme } : {}),
    ...(appearance.labels ? { labels: appearance.labels } : {}),
    ...(appearance.inputs ? { inputs: appearance.inputs } : {}),
    ...(appearance.variables && Object.keys(appearance.variables).length > 0
      ? { variables: appearance.variables }
      : {}),
    ...(appearance.rules && Object.keys(appearance.rules).length > 0 ? { rules: appearance.rules } : {}),
  };
}

/**
 * Returns `#FFFFFF` or `#141414` for legible text on top of a hex background.
 */
export function contrastForeground(hexColor: string): string {
  const clean = hexColor.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.length === 8
        ? clean.slice(0, 6)
        : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#FFFFFF';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.56 ? '#141414' : '#FFFFFF';
}
