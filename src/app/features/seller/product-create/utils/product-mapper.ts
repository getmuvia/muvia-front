import type { Product, ProductListing } from '@core/models/product/product';
import { ProductFormData } from '@core/models/product/product-form.model';
import { normalizePublishedDimensions } from '@core/models/product/product-dimensions';
import {
  CreateProductDto,
  CreateProductSpecifications,
  CreateProductAsset,
} from '@core/models/product/create-product.dto';
import { UpdateProductDto, UpdateProductAsset } from '@core/models/product/update-product.dto';
import { ProductAvailabilityMode } from '@core/models/product/product-availability';

/**
 * Maps a Product entity to ProductFormData for form population
 */
export function mapProductToFormData(product: Product, listing?: ProductListing): ProductFormData {
  const dimensions = normalizePublishedDimensions(product.specifications?.dimensions);

  return {
    title: product.title,
    condition: product.condition,
    description: product.description,
    price: Number(listing?.price ?? product.price),
    stock: listing?.stock ?? product.stock,
    availabilityMode: product.availabilityMode ?? ProductAvailabilityMode.IN_STOCK,
    leadTimeMinDays: product.leadTimeMinDays ?? 0,
    leadTimeMaxDays: product.leadTimeMaxDays ?? 0,
    acceptsCustomDimensions: product.acceptsCustomDimensions ?? false,
    categoryId: product.categoryId,
    weight: product.specifications?.weight || '',
    material: product.specifications?.material || '',
    color: product.specifications?.color || '',
    dimensionWidth: dimensions?.width || 0,
    dimensionHeight: dimensions?.height || 0,
    dimensionDepth: dimensions?.depth || 0,
  };
}

/**
 * Builds specifications object from form values
 */
function buildSpecifications(formValue: ProductFormData): CreateProductSpecifications {
  return {
    weight: formValue.weight.trim(),
    material: formValue.material.trim(),
    color: formValue.color.trim(),
    dimensions: {
      width: formValue.dimensionWidth,
      height: formValue.dimensionHeight,
      depth: formValue.dimensionDepth,
      unit: 'cm',
    },
  };
}

/**
 * Builds CreateProductDto for new products
 */
export function buildCreateDto(
  formValue: ProductFormData,
  keywords: string[],
  allAssets: CreateProductAsset[],
): CreateProductDto {
  return {
    ...buildProductPayload(formValue, keywords),
    assets: allAssets,
  };
}

/**
 * Builds UpdateProductDto for editing products
 */
export function buildUpdateDto(
  formValue: ProductFormData,
  keywords: string[],
  assets?: UpdateProductAsset[],
): UpdateProductDto {
  const dto: UpdateProductDto = buildProductPayload(formValue, keywords);

  if (assets) {
    dto.assets = assets;
  }

  return dto;
}

function buildProductPayload(
  formValue: ProductFormData,
  keywords: string[],
): Omit<CreateProductDto, 'assets'> {
  return {
    title: formValue.title.trim(),
    condition: formValue.condition,
    description: formValue.description.trim(),
    price: formValue.price,
    stock: formValue.stock,
    ...buildAvailability(formValue),
    categoryId: formValue.categoryId,
    specifications: buildSpecifications(formValue),
    keywords,
  };
}

function buildAvailability(form: ProductFormData) {
  const madeToOrder = form.availabilityMode === ProductAvailabilityMode.MADE_TO_ORDER;
  return {
    availabilityMode: form.availabilityMode,
    leadTimeMinDays: madeToOrder ? form.leadTimeMinDays : null,
    leadTimeMaxDays: madeToOrder ? form.leadTimeMaxDays : null,
    acceptsCustomDimensions: form.acceptsCustomDimensions,
  };
}
