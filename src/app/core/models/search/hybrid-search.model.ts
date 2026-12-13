import type { ProductCondition } from '@core/models/product/product-condition';
import type { ProductDimension } from '@core/models/product/product-dimension-filter';
import type { ProductSummary } from '@core/models/product/product-summary';
import type { ProductPriceFilter } from './product-price-filter';
import type { ProductAvailabilityFields } from '../product/product-availability';

/**
 * Hybrid Search Types
 * For the /ai/hybrid endpoint
 */

/**
 * Match type indicating how the result was found
 */
export type MatchType = 'hybrid' | 'semantic' | 'lexical';

/** Source used by the backend to resolve the validated search intent. */
export type SearchInterpretationSource = 'ai' | 'deterministic';

export interface SearchMeasurementFilter {
  dimension: ProductDimension;
  minimum?: { valueCm: number; inclusive: boolean };
  maximum?: { valueCm: number; inclusive: boolean };
}

/** Buyer-facing explanation of the intent applied to a hybrid search. */
export interface HybridSearchInterpretation {
  summary: string;
  source: SearchInterpretationSource;
  price?: ProductPriceFilter;
  category?: {
    code: string;
    label: string;
  };
  material?: {
    code?: string;
    label: string;
  };
  measurements?: SearchMeasurementFilter[];
}

/**
 * Request payload for hybrid search
 */
export interface HybridSearchRequest {
  query: string;
  condition?: ProductCondition;
  limit?: number;
  marketCode?: string;
  locale?: string;
  categoryCode?: string;
  dimension?: ProductDimension;
  maxDimensionCm?: number;
}

/**
 * Single result from hybrid search
 */
export interface HybridSearchResult extends ProductAvailabilityFields {
  id: string;
  title: string;
  description: string | null;
  price: number;
  currencyCode: string;
  stock?: number;
  category: ProductSummary['category'];
  imageUrl: string | null;
  score: number;
  matchType: MatchType;
}

/**
 * Response from the hybrid search endpoint
 */
export interface HybridSearchResponse {
  query: string;
  interpretation: HybridSearchInterpretation;
  results: HybridSearchResult[];
  count: number;
  /** Fallback and broader suggestions supplied separately by the backend. */
  relatedResults?: HybridSearchResult[];
}
