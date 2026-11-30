import { inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import type { Product } from '@core/models/product/product';
import {
  productPreviewImage,
  type ProductPreview,
  type ProductSummary,
} from '@core/models/product/product-summary';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { LoggerService } from '@core/services/logger/logger';
import { ProductService } from '@core/services/product/product';
import { setError, setLoaded, setLoading, withRequestStatus } from '@core/store/features/with-request-status';

const PRODUCT_PAGE_SIZE = 6;
const SEARCH_DELAY_MS = 300;

interface CatalogPage {
  products: ProductSummary[];
  page: number;
  total: number;
  totalPages: number;
}

type ProductLookup = { product: Product; message: null } | { product: null; message: string };

const emptyPage: CatalogPage = { products: [], page: 1, total: 0, totalPages: 0 };

function productImage(product: ProductPreview): string | null {
  const url = productPreviewImage(product)?.url;
  return url && (url.startsWith('https://') || url.startsWith('http://')) ? url : null;
}

export const VirtualStagingCatalogStore = signalStore(
  withState({ ...emptyPage, query: '' }),
  withRequestStatus<TranslationKey>(),
  withMethods((store, products = inject(ProductService), logger = inject(LoggerService)) => {
    let requestedPage = 1;
    const loadPage = rxMethod<{ page: number; debounce?: boolean }>(
      switchMap(({ page, debounce }) => {
        const search = store.query().trim();
        requestedPage = page;
        patchState(store, setLoading());
        return (debounce ? timer(SEARCH_DELAY_MS) : of(0)).pipe(
          switchMap(() =>
            products.searchProducts({ search, page, limit: PRODUCT_PAGE_SIZE }, { errorFeedback: 'local' }),
          ),
          tapResponse({
            next: (response) =>
              patchState(
                store,
                {
                  products: response.data.filter(product => !!productImage(product)),
                  page: response.page,
                  total: response.total,
                  totalPages: response.totalPages,
                },
                setLoaded(),
              ),
            error: (error) => {
              logger.error('Could not load products', error, 'VirtualStagingCatalog');
              patchState(store, setError('errors.weCouldNotLoadTheProductsTryAgain' as const));
            },
          }),
        );
      }),
    );

    return {
      load(): void {
        loadPage({ page: 1 });
      },
      search(query: string): void {
        const changed = query.trim() !== store.query().trim();
        patchState(store, { query });
        if (changed) {
          patchState(store, emptyPage);
          loadPage({ page: 1, debounce: true });
        }
      },
      changePage(page: number): void {
        if (!store.isLoading() && page >= 1 && page <= store.totalPages() && page !== store.page()) {
          loadPage({ page });
        }
      },
      retry(): void {
        if (!store.isLoading()) loadPage({ page: requestedPage });
      },
      productImage,
      findProduct(productId: string) {
        return products.getProductById(productId, {
          errorFeedback: 'local',
          errorTelemetry: { expectedStatuses: [404] },
        }).pipe(
          map((product): ProductLookup => productImage(product) ? { product, message: null } : {
            product: null,
            message: 'El producto seleccionado no tiene una imagen disponible. Elige otro producto.',
          }),
          catchError((error: unknown) => {
            logger.warn('Could not preload selected product', error, 'VirtualStagingCatalog');
            return of<ProductLookup>({
              product: null,
              message: 'El producto del enlace ya no está disponible. Elige otro producto.',
            });
          }),
        );
      },
    };
  }),
);
