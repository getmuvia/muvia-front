import { provideHttpClient, type HttpRequest } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthService } from '@core/auth/services/auth';
import type { User } from '@core/auth/models/auth.models';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { quotationFixture } from '@core/models/quotation/testing/quotation-fixture';
import { MarketService } from '@core/services/market/market';
import { of } from 'rxjs';
import { QuotationList } from './quotation-list';

describe('Quotation list request feedback', () => {
  let http: HttpTestingController;
  const locale = signal('es-BO');
  const receivedPageTwo = (request: HttpRequest<unknown>) =>
    request.method === 'GET' &&
    request.url === API_ENDPOINTS.QUOTATIONS.BASE &&
    request.params.get('view') === 'received' &&
    request.params.get('page') === '2';

  beforeEach(() => {
    localStorage.removeItem('muvia.language');
    locale.set('es-BO');
    const queryParamMap = convertToParamMap({ page: '2' });
    const data = { view: 'received' };
    const currentUser = signal<User>({ id: 'seller', email: 'seller@example.test', role: 'vendor' });

    TestBed.configureTestingModule({
      imports: [QuotationList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser } },
        { provide: MarketService, useValue: { locale } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap, data },
            queryParamMap: of(queryParamMap),
            data: of(data),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shares the date formatter across rows and replaces it when the locale changes', () => {
    const fixture = TestBed.createComponent(QuotationList);
    fixture.detectChanges();
    const quotes = [
      quotationFixture(),
      quotationFixture({ id: 'other-quote', createdAt: '2026-11-17T12:00:00Z' }),
    ];
    http.expectOne(receivedPageTwo).flush({ data: quotes, total: 2, page: 2, limit: 20, totalPages: 2 });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const dates = () => Array.from(page.querySelectorAll('time'), time => time.textContent?.trim());
    const dateFormatter = fixture.componentInstance.dateFormatter;
    const spanish = dateFormatter();
    expect(dates()).toEqual(quotes.map(quote => spanish.format(new Date(quote.createdAt))));
    fixture.detectChanges();
    expect(dateFormatter()).toBe(spanish);

    locale.set('en-BO');
    fixture.detectChanges();
    const english = dateFormatter();
    expect(english).not.toBe(spanish);
    expect(dates()).toEqual(quotes.map(quote => english.format(new Date(quote.createdAt))));
  });

  it('retries the same inbox page and shows an empty response as success', () => {
    const fixture = TestBed.createComponent(QuotationList);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    http.expectOne(receivedPageTwo).error(new ProgressEvent('error'));
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'No pudimos conectarnos al servidor.',
    );
    const retry = page.querySelector<HTMLButtonElement>('header button');
    expect(retry?.textContent).toContain('Reintentar');
    retry?.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Cargando solicitudes');
    expect(page.querySelector('[role="alert"]')).toBeNull();

    http.expectOne(receivedPageTwo).flush({ data: [], total: 0, page: 2, limit: 20, totalPages: 0 });
    fixture.detectChanges();
    expect(fixture.componentInstance.store.requestStatus()).toBe('success');
    expect(page.textContent).toContain('Todavía no hay solicitudes de cotización.');
  });

  it('explains an access failure and suppresses retry even after window focus', () => {
    const fixture = TestBed.createComponent(QuotationList);
    fixture.detectChanges();
    http.expectOne(receivedPageTwo).flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'No tienes permiso para realizar esta acción.',
    );
    expect(page.querySelector('header button')).toBeNull();
    window.dispatchEvent(new Event('focus'));
    http.expectNone(receivedPageTwo);
  });

  it('keeps the current page visible while refreshing and after a network error', () => {
    const fixture = TestBed.createComponent(QuotationList);
    fixture.detectChanges();
    http.expectOne(receivedPageTwo).flush({
      data: [quotationFixture()],
      total: 21,
      page: 2,
      limit: 20,
      totalPages: 2,
    });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const card = page.querySelector('main li');
    expect(card?.textContent).toContain('Escritorio Roble');

    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const refresh = http.expectOne(receivedPageTwo);
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Actualizando solicitudes');
    expect(page.querySelector('main li')).toBe(card);

    refresh.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No pudimos actualizar');
    expect(page.querySelector('main li')).toBe(card);
    expect(page.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
  });

  it('marks the current page and navigates back from the last page', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(QuotationList);
    fixture.detectChanges();
    http.expectOne(receivedPageTwo).flush({
      data: [quotationFixture()],
      total: 21,
      page: 2,
      limit: 20,
      totalPages: 2,
    });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const pagination = page.querySelector('app-pagination nav')!;
    const next = pagination.querySelector<HTMLButtonElement>('[aria-label="Ir a la página siguiente"]')!;
    const previous = pagination.querySelector<HTMLButtonElement>('[aria-label="Ir a la página anterior"]')!;
    expect(pagination.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(false);

    next.click();
    expect(navigate).not.toHaveBeenCalled();
    previous.click();
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { page: 1 },
    });
  });
});
