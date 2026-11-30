import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { errorInterceptor } from '@core/interceptors/error.interceptor';
import { USER_ROLES } from '@core/models/user/user-role';
import { ToastService } from '@core/services/toast/toast';
import { environment } from '@environments/environment';
import { AuthStateService } from '../services/auth-state';
import { AuthStorageService } from '../services/storage';
import { authInterceptor } from './auth.interceptor';
import { SILENT_SESSION_CHECK } from '../models/auth-http-context';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';

describe('authInterceptor', () => {
  const user = { id: 'seller-id', email: 'seller@example.com', role: USER_ROLES.VENDOR };
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let storage: AuthStorageService;
  let authState: AuthStateService;
  let navigate: ReturnType<typeof vi.fn>;
  let toastWarning: ReturnType<typeof vi.fn>;
  let toastError: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    navigate = vi.fn().mockResolvedValue(true);
    toastWarning = vi.fn();
    toastError = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: Router,
          useValue: { navigate },
        },
        {
          provide: ToastService,
          useValue: {
            warning: toastWarning,
            error: toastError,
          },
        },
      ],
    });

    storage = TestBed.inject(AuthStorageService);
    storage.store('active-token', user);
    authState = TestBed.inject(AuthStateService);
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    storage.clear();
    httpTesting.verify();
  });

  it('should emit one logout flow for concurrent 401 responses', () => {
    const requestUrl = `${environment.apiUrl}/products`;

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
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    expect(toastError).not.toHaveBeenCalled();
  });

  it.each(['new-token', 'active-token'])(
    'keeps a replacement session using %s when an older request returns 401',
    (replacementToken) => {
      const requestUrl = `${environment.apiUrl}/products`;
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

  it('should preserve the session when the API returns a transient error', () => {
    const requestUrl = `${environment.apiUrl}/products`;

    http.get(requestUrl).subscribe({ error: () => undefined });
    httpTesting.expectOne(requestUrl).flush(
      { message: 'Service unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(storage.getToken()).toBe('active-token');
    expect(authState.currentUser()).toEqual(user);
    expect(toastWarning).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledOnce();
  });

  it('invalidates a failed background session check without redirecting public pages', () => {
    const requestUrl = `${environment.apiUrl}/users/me`;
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
