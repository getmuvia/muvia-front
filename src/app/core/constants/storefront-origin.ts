const PUBLIC_STOREFRONT_ORIGIN = 'https://app.getmuvia.com';
const PRODUCTION_HOSTING_ORIGINS = new Set([
  'https://getmuvia-app.web.app',
  'https://getmuvia-app.firebaseapp.com',
]);

/** Canonicalize the live Hosting aliases and keep links in their preview or local environment. */
export function resolveStorefrontOrigin(location: Pick<Location, 'origin' | 'protocol'> | null): string {
  if (!location || (location.protocol !== 'http:' && location.protocol !== 'https:')) {
    return PUBLIC_STOREFRONT_ORIGIN;
  }
  return PRODUCTION_HOSTING_ORIGINS.has(location.origin) ? PUBLIC_STOREFRONT_ORIGIN : location.origin;
}
