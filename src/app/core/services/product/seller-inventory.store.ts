import { inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { switchMap } from 'rxjs';

import { toAppError, type AppError } from '@core/models/errors/api-error.model';
import type { Product } from '@core/models/product/product';
import {
  setError,
  setLoaded,
  setLoading,
  withRequestStatus,
} from '@core/store/features/with-request-status';
import { ProductService } from './product';

/** Provided by the seller profile to own the current seller's inventory request. */
export const SellerInventoryStore = signalStore(
  withState<{ products: Product[] }>({ products: [] }),
  withRequestStatus<AppError>(),
  withMethods((store, productService = inject(ProductService)) => ({
    loadUserProducts: rxMethod<void>(
      switchMap(() => {
        patchState(store, setLoading());
        return productService.getUserProducts({ errorFeedback: 'local' }).pipe(
          tapResponse({
            next: (products) => patchState(store, { products }, setLoaded()),
            error: (error) =>
              patchState(
                store,
                setError(toAppError(error, { fallbackMessage: 'errors.weCouldNotLoadYourProducts' })),
              ),
          }),
        );
      }),
    ),
  })),
);
