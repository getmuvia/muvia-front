import type { AssetMetadata, ProductDimensions } from './product';
import type { ProductCondition } from './product-condition';
import type { ProductAvailabilityFields } from './product-availability';

/**
 * Asset to be uploaded with the product
 */
export interface CreateProductAsset {
  url: string;
  type: 'image' | 'model_3d';
  isPrimary: boolean;
  metadata: AssetMetadata & {
    width?: number;
    height?: number;
    scale?: string;
    arPlacement?: string;
    format?: string;
  };
}

/**
 * Specifications for creating a product
 */
export interface CreateProductSpecifications {
  weight?: string;
  dimensions?: ProductDimensions;
  material?: string;
  color?: string;
}

/**
 * DTO for creating a new product
 */
export interface CreateProductDto extends ProductAvailabilityFields {
  title: string;
  condition: ProductCondition;
  description: string;
  price: number;
  currencyCode?: string;
  stock: number;
  categoryId: string;
  specifications: CreateProductSpecifications;
  keywords: string[];
  assets: CreateProductAsset[];
}
