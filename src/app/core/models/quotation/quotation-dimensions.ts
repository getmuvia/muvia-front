import type { ProductDimensions } from '../product/product';
import { normalizePublishedDimensions } from '../product/product-dimensions';
import { QUOTATION_AXES, QUOTATION_LIMITS } from './quotation';

export function quotationDimensions(
  value: ProductDimensions | null | undefined,
): ProductDimensions | null {
  const dimensions = normalizePublishedDimensions(value);
  return dimensions && QUOTATION_AXES.every(({ key }) => validQuotationMeasurement(dimensions[key]))
    ? dimensions
    : null;
}

export function validQuotationMeasurement(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= QUOTATION_LIMITS.minimumDimensionCm &&
    value <= QUOTATION_LIMITS.maximumDimensionCm
  );
}
