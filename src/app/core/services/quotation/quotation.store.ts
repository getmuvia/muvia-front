import { inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { EMPTY, map, switchMap, type Observable } from 'rxjs';
import { toAppError, type AppError } from '@core/models/errors/api-error.model';
import type { Quotation, QuotationPage, QuotationView } from '@core/models/quotation/quotation';
import {
  setError,
  setIdle,
  setLoaded,
  setLoading,
  withRequestStatus,
} from '@core/store/features/with-request-status';
import { QuotationService } from './quotation.service';

type QuotationRequest =
  | { kind: 'list'; view: QuotationView; page: number }
  | { kind: 'detail'; id: string };

interface QuotationData {
  list: QuotationPage | null;
  selected: Quotation | null;
}

const initialData: QuotationData = {
  list: null,
  selected: null,
};

/** Each route owns an instance so private requests are released when it closes. */
export const QuotationStore = signalStore(
  withState(initialData),
  withRequestStatus<AppError>(),
  withMethods((store) => {
    const api = inject(QuotationService);
    let latestRequest: QuotationRequest | null = null;

    const load = rxMethod<QuotationRequest | null>(
      switchMap((request) => {
        latestRequest = request;
        if (!request) {
          patchState(store, initialData, setIdle());
          return EMPTY;
        }

        patchState(store, initialData, setLoading());
        const response: Observable<Partial<QuotationData>> =
          request.kind === 'list'
            ? api.list(request.view, request.page).pipe(map((list) => ({ list })))
            : api.get(request.id).pipe(map((selected) => ({ selected })));

        return response.pipe(
          tapResponse({
            next: (data) => patchState(store, data, setLoaded()),
            error: (error) => patchState(store, setError(toAppError(error))),
          }),
        );
      }),
    );

    return {
      loadList(view: QuotationView, page: number): void {
        load({ kind: 'list', view, page });
      },
      loadOne(id: string): void {
        load({ kind: 'detail', id });
      },
      retry(): void {
        if (latestRequest && !store.isLoading() && (store.error()?.retryable ?? true)) {
          load(latestRequest);
        }
      },
      updateSelected(selected: Quotation): void {
        patchState(store, { selected });
      },
      clear(): void {
        load(null);
      },
    };
  }),
);
