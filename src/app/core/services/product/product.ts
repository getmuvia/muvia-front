import { Injectable, inject } from '@angular/core';
import type { Market } from '@core/models/market/market';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { RETRY_AS_GUEST } from '@core/auth/models/auth-http-context';

import { Product } from '@core/models/product/product';
import { ProductSummary } from '@core/models/product/product-summary';
import { CreateProductDto } from '@core/models/product/create-product.dto';
import { UpdateProductDto } from '@core/models/product/update-product.dto';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { invalidResourcePath, uuidPathSegment } from '@core/constants/resource-path';
import { STORE_CONFIG } from '@core/store/store.config';
import { MarketService } from '@core/services/market/market';
import { ProductDimension } from '@core/models/product/product-dimension-filter';
import { ProductCondition } from '@core/models/product/product-condition';
import {
  createHttpErrorFeedbackContext,
  HttpErrorFeedbackOptions,
} from '@core/models/errors/http-error-feedback';

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface SearchParams extends PaginationParams {
  search: string;
  requireImage?: boolean;
  condition?: ProductCondition;
  marketCode?: string;
  categoryId?: string;
  sellerId?: string;
  dimension?: ProductDimension;
  maxDimensionCm?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * ProductService
 * HTTP service for product-related API calls.
 * Stateless - does not manage any state, just returns observables.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = API_ENDPOINTS.PRODUCTS.BASE;
  private readonly marketService = inject(MarketService);

  getPublicationMarket(
    options: HttpErrorFeedbackOptions = {},
  ): Observable<Pick<Market, 'code' | 'currencyCode'>> {
    return this.http.get<Pick<Market, 'code' | 'currencyCode'>>(API_ENDPOINTS.PRODUCTS.PUBLICATION_MARKET, {
      context: createHttpErrorFeedbackContext(options.errorFeedback ?? 'global', options.errorTelemetry),
    });
  }

  /**
   * Get all products for the current user.
   */
  getUserProducts(options: HttpErrorFeedbackOptions = {}): Observable<Product[]> {
    return this.http.get<Product[]>(API_ENDPOINTS.PRODUCTS.MY_PRODUCTS, {
      context: createHttpErrorFeedbackContext(
        options.errorFeedback ?? 'global',
        options.errorTelemetry,
      ),
    });
  }

  /**
   * Create a new product.
   */
  createProduct(dto: CreateProductDto, options: HttpErrorFeedbackOptions = {}): Observable<Product> {
    return this.http.post<Product>(this.apiUrl, dto, {
      context: createHttpErrorFeedbackContext(
        options.errorFeedback ?? 'global',
        options.errorTelemetry,
      ),
    });
  }

  /**
   * Search products with pagination.
   */
  searchProducts(
    params: SearchParams,
    options: HttpErrorFeedbackOptions = {},
  ): Observable<PaginatedResponse<ProductSummary>> {
    let queryParams = new HttpParams()
      .set('page', (params.page || STORE_CONFIG.PAGINATION.DEFAULT_PAGE).toString())
      .set('limit', (params.limit || STORE_CONFIG.PAGINATION.DEFAULT_LIMIT).toString())
      .set('marketCode', params.marketCode ?? this.marketService.selectedMarket().code);

    if (params.search) {
      queryParams = queryParams.set('search', params.search);
    }

    if (params.requireImage) {
      queryParams = queryParams.set('requireImage', true);
    }

    if (params.categoryId) {
      queryParams = queryParams.set('categoryId', params.categoryId);
    }

    if (params.sellerId) {
      queryParams = queryParams.set('sellerId', params.sellerId);
    }

    if (params.condition) {
      queryParams = queryParams.set('condition', params.condition);
    }

    if (params.dimension && params.maxDimensionCm !== undefined) {
      queryParams = queryParams
        .set('dimension', params.dimension)
        .set('maxDimensionCm', params.maxDimensionCm.toString());
    }

    return this.http.get<PaginatedResponse<ProductSummary>>(this.apiUrl, {
      context: createHttpErrorFeedbackContext(
        options.errorFeedback ?? 'global',
        options.errorTelemetry,
      ).set(RETRY_AS_GUEST, true),
      params: queryParams,
      // Product data changes independently from the statically deployed frontend.
      // Do not hydrate the catalog from a response captured during prerendering.
      transferCache: false,
    });
  }

  /**
   * Get a product by ID.
   */
  getProductById(id: string, options: HttpErrorFeedbackOptions = {}): Observable<Product> {
    const segment = uuidPathSegment(id);
    if (!segment) return invalidResourcePath();
    return this.http.get<Product>(`${this.apiUrl}/${segment}`, {
      context: createHttpErrorFeedbackContext(
        options.errorFeedback ?? 'global',
        options.errorTelemetry,
      ).set(RETRY_AS_GUEST, true),
    });
  }

  /**
   * Update an existing product.
   */
  updateProduct(
    id: string,
    dto: UpdateProductDto,
    options: HttpErrorFeedbackOptions = {},
  ): Observable<Product> {
    const segment = uuidPathSegment(id);
    if (!segment) return invalidResourcePath();
    return this.http.patch<Product>(`${this.apiUrl}/${segment}`, dto, {
      context: createHttpErrorFeedbackContext(
        options.errorFeedback ?? 'global',
        options.errorTelemetry,
      ),
    });
  }
}

