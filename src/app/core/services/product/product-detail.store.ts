import { inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { EMPTY, switchMap } from 'rxjs';

import { toAppError, type AppError } from '@core/models/errors/api-error.model';
import type { Product } from '@core/models/product/product';
import {
  setError,
  setIdle,
  setLoaded,
  setLoading,
  withRequestStatus,
} from '@core/store/features/with-request-status';
import { ProductService } from './product';

/** Each product page or editor owns its own product request. */
export const ProductDetailStore = signalStore(
  withState<{ product: Product | null }>({ product: null }),
  withRequestStatus<AppError>(),
  withMethods((store, productService = inject(ProductService)) => ({
    loadProduct: rxMethod<string | null>(
      switchMap((id) => {
        if (!id) {
          patchState(store, { product: null }, setIdle());
          return EMPTY;
        }

        patchState(store, { product: null }, setLoading());
        return productService
          .getProductById(id, {
            errorFeedback: 'local',
            errorTelemetry: { expectedStatuses: [404] },
          })
          .pipe(
            tapResponse({
              next: (product) => patchState(store, { product }, setLoaded()),
              error: (error) =>
                patchState(
                  store,
                  setError(
                    toAppError(error, {
                      fallbackMessage: 'errors.weCouldNotLoadTheProduct2',
                      statusMessages: { 404: 'errors.productNotFound' },
                    }),
                  ),
                ),
            }),
          );
      }),
    ),
  })),
);
