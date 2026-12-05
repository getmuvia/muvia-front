import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { defer, finalize, Observable, of, retry, shareReplay, tap, throwError, timer } from 'rxjs';
import { RETRY_AS_GUEST } from '@core/auth/models/auth-http-context';
import { Category } from '@core/models/category/category';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { MarketService } from '@core/services/market/market';
import { getAutomaticRetryDelay } from '@core/models/errors/http-retry-policy';

const CATEGORIES_TTL_MS = 5 * 60 * 1000;

interface CategoryLoad {
  response: Observable<Category[]>;
  expiresAt?: number;
}

@Injectable({
  providedIn: 'root',
})
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly marketService = inject(MarketService);
  private readonly loads = new Map<string, CategoryLoad>();

  getCategories(): Observable<Category[]> {
    return defer(() => this.loadForLocale(this.marketService.locale()));
  }

  private loadForLocale(locale: string): Observable<Category[]> {
    const cached = this.loads.get(locale);
    if (cached && (cached.expiresAt === undefined || cached.expiresAt > Date.now())) {
      return cached.response;
    }

    const release = () => {
      if (this.loads.get(locale) === pending) this.loads.delete(locale);
    };
    const response = this.http.get<Category[]>(API_ENDPOINTS.CATEGORIES.SELECTABLE, {
      context: createHttpErrorFeedbackContext('none').set(RETRY_AS_GUEST, true),
      params: new HttpParams().set('locale', locale),
    }).pipe(
      retry({
        count: 2,
        delay: (error, retryCount) => {
          const delay = getAutomaticRetryDelay(error, retryCount);
          return delay === null ? throwError(() => error) : timer(delay);
        },
      }),
      tap({
        next: categories => this.loads.set(locale, {
          response: of(categories),
          expiresAt: Date.now() + CATEGORIES_TTL_MS,
        }),
        error: release,
      }),
      finalize(release),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    const pending: CategoryLoad = { response };
    this.loads.set(locale, pending);
    return response;
  }
}
