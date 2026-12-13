import type { Product, ProductCategory } from './product';
import type { ProductAvailabilityFields } from './product-availability';

export interface ProductImageSummary {
  url: string;
  alt: string | null;
}

/** Public catalog projection. Full specifications and assets belong to the detail. */
export interface ProductSummary extends ProductAvailabilityFields {
  id: string;
  title: string;
  price: number;
  currencyCode: string;
  stock?: number;
  category: Pick<ProductCategory, 'id' | 'code' | 'name'> | null;
  primaryImage: ProductImageSummary | null;
}

export type ProductPreview = Product | ProductSummary;

export function productPreviewImage(product: ProductPreview): ProductImageSummary | null {
  if ('primaryImage' in product) return product.primaryImage;

  const images = product.assets?.filter((asset) => asset.type === 'image' && asset.url);
  const image = images?.find((asset) => asset.isPrimary) ?? images?.[0];
  return image ? { url: image.url, alt: image.metadata?.alt ?? null } : null;
}
