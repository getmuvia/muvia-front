import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/services/auth';
import type { User } from '@core/auth/models/auth.models';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import type { QuotationView } from '@core/models/quotation/quotation';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { QUOTATION_FIXTURE_ID, quotationFixture } from '@core/models/quotation/testing/quotation-fixture';
import { of } from 'rxjs';
import { QuotationDetail } from './quotation-detail';
import { QuotationResponse } from '../components/quotation-response/quotation-response';

describe('Private quotation detail', () => {
  const privateId = '26071219-7d5d-4efe-a53c-96c8897fc8ac';
  const otherId = '901aacb7-965b-4297-8393-d9b88202baeb';
  let http: HttpTestingController;
  const currentUser = signal<User | null>(null);
  const routeData: { view: QuotationView } = { view: 'sent' };
  beforeEach(() => {
    currentUser.set({ id: 'customer', email: 'customer@example.test', role: 'consumer' });
    routeData.view = 'sent';
    localStorage.removeItem('muvia.language');
    const queryParamMap = convertToParamMap({});
    TestBed.configureTestingModule({
      imports: [QuotationDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap, data: routeData }, queryParamMap: of(queryParamMap) },
        },
        {
          provide: AuthService,
          useValue: { currentUser },
        },
        { provide: MarketService, useValue: { locale: signal('es-BO') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => {
    localStorage.removeItem('muvia.language');
    http.verify();
  });

  it('shows the persisted seller proposal and acknowledges only that response version', () => {
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    const respondedAt = '2026-11-16T14:00:00.000Z';
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`).flush(
      quotationFixture({
        status: 'QUOTED',
        quotedPrice: '2850.50',
        leadTimeMinDays: 12,
        leadTimeMaxDays: 18,
        responseMessage: 'Sí podemos realizarlo.',
        respondedAt,
      }),
    );
    fixture.detectChanges();
    const read = http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}/read`);
    expect(read.request.body).toEqual({ respondedAt });
    read.flush(null, { status: 204, statusText: 'No content' });
    expect(fixture.nativeElement.textContent).toContain('Sí podemos realizarlo.');
    expect(fixture.nativeElement.textContent).toContain('12–18 días');
    expect(fixture.nativeElement.textContent).toContain('Cotización recibida');
    expect(fixture.nativeElement.querySelector('app-quotation-response')).toBeNull();
    const page: HTMLElement = fixture.nativeElement;
    const widthRow = page.querySelector('app-dimension-comparison tbody tr');
    expect(widthRow?.querySelector('th')?.textContent?.trim()).toBe('Ancho');
    expect(Array.from(widthRow?.querySelectorAll('td') ?? [], (cell) => cell.textContent?.trim()))
      .toEqual(['140 cm', '160 cm']);
  });

  it('removes the previous customer’s details when the next request is inaccessible', () => {
    currentUser.set({ id: 'seller', email: 'seller@example.test', role: 'vendor' });
    routeData.view = 'received';
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`).flush(quotationFixture());
    fixture.detectChanges();
    http
      .expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}/read`)
      .flush(null, { status: 204, statusText: 'No content' });
    fixture.componentRef.setInput('id', privateId);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Escritorio Roble');
    http
      .expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${privateId}`)
      .flush({}, { status: 404, statusText: 'Not found' });
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'El recurso solicitado no está disponible.',
    );
    expect(page.querySelector('button')).toBeNull();
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/seller/quotations');
    expect(page.textContent).not.toContain('customer@example.test');
  });

  it('renders the temporary failure in English and retries the same request', async () => {
    await TestBed.inject(I18nService).selectLanguage('en');
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    const url = `${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`;
    http.expectOne(url).flush({}, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'The service is currently unavailable.',
    );
    const retry = page.querySelector<HTMLButtonElement>('button');
    expect(retry?.textContent).toContain('Try again');
    retry?.click();
    fixture.detectChanges();

    http.expectOne(url).flush(quotationFixture());
    fixture.detectChanges();
    http.expectNone(`${url}/read`);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.textContent).toContain('Escritorio Roble');
  });

  it('cancels a pending request when the detail is destroyed', () => {
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    const pending = http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`);
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
  });
  it('clears the request immediately and leaves the private page after logout', () => {
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`).flush(quotationFixture());
    fixture.detectChanges();
    http.expectNone(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}/read`);
    currentUser.set(null);
    fixture.detectChanges();
    expect(fixture.componentInstance.store.selected()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Escritorio Roble');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/auth/login'],
      expect.objectContaining({ replaceUrl: true }),
    );
  });

  it('retains the answer on a failed focus refresh and clears it on navigation', () => {
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    const url = `${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`;
    const respondedAt = '2026-11-16T14:00:00.000Z';
    http.expectOne(url).flush(quotationFixture({
      status: 'DECLINED', respondedAt, customerViewedAt: respondedAt,
      responseMessage: 'La propuesta original sigue visible.',
    }));
    fixture.detectChanges();
    http.expectNone(`${url}/read`);
    const page: HTMLElement = fixture.nativeElement;

    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(page.textContent).toContain('La propuesta original sigue visible.');
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Actualizando solicitudes');
    http.expectOne(url).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No pudimos actualizar');
    expect(page.textContent).toContain('La propuesta original sigue visible.');

    window.dispatchEvent(new Event('focus'));
    const previous = http.expectOne(url);
    fixture.componentRef.setInput('id', otherId);
    fixture.detectChanges();
    expect(previous.cancelled).toBe(true);
    expect(page.textContent).not.toContain('La propuesta original sigue visible.');
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Cargando solicitudes');
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${otherId}`).flush(quotationFixture({ id: otherId }));
    fixture.detectChanges();
    http.expectNone(`${API_ENDPOINTS.QUOTATIONS.BASE}/${otherId}/read`);
  });

  it('acknowledges each unread response once, including when one is already in flight', () => {
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    const url = `${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`;
    const first = quotationFixture({ status: 'DECLINED', respondedAt: '2026-11-16T14:00:00.000Z' });
    http.expectOne(url).flush(first);
    fixture.detectChanges();
    const read = http.expectOne(`${url}/read`);
    expect(read.request.body).toEqual({ respondedAt: first.respondedAt });

    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush(first);
    fixture.detectChanges();
    http.expectNone(`${url}/read`);
    read.flush(null, { status: 204, statusText: 'No content' });

    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush({ ...first, customerViewedAt: first.respondedAt });
    fixture.detectChanges();
    http.expectNone(`${url}/read`);

    const next = { ...first, respondedAt: '2026-11-17T14:00:00.000Z', customerViewedAt: first.respondedAt };
    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush(next);
    fixture.detectChanges();
    const nextRead = http.expectOne(`${url}/read`);
    expect(nextRead.request.body).toEqual({ respondedAt: next.respondedAt });
    nextRead.flush(null, { status: 204, statusText: 'No content' });
  });
  it('preserves a seller’s unsent response when the window regains focus or the profile refreshes', () => {
    currentUser.set({ id: 'seller', email: 'seller@example.test', role: 'vendor' });
    const fixture = TestBed.createComponent(QuotationDetail);
    fixture.componentRef.setInput('id', QUOTATION_FIXTURE_ID);
    fixture.detectChanges();
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`).flush(quotationFixture());
    fixture.detectChanges();
    http
      .expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}/read`)
      .flush(null, { status: 204, statusText: 'No content' });
    const response = fixture.debugElement.query(By.directive(QuotationResponse))
      .componentInstance as QuotationResponse;
    response.draft.update((draft) => ({
      ...draft,
      price: 2850,
      message: 'Propuesta en preparación',
    }));
    window.dispatchEvent(new Event('focus'));
    currentUser.set({ id: 'seller', email: 'seller-updated@example.test', role: 'vendor' });
    fixture.detectChanges();
    http.expectNone(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`);
    expect(response.draft().message).toBe('Propuesta en preparación');
    expect(response.draft().price).toBe(2850);
  });
});
