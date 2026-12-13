import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { QUOTATION_FIXTURE_ID, quotationFixture } from '@core/models/quotation/testing/quotation-fixture';
import { QuotationSubmissionService } from './quotation-submission';

describe('QuotationSubmissionService', () => {
  const endpoint = API_ENDPOINTS.QUOTATIONS.BASE;
  const details = {
    productId: 'desk',
    marketCode: 'BO',
    dimensions: { width: 160, depth: 60, height: 75, unit: 'cm' },
    notes: '  More room  ',
  };
  let submission: QuotationSubmissionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [QuotationSubmissionService, provideHttpClient(), provideHttpClientTesting()],
    });
    submission = TestBed.inject(QuotationSubmissionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  it('reuses the request identifier for a retry and assigns a new one after a measurement changes', async () => {
    const first = submission.create('customer', details);
    const failed = http.expectOne({ url: endpoint, method: 'POST' });
    const requestId = failed.request.body.requestId;
    expect(requestId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(failed.request.body.notes).toBe('More room');
    failed.flush({}, { status: 503, statusText: 'Service Unavailable' });
    expect(await first).toEqual({ status: 'failed', message: 'quotations.sendFailed' });

    const retry = submission.create('customer', { ...details, notes: 'More room' });
    const retried = http.expectOne({ url: endpoint, method: 'POST' });
    expect(retried.request.body).toEqual(failed.request.body);
    retried.flush({}, { status: 503, statusText: 'Service Unavailable' });
    await retry;

    const edited = submission.create('customer', {
      ...details,
      dimensions: { ...details.dimensions, width: 170 },
    });
    const changed = http.expectOne({ url: endpoint, method: 'POST' });
    expect(changed.request.body.requestId).not.toBe(requestId);
    expect(changed.request.body.dimensions.width).toBe(170);
    const saved = quotationFixture({ requestedDimensions: { ...details.dimensions, width: 170 } });
    changed.flush(saved);
    expect(await edited).toEqual({ status: 'saved', quotation: saved });
  });

  it('uses secure random bytes to create and reuse a UUID when randomUUID is unavailable', async () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => bytes.fill(0xff));
    vi.stubGlobal('crypto', { getRandomValues });

    const first = submission.create('customer', details);
    const request = http.expectOne(endpoint);
    expect(request.request.body.requestId).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(await first).toEqual({ status: 'failed', message: 'quotations.sendFailed' });

    const retry = submission.create('customer', details);
    const saved = quotationFixture();
    const retried = http.expectOne(endpoint);
    expect(retried.request.body).toEqual(request.request.body);
    retried.flush(saved);
    expect(await retry).toEqual({ status: 'saved', quotation: saved });
    expect(getRandomValues).toHaveBeenCalledOnce();
  });

  it('returns a recoverable failure when neither secure random API is available', async () => {
    vi.stubGlobal('crypto', undefined);

    await expect(submission.create('customer', details)).resolves.toEqual({
      status: 'failed',
      message: 'quotations.requestIdUnavailable',
    });
    http.expectNone(endpoint);
  });

  it('returns the appropriate conflict state for a request and for a seller response', async () => {
    const request = submission.create('customer', details);
    http.expectOne(endpoint).flush({}, { status: 409, statusText: 'Conflict' });
    expect(await request).toEqual({ status: 'failed', message: 'quotations.productChanged' });

    const response = submission.respond(QUOTATION_FIXTURE_ID, {
      status: 'DECLINED',
      price: 0,
      minDays: 0,
      maxDays: 0,
      message: '  That size is unavailable.  ',
    });
    const answer = http.expectOne({ url: `${endpoint}/${QUOTATION_FIXTURE_ID}/response`, method: 'PATCH' });
    expect(answer.request.body).toEqual({ status: 'DECLINED', message: 'That size is unavailable.' });
    answer.flush({}, { status: 409, statusText: 'Conflict' });
    expect(await response).toEqual({ status: 'failed', message: 'quotations.alreadyAnswered' });
  });
});
