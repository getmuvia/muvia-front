import type { ProductSummary } from '@core/models/product/product-summary';

export interface ArItem extends Pick<ProductSummary, 'id' | 'title' | 'primaryImage'> {
  readonly modelUrl?: string;
  readonly quickLookUrl?: string;
}
