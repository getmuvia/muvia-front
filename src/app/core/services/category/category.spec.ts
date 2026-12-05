import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { MarketService } from '@core/services/market/market';
import { CategoryService } from './category';

describe('CategoryService', () => {
  let categories: CategoryService;
  let http: HttpTestingController;
  const locale = signal('es-BO');
  const response = [{ id: 'chair', code: 'CHAIR', name: 'Sillas' }];

  beforeEach(() => {
    locale.set('es-BO');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MarketService, useValue: { locale } },
    ] });
    categories = TestBed.inject(CategoryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function request(expectedLocale: string) {
    return http.expectOne(req => req.url === API_ENDPOINTS.CATEGORIES.SELECTABLE
      && req.params.get('locale') === expectedLocale);
  }

  it('shares one request and reuses a settled response for the same locale', async () => {
    const first = firstValueFrom(categories.getCategories());
    const second = firstValueFrom(categories.getCategories());
    request('es-BO').flush(response);

    await expect(first).resolves.toEqual(response);
    await expect(second).resolves.toEqual(response);
    await expect(firstValueFrom(categories.getCategories())).resolves.toEqual(response);
  });

  it('keeps concurrent responses for distinct locales separate', async () => {
    const spanish = firstValueFrom(categories.getCategories());
    locale.set('en-BO');
    const english = firstValueFrom(categories.getCategories());
    const translation = [{ ...response[0], name: 'Chairs' }];
    request('en-BO').flush(translation);
    request('es-BO').flush(response);

    await expect(spanish).resolves.toEqual(response);
    await expect(english).resolves.toEqual(translation);
    locale.set('es-BO');
    await expect(firstValueFrom(categories.getCategories())).resolves.toEqual(response);
  });

  it('fetches again when the cached categories expire', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    const first = firstValueFrom(categories.getCategories());
    request('es-BO').flush(response);
    await first;

    clock.mockReturnValue(5 * 60 * 1000);
    const refresh = firstValueFrom(categories.getCategories());
    request('es-BO').flush([]);
    await expect(refresh).resolves.toEqual([]);
  });

  it('retries on a new subscription after a failed request', async () => {
    const first = firstValueFrom(categories.getCategories());
    const rejected = expect(first).rejects.toMatchObject({ status: 400 });
    request('es-BO').flush({}, { status: 400, statusText: 'Bad request' });
    await rejected;

    const retry = firstValueFrom(categories.getCategories());
    request('es-BO').flush(response);
    await expect(retry).resolves.toEqual(response);
  });
});
