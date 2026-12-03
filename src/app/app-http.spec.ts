import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { SILENT_SESSION_CHECK } from '@core/auth/models/auth-http-context';
import { AuthStateService } from '@core/auth/services/auth-state';
import { AuthStorageService } from '@core/auth/services/storage';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { CORRELATION_ID_HEADER } from '@core/constants/http-headers';
import { toAppError } from '@core/models/errors/api-error.model';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { USER_ROLES } from '@core/models/user/user-role';
import { ErrorTelemetryService } from '@core/observability/error-telemetry';
import { ProductService } from '@core/services/product/product';
import { ToastService } from '@core/services/toast/toast';
import { appConfig, appHttpProviders } from './app.config';

describe('application HTTP interceptors', () => {
  const user = { id: 'seller-id', email: 'seller@example.com', role: USER_ROLES.VENDOR };
  const includedCorrelationId = '00000000-0000-4000-8000-000000000000';
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let storage: AuthStorageService;
  let authState: AuthStateService;
  let navigate: ReturnType<typeof vi.fn>;
  let toastWarning: ReturnType<typeof vi.fn>;
  let toastError: ReturnType<typeof vi.fn>;
  let captureHttpFailure: ReturnType<typeof vi.fn>;
  let routeData: { requiresSession: boolean };

  beforeEach(() => {
    navigate = vi.fn().mockResolvedValue(true);
    toastWarning = vi.fn();
    toastError = vi.fn();
    captureHttpFailure = vi.fn();
    routeData = { requiresSession: false };

    TestBed.configureTestingModule({
      providers: [
        appHttpProviders,
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: Router,
          useValue: {
            navigate,
            url: '/seller/profile?from=catalog',
            routerState: { snapshot: { root: { data: {}, children: [{ data: routeData, children: [] }] } } },
          },
        },
        {
          provide: ToastService,
          useValue: {
            warning: toastWarning,
            error: toastError,
          },
        },
        { provide: ErrorTelemetryService, useValue: { captureHttpFailure } },
      ],
    });

    storage = TestBed.inject(AuthStorageService);
    authState = TestBed.inject(AuthStateService);
    authState.startSession({ accessToken: 'active-token', user });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    storage.clear();
    httpTesting.verify();
  });

  it('should emit one logout flow for concurrent 401 responses in a protected route', () => {
    routeData.requiresSession = true;
    const requestUrl = API_ENDPOINTS.PRODUCTS.MY_PRODUCTS;

    http.get(requestUrl).subscribe({ error: () => undefined });
    http.get(requestUrl).subscribe({ error: () => undefined });

    const requests = httpTesting.match(requestUrl);
    expect(requests).toHaveLength(2);
    for (const request of requests) {
      expect(request.request.headers.get('Authorization')).toBe('Bearer active-token');
      request.flush(
        { message: 'Unauthorized' },
        { status: 401, statusText: 'Unauthorized' },
      );
    }

    expect(authState.currentUser()).toBeNull();
    expect(storage.getToken()).toBeNull();
    expect(storage.getUser()).toBeNull();
    expect(toastWarning).toHaveBeenCalledOnce();
    expect(toastWarning).toHaveBeenCalledWith(
      'Tu sesión ha expirado. Inicia sesión nuevamente.',
      6000,
    );
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { returnUrl: '/seller/profile?from=catalog' },
      replaceUrl: true,
    });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('clears the session once and recovers concurrent catalog reads as a guest', () => {
    const catalog = TestBed.inject(ProductService);
    const sessionChanged = vi.fn();
    authState.sessionChanges.subscribe(sessionChanged);
    const results = vi.fn();
    catalog.searchProducts({ search: '', marketCode: 'BO' }).subscribe(results);
    catalog.searchProducts({ search: '', marketCode: 'PE' }).subscribe(results);

    const authenticated = httpTesting.match((request) => request.url === API_ENDPOINTS.PRODUCTS.BASE);
    expect(authenticated).toHaveLength(2);
    for (const request of authenticated) {
      expect(request.request.headers.get('Authorization')).toBe('Bearer active-token');
      request.flush({}, { status: 401, statusText: 'Unauthorized' });
    }

    const guest = httpTesting.match((request) => request.url === API_ENDPOINTS.PRODUCTS.BASE);
    expect(guest.map(({ request }) => request.params.get('marketCode'))).toEqual(['BO', 'PE']);
    for (const request of guest) {
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    }
    expect(results).toHaveBeenCalledTimes(2);
    expect(sessionChanged).toHaveBeenCalledOnce();
    expect(storage.getToken()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('does not replay a protected write from a public page after an expired session', () => {
    const url = API_ENDPOINTS.QUOTATIONS.BASE;
    const error = vi.fn();
    http.post(url, {}).subscribe({ error });

    httpTesting.expectOne({ url, method: 'POST' }).flush({}, {
      status: 401, statusText: 'Unauthorized',
    });

    expect(storage.getToken()).toBeNull();
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 401 }));
    expect(navigate).not.toHaveBeenCalled();
    httpTesting.expectNone(url);
  });

  it.each(['new-token', 'active-token'])(
    'keeps a replacement session using %s when an older request returns 401',
    (replacementToken) => {
      routeData.requiresSession = true;
      const requestUrl = API_ENDPOINTS.PRODUCTS.MY_PRODUCTS;
      http.get(requestUrl).subscribe({ error: () => undefined });
      const request = httpTesting.expectOne(requestUrl);
      const replacementUser = { ...user, id: 'replacement-id' };
      authState.startSession({ accessToken: replacementToken, user: replacementUser });

      request.flush({}, { status: 401, statusText: 'Unauthorized' });

      expect(storage.getToken()).toBe(replacementToken);
      expect(authState.currentUser()).toEqual(replacementUser);
      expect(authState.isSessionVerified()).toBe(true);
      expect(toastWarning).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it('sends authorization and a correlation ID on a seller GET and reports its server failure', () => {
    expect(appConfig.providers).toContain(appHttpProviders);
    const requestUrl = API_ENDPOINTS.PRODUCTS.MY_PRODUCTS;
    const normalizeFailure = vi.fn((error: unknown) => toAppError(error));

    http.get(requestUrl).subscribe({ error: normalizeFailure });
    const request = httpTesting.expectOne({ method: 'GET', url: requestUrl });
    const correlationId = request.request.headers.get(CORRELATION_ID_HEADER);
    expect(request.request.headers.get('Authorization')).toBe('Bearer active-token');
    expect(correlationId).toMatch(/^[0-9a-f-]{36}$/i);

    request.flush(
      { message: 'Service unavailable' },
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { [CORRELATION_ID_HEADER]: correlationId ?? '' },
      },
    );

    expect(storage.getToken()).toBe('active-token');
    expect(authState.currentUser()).toEqual(user);
    expect(toastWarning).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledOnce();
    expect(normalizeFailure).toHaveReturnedWith(expect.objectContaining({ correlationId }));
    expect(captureHttpFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: 503 }),
      request.request,
      correlationId,
    );
  });

  it.each([
    { url: API_ENDPOINTS.AUTH.LOGIN, status: 401, statusText: 'Unauthorized' },
    { url: API_ENDPOINTS.AUTH.REGISTER, status: 409, statusText: 'Conflict' },
  ])('lets the credential caller handle an expected POST failure at $url', ({ url, status, statusText }) => {
    const handleError = vi.fn();
    http.post(url, {}, {
      headers: { [CORRELATION_ID_HEADER]: includedCorrelationId },
    }).subscribe({ error: handleError });

    const request = httpTesting.expectOne({ method: 'POST', url });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.headers.get(CORRELATION_ID_HEADER)).toBe(includedCorrelationId);
    request.flush({}, { status, statusText });

    expect(handleError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status }));
    expect(storage.getToken()).toBe('active-token');
    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(captureHttpFailure).not.toHaveBeenCalled();
  });

  it('uses standard API handling for a GET to a credential URL', () => {
    const url = API_ENDPOINTS.AUTH.LOGIN;
    http.get(url).subscribe({ error: () => undefined });

    const request = httpTesting.expectOne({ method: 'GET', url });
    const correlationId = request.request.headers.get(CORRELATION_ID_HEADER);
    expect(request.request.headers.get('Authorization')).toBe('Bearer active-token');
    expect(correlationId).toMatch(/^[0-9a-f-]{36}$/i);
    request.flush({}, { status: 400, statusText: 'Bad Request' });

    expect(toastError).toHaveBeenCalledOnce();
    expect(captureHttpFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: 400 }),
      request.request,
      correlationId,
    );
  });

  it('invalidates a failed background session check without redirecting public pages', () => {
    const requestUrl = API_ENDPOINTS.USERS.ME;
    http.get(requestUrl, {
      context: createHttpErrorFeedbackContext('none', { expectedStatuses: [401] })
        .set(SILENT_SESSION_CHECK, true),
    }).subscribe({ error: () => undefined });

    httpTesting.expectOne(requestUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(storage.getToken()).toBeNull();
    expect(authState.currentUser()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });
});
