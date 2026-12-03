import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { I18nService } from '@core/services/i18n/i18n';
import type { AuthResponse, LoginData } from '../models/auth.models';
import { AuthService } from './auth';
import { AuthStateService } from './auth-state';

describe('Auth session persistence', () => {
  const tokenKey = 'auth_token';
  const userKey = 'auth_user';
  const credentials: LoginData = { email: 'buyer@example.test', password: 'example-password' };
  const response: AuthResponse = {
    accessToken: 'test-token',
    user: { id: 'buyer', email: credentials.email, role: 'consumer' },
  };
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.removeItem(tokenKey);
    localStorage.removeItem(userKey);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(tokenKey);
    localStorage.removeItem(userKey);
    http.verify();
  });

  it('starts anonymously when the browser blocks storage reads', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    });

    const auth = TestBed.inject(AuthService);
    expect(auth.sessionStatus()).toBe('anonymous');
    expect(auth.currentUser()).toBeNull();
    await expect(auth.verifySession()).resolves.toBe(false);
    http.expectNone(API_ENDPOINTS.USERS.ME);
  });

  it.each(['{', 'null', '[]', ''])('clears credentials paired with an invalid identity %s', async (value) => {
    localStorage.setItem(tokenKey, response.accessToken);
    localStorage.setItem(userKey, value);

    const auth = TestBed.inject(AuthService);
    expect(auth.sessionStatus()).toBe('anonymous');
    expect(auth.currentUser()).toBeNull();
    expect(localStorage.getItem(tokenKey)).toBeNull();
    expect(localStorage.getItem(userKey)).toBeNull();
    await expect(auth.verifySession()).resolves.toBe(false);
    http.expectNone(API_ENDPOINTS.USERS.ME);
  });

  it('reports a partial write as a sign-in failure and allows retry after storage recovers', async () => {
    const auth = TestBed.inject(AuthService);
    const setItem = Storage.prototype.setItem;
    const blockedWrite = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage, key: string, value: string,
    ) {
      if (key === tokenKey) throw new DOMException('Storage is blocked', 'QuotaExceededError');
      setItem.call(this, key, value);
    });

    const failed = auth.login(credentials);
    http.expectOne({ method: 'POST', url: API_ENDPOINTS.AUTH.LOGIN }).flush(response);
    await expect(failed).resolves.toEqual({
      success: false,
      message: TestBed.inject(I18nService).t('auth.sessionStorageUnavailable'),
    });
    expect(auth.sessionStatus()).toBe('anonymous');
    expect(auth.currentUser()).toBeNull();
    expect(auth.isLoading()).toBe(false);
    expect(localStorage.getItem(userKey)).toBeNull();
    expect(localStorage.getItem(tokenKey)).toBeNull();

    blockedWrite.mockRestore();
    const retried = auth.login(credentials);
    http.expectOne({ method: 'POST', url: API_ENDPOINTS.AUTH.LOGIN }).flush(response);
    await expect(retried).resolves.toEqual({ success: true });
    expect(auth.isSessionVerified()).toBe(true);
    expect(auth.currentUser()).toEqual(response.user);
  });

  it('ignores a token when storage prevents its removal during sign-out', () => {
    const state = TestBed.inject(AuthStateService);
    expect(state.startSession(response)).toBe(true);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    });

    state.endSession();

    expect(state.currentUser()).toBeNull();
    expect(state.getSession()).toBeNull();
    expect(state.sessionStatus()).toBe('anonymous');
  });
});
