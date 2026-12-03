import type { CreateProductAsset, CreateProductSpecifications } from './create-product.dto';
import type { ProductCondition } from './product-condition';
import type { ProductAvailabilityFields } from './product-availability';

/**
 * Asset for updating a product
 * - With id: existing asset (modify or keep)
 * - Without id: new asset (create)
 * - Excluded from array: asset will be deleted
 */
export interface UpdateProductAsset
  extends Pick<CreateProductAsset, 'url' | 'type'>,
    Partial<Pick<CreateProductAsset, 'isPrimary' | 'metadata'>> {
  id?: string;
}

/**
 * DTO for updating an existing product
 * All fields are optional since partial updates are allowed (PATCH)
 * Only include fields that need to be updated
 */
export interface UpdateProductDto extends ProductAvailabilityFields {
  title?: string;
  condition?: ProductCondition;
  description?: string;
  price?: number;
  currencyCode?: string;
  listingId?: string;
  stock?: number;
  categoryId?: string;
  specifications?: CreateProductSpecifications;
  keywords?: string[];
  assets?: UpdateProductAsset[];
}
