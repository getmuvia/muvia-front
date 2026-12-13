import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { QUOTATION_FIXTURE_ID, quotationFixture } from '@core/models/quotation/testing/quotation-fixture';
import { QuotationStore } from './quotation.store';

describe('Route-scoped quotation state', () => {
  const firstId = 'c0c31ab6-5562-4aca-b284-c1906f4d7ff6';
  const secondId = '901aacb7-965b-4297-8393-d9b88202baeb';
  const privateId = '26071219-7d5d-4efe-a53c-96c8897fc8ac';
  let http: HttpTestingController;
  let store: InstanceType<typeof QuotationStore>;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), QuotationStore],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(QuotationStore);
  });
  afterEach(() => http.verify());

  it('shows legacy dimensions in centimeters in both the inbox and the request detail', () => {
    const legacy = quotationFixture({
      id: firstId,
      publishedDimensions: { width: 1.4, depth: 0.6, height: 0.75, unit: 'm' },
      requestedDimensions: { width: 1.525, depth: 0.6, height: 0.75, unit: 'm' },
    });
    const expected = {
      publishedDimensions: { width: 140, depth: 60, height: 75, unit: 'cm' },
      requestedDimensions: { width: 152.5, depth: 60, height: 75, unit: 'cm' },
    };
    store.loadList('sent', 1);
    http.expectOne((r) => r.params.get('view') === 'sent')
      .flush({ data: [legacy], total: 1, page: 1, limit: 20, totalPages: 1 });
    expect(store.list()?.data[0]).toMatchObject(expected);
    store.loadOne(firstId);
    http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${firstId}`).flush(legacy);
    expect(store.selected()).toMatchObject(expected);
    expect(legacy.requestedDimensions.unit).toBe('m');
  });

  it('cancels an obsolete request and never restores another request’s contact details', () => {
    store.loadOne(firstId);
    const first = http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${firstId}`);
    store.loadOne(secondId);
    expect(first.cancelled).toBe(true);
    http
      .expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${secondId}`)
      .flush(quotationFixture({ id: secondId }));
    expect(store.selected()?.id).toBe(secondId);
    store.loadOne(privateId);
    expect(store.selected()).toBeNull();
    http
      .expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${privateId}`)
      .flush({ code: 'QUOTATION_NOT_FOUND' }, { status: 404, statusText: 'Not found' });
    expect(store.requestStatus()).toBe('error');
    expect(store.error()).toMatchObject({
      kind: 'not-found',
      status: 404,
      code: 'QUOTATION_NOT_FOUND',
      retryable: false,
    });
    expect(store.selected()).toBeNull();
    store.retry();
    http.expectNone(`${API_ENDPOINTS.QUOTATIONS.BASE}/${privateId}`);
  });

  it('reloads the active inbox page after a connection failure', () => {
    expect(store.requestStatus()).toBe('idle');
    store.loadList('received', 2);
    expect(store.requestStatus()).toBe('loading');
    http
      .expectOne((r) => r.params.get('view') === 'received' && r.params.get('page') === '2')
      .error(new ProgressEvent('error'));
    expect(store.error()).toMatchObject({ kind: 'network', status: 0, retryable: true });
    store.retry();
    expect(store.requestStatus()).toBe('loading');
    expect(store.error()).toBeNull();
    store.retry();
    http
      .expectOne((r) => r.params.get('view') === 'received' && r.params.get('page') === '2')
      .flush({ data: [quotationFixture()], total: 21, page: 2, limit: 20, totalPages: 2 });
    expect(store.requestStatus()).toBe('success');
    expect(store.error()).toBeNull();
    expect(store.list()?.page).toBe(2);
    expect(store.list()?.data.length).toBe(1);
  });
  it('cancels private requests and removes cached data when the session closes', () => {
    store.loadOne(QUOTATION_FIXTURE_ID);
    const pending = http.expectOne(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`);
    store.clear();
    expect(pending.cancelled).toBe(true);
    expect(store.selected()).toBeNull();
    expect(store.list()).toBeNull();
    expect(store.requestStatus()).toBe('idle');
    expect(store.error()).toBeNull();
    store.retry();
    http.expectNone(`${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`);
  });

  it('cancels a refresh when a saved reply supplies a newer detail', () => {
    const url = `${API_ENDPOINTS.QUOTATIONS.BASE}/${QUOTATION_FIXTURE_ID}`;
    store.loadOne(QUOTATION_FIXTURE_ID);
    http.expectOne(url).flush(quotationFixture());
    store.retry();
    const refresh = http.expectOne(url);

    const saved = quotationFixture({ status: 'QUOTED', quotedPrice: '950.00' });
    store.updateSelected(saved);

    expect(refresh.cancelled).toBe(true);
    expect(store.selected()).toEqual(saved);
    expect(store.requestStatus()).toBe('success');
    store.retry();
    http.expectOne(url).flush(saved);
  });
});
