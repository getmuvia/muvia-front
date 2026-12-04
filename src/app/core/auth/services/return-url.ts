import { type UrlSerializer, type UrlTree } from '@angular/router';
import { uuidPathSegment } from '@core/constants/resource-path';

const SHOP_DESTINATIONS = new Set([
  '/', '/home', '/products', '/products/measure', '/location', '/quotations',
  '/virtual-staging', '/virtual-staging/result',
]);
const SELLER_DESTINATIONS = new Set([
  '/seller', '/seller/profile', '/seller/products/create', '/seller/quotations',
]);

export function returnDestination(
  url: string | null,
  serializer: UrlSerializer,
  isVendor: boolean,
): UrlTree | null {
  if (!url) return null;
  const pathname = url.split(/[?#]/, 1)[0];
  if (!/^\/(?:[a-zA-Z0-9-]+\/)*[a-zA-Z0-9-]*$/.test(pathname)) return null;

  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (!isAllowedRoute(path, isVendor)) return null;

  try {
    return serializer.parse(url);
  } catch {
    return null;
  }
}

function isAllowedRoute(path: string, isVendor: boolean): boolean {
  if (SHOP_DESTINATIONS.has(path)) return true;
  if (isVendor && SELLER_DESTINATIONS.has(path)) return true;

  const resource = path.match(/^\/(products|stores|quotations)\/([^/]+)$/);
  if (resource) return uuidPathSegment(resource[2]) !== null;
  if (!isVendor) return false;

  const sellerResource = path.match(/^\/seller\/(?:quotations\/([^/]+)|products\/([^/]+)\/edit)$/);
  return sellerResource !== null && uuidPathSegment(sellerResource[1] ?? sellerResource[2]) !== null;
}
