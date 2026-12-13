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
type QuotationAction = QuotationRequest | { kind: 'saved'; selected: Quotation } | null;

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

    const requestData = rxMethod<QuotationAction>(
      switchMap((request) => {
        if (request?.kind === 'saved') {
          patchState(store, { selected: request.selected }, setLoaded());
          return EMPTY;
        }

        latestRequest = request;
        if (!request) {
          patchState(store, initialData, setIdle());
          return EMPTY;
        }

        patchState(store, setLoading());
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
        patchState(store, initialData);
        requestData({ kind: 'list', view, page });
      },
      loadOne(id: string): void {
        patchState(store, initialData);
        requestData({ kind: 'detail', id });
      },
      retry(): void {
        if (latestRequest && !store.isLoading() && (store.error()?.retryable ?? true)) {
          requestData(latestRequest);
        }
      },
      updateSelected(selected: Quotation): void {
        if (latestRequest?.kind === 'detail' && latestRequest.id === selected.id) {
          requestData({ kind: 'saved', selected });
        }
      },
      clear(): void {
        requestData(null);
      },
    };
  }),
);
