import { resolveStorefrontOrigin } from '@core/constants/storefront-origin';

export const MIN_APP_CLIP_ITEMS = 2;
export const MAX_APP_CLIP_ITEMS = 8;
export const DEMO_PIECE_COUNT = 3;
export const DEFAULT_APP_CLIP_BUNDLE_ID = 'com.muvia.app.Clip';
export const NATIVE_VIEWER_SCHEME = 'muvia-ar';

const FALLBACK_HTTPS_ORIGIN = 'https://app.getmuvia.com';

export interface AppClipModelEntry {
  readonly id: string;
  readonly title: string;
  readonly quickLookUrl: string;
}

export interface AppClipLaunchPayload {
  readonly catalog: boolean;
  readonly items: readonly AppClipModelEntry[];
  readonly returnUrl?: string | null;
}

function buildQueryParams(payload: AppClipLaunchPayload, includeReturnUrl: boolean): URLSearchParams | null {
  const params = new URLSearchParams();

  if (payload.catalog) {
    const valid = payload.items
      .filter(item => /^https?:\/\//i.test(item.quickLookUrl))
      .slice(0, MAX_APP_CLIP_ITEMS);
    if (valid.length < MIN_APP_CLIP_ITEMS) return null;
    for (const item of valid) {
      params.append('u', item.quickLookUrl);
      params.append('t', item.title);
    }
  } else {
    params.set('demo', String(DEMO_PIECE_COUNT));
  }

  if (includeReturnUrl && payload.returnUrl && /^https?:\/\//i.test(payload.returnUrl)) {
    params.set('returnUrl', payload.returnUrl);
  }
  return params;
}

/**
 * Builds the `muvia-ar://room?...` deep link used by the Sideloadly-installed
 * RealityKit viewer directly from Safari (including over `ng serve --host 0.0.0.0`).
 */
export function buildNativeViewerUrl(payload: AppClipLaunchPayload): string | null {
  const params = buildQueryParams(payload, true);
  return params ? `${NATIVE_VIEWER_SCHEME}://room?${params.toString()}` : null;
}

/**
 * Builds the canonical HTTPS App Clip invocation URL required by iOS Local Experiences
 * and production App Store Connect Universal Links.
 */
export function buildAppClipInvocationUrl(
  payload: AppClipLaunchPayload,
  location: Pick<Location, 'origin' | 'protocol'> | null,
): string | null {
  const params = buildQueryParams(payload, false);
  if (!params) return null;
  const resolved = resolveStorefrontOrigin(location);
  const httpsOrigin = resolved.startsWith('https://') ? resolved : FALLBACK_HTTPS_ORIGIN;
  return `${httpsOrigin}/ar-clip?${params.toString()}`;
}

/**
 * Formats the Safari Smart App Banner `<meta name="apple-itunes-app">` content value.
 */
export function buildSmartAppBannerContent(
  invocationUrl: string,
  bundleId = DEFAULT_APP_CLIP_BUNDLE_ID,
  appId?: string,
): string {
  const parts = [
    ...(appId ? [`app-id=${appId}`] : []),
    `app-clip-bundle-id=${bundleId}`,
    `app-argument=${invocationUrl}`,
  ];
  return parts.join(', ');
}
