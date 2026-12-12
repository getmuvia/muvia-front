import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { invalidResourcePath, uuidPathSegment } from '@core/constants/resource-path';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { normalizePublishedDimensions } from '@core/models/product/product-dimensions';
import {
  CreateQuotation,
  Quotation,
  QuotationPage,
  QuotationView,
  RespondQuotation,
  QUOTATION_LIMITS,
} from '@core/models/quotation/quotation';

@Injectable({ providedIn: 'root' })
export class QuotationService {
  private readonly http = inject(HttpClient);
  private readonly base = API_ENDPOINTS.QUOTATIONS.BASE;
  private context() {
    return createHttpErrorFeedbackContext('local', { expectedStatuses: [400, 403, 404, 409] });
  }

  create(body: CreateQuotation) {
    return this.http.post<Quotation>(this.base, body, { context: this.context() });
  }

  list(view: QuotationView, page = 1) {
    const params = new HttpParams()
      .set('view', view)
      .set('page', page)
      .set('limit', QUOTATION_LIMITS.pageSize);
    return this.http
      .get<QuotationPage>(this.base, { params, context: this.context(), transferCache: false })
      .pipe(map((result) => ({ ...result, data: result.data.map(quotationInCm) })));
  }

  get(id: string) {
    const segment = uuidPathSegment(id);
    if (!segment) return invalidResourcePath();
    return this.http
      .get<Quotation>(`${this.base}/${segment}`, { context: this.context(), transferCache: false })
      .pipe(map(quotationInCm));
  }

  respond(id: string, body: RespondQuotation) {
    const segment = uuidPathSegment(id);
    if (!segment) return invalidResourcePath();
    return this.http
      .patch<Quotation>(`${this.base}/${segment}/response`, body, { context: this.context() })
      .pipe(map(quotationInCm));
  }

  markRead(id: string, respondedAt: string | null) {
    const segment = uuidPathSegment(id);
    if (!segment) return invalidResourcePath();
    return this.http.post<void>(
      `${this.base}/${segment}/read`,
      { respondedAt },
      { context: this.context() },
    );
  }
}

function quotationInCm(quotation: Quotation): Quotation {
  const { publishedDimensions, requestedDimensions } = quotation;
  return {
    ...quotation,
    publishedDimensions: normalizePublishedDimensions(publishedDimensions) ?? publishedDimensions,
    requestedDimensions: normalizePublishedDimensions(requestedDimensions) ?? requestedDimensions,
  };
}
