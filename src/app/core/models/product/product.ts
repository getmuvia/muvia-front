import type { Category } from '../category/category';
import type { ProductCondition } from './product-condition';
import type { ProductAvailabilityFields } from './product-availability';
import type { ProductDimension } from './product-dimension-filter';

/**
 * Product specifications with dimensions
 */
export interface ProductDimensions extends Record<ProductDimension, number> {
  unit: string;
}

export interface ProductSpecifications {
  weight?: string;
  dimensions?: ProductDimensions;
  material?: string;
  color?: string;
  [key: string]: unknown;
}

/**
 * Asset metadata for images
 */
export interface AssetMetadata {
  alt?: string;
  [key: string]: unknown;
}

/**
 * Asset associated with a product
 */
export interface ProductAsset {
  id: string;
  productId: string;
  url: string;
  type: string;
  isPrimary: boolean;
  metadata: AssetMetadata | null;
}

/**
 * Category associated with a product
 */
export type ProductCategory = Omit<Category, 'code' | 'isSelectable'>
  & Partial<Pick<Category, 'code' | 'isSelectable'>>;

export interface ProductListing {
  id: string;
  marketCode: string;
  price: string;
  currencyCode: string;
  stock: number;
  isActive: boolean;
}

/**
 * Seller associated with a product
 */
export interface ProductSeller {
  id: string;
  name: string;
}

/**
 * Product from the backend API
 */
export interface Product extends ProductAvailabilityFields {
  id: string;
  sellerId: string;
  categoryId: string;
  title: string;
  condition: ProductCondition;
  description: string;
  price: string;
  stock: number;
  specifications: ProductSpecifications | null;
  keywords: string[];
  createdAt: string;
  updatedAt?: string;
  assets: ProductAsset[];
  category: ProductCategory;
  seller?: ProductSeller;
  listings?: ProductListing[];
}
