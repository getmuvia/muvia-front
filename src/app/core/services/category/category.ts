import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, retry, throwError, timer } from 'rxjs';
import { RETRY_AS_GUEST } from '@core/auth/models/auth-http-context';
import { Category } from '@core/models/category/category';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { MarketService } from '@core/services/market/market';
import { getAutomaticRetryDelay } from '@core/models/errors/http-retry-policy';

@Injectable({
  providedIn: 'root',
})
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly marketService = inject(MarketService);

  /**
   * Get all categories.
   */
  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(API_ENDPOINTS.CATEGORIES.SELECTABLE, {
      context: createHttpErrorFeedbackContext('none').set(RETRY_AS_GUEST, true),
      params: new HttpParams().set('locale', this.marketService.locale()),
    }).pipe(
      retry({
        count: 2,
        delay: (error, retryCount) => {
          const delay = getAutomaticRetryDelay(error, retryCount);
          return delay === null ? throwError(() => error) : timer(delay);
        },
      }),
    );
  }
}
