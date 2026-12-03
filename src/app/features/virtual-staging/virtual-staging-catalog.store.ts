import { inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { catchError, debounceTime, filter, map, of, pipe, switchMap, tap } from 'rxjs';
import type { Product } from '@core/models/product/product';
import { resolveProductListing, resolveProductPrice } from '@core/models/product/product-price';
import type { ProductSummary } from '@core/models/product/product-summary';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { LoggerService } from '@core/services/logger/logger';
import { MarketService } from '@core/services/market/market';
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

type ProductLookup = { product: ProductSummary; message: null } | { product: null; message: string };

const emptyPage: CatalogPage = { products: [], page: 1, total: 0, totalPages: 0 };

function selectedProductSummary(product: Product, marketCode: string): ProductSummary | null {
  const images = product.assets?.filter(
    ({ type, url }) => type === 'image' && (url.startsWith('https://') || url.startsWith('http://')),
  );
  const image = images?.find(({ isPrimary }) => isPrimary) ?? images?.[0];
  if (!image) return null;

  const { amount, currencyCode } = resolveProductPrice(product, marketCode);
  return {
    id: product.id,
    title: product.title,
    category: product.category ?? null,
    primaryImage: { url: image.url, alt: image.metadata?.alt ?? null },
    price: amount,
    currencyCode,
    stock: resolveProductListing(product, marketCode)?.stock ?? product.stock,
    availabilityMode: product.availabilityMode,
    leadTimeMinDays: product.leadTimeMinDays,
    leadTimeMaxDays: product.leadTimeMaxDays,
    acceptsCustomDimensions: product.acceptsCustomDimensions,
  };
}

export const VirtualStagingCatalogStore = signalStore(
  withState({ ...emptyPage, query: '', activeQuery: '' }),
  withRequestStatus<TranslationKey>(),
  withMethods((store, products = inject(ProductService), logger = inject(LoggerService)) => {
    const market = inject(MarketService);
    let requestedPage = 1;
    const loadPage = rxMethod<number>(
      switchMap((page) => {
        requestedPage = page;
        patchState(store, setLoading());
        return products.searchProducts(
          { search: store.activeQuery(), page, limit: PRODUCT_PAGE_SIZE, requireImage: true },
          { errorFeedback: 'local' },
        ).pipe(
          tapResponse({
            next: (response) =>
              patchState(
                store,
                {
                  products: response.data,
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

    const searchCatalog = rxMethod<string>(
      pipe(
        debounceTime(SEARCH_DELAY_MS),
        filter((query) => query !== store.activeQuery()),
        tap((activeQuery) => {
          patchState(store, emptyPage, { activeQuery });
          loadPage(1);
        }),
      ),
    );

    return {
      load(): void {
        loadPage(1);
      },
      search(query: string): void {
        patchState(store, { query });
        searchCatalog(query.trim());
      },
      changePage(page: number): void {
        if (!store.isLoading() && page >= 1 && page <= store.totalPages() && page !== store.page()) {
          loadPage(page);
        }
      },
      retry(): void {
        if (!store.isLoading()) loadPage(requestedPage);
      },
      findProduct(productId: string) {
        return products.getProductById(productId, {
          errorFeedback: 'local',
          errorTelemetry: { expectedStatuses: [404] },
        }).pipe(
          map((details): ProductLookup => {
            const product = selectedProductSummary(details, market.selectedMarket().code);
            return product ? { product, message: null } : {
              product: null,
              message: 'El producto seleccionado no tiene una imagen disponible. Elige otro producto.',
            };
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
