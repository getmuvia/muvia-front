import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStorageService } from '@core/auth/services/storage';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { AUTH_ROUTES } from '../auth.routes';

@Component({ template: '' })
class CatalogPage {}

describe('Login form feedback', () => {
  const productId = 'c0c31ab6-5562-4aca-b284-c1906f4d7ff6';
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.removeItem('muvia.language');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'auth', children: AUTH_ROUTES },
          { path: 'home', component: CatalogPage },
          { path: 'products', component: CatalogPage },
          { path: 'products/:id', component: CatalogPage },
          { path: 'seller', component: CatalogPage },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthStorageService).clear();
    harness = await RouterTestingHarness.create('/auth/login');
  });

  afterEach(() => http.verify());

  function submitButton(): HTMLButtonElement {
    return harness.routeNativeElement!
      .querySelector<HTMLButtonElement>('app-login button[type="submit"]')!;
  }

  function submitLogin(): TestRequest {
    submitButton().click();
    return http.expectOne({ method: 'POST', url: API_ENDPOINTS.AUTH.LOGIN });
  }

  async function rejectLogin(request: TestRequest): Promise<void> {
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function errorAlert(): HTMLElement | null {
    return harness.routeNativeElement!.querySelector('app-login [role="alert"]');
  }

  it('starts a fresh visit without the error from a failed login', async () => {
    await rejectLogin(submitLogin());
    expect(errorAlert()?.textContent).toContain('Credenciales inválidas.');

    await harness.navigateByUrl('/products');
    await harness.navigateByUrl('/auth/login');
    expect(errorAlert()).toBeNull();

    await rejectLogin(submitLogin());
    expect(errorAlert()?.textContent).toContain('Credenciales inválidas.');
  });

  it('does not show a late failure on a newly opened login form', async () => {
    const previousAttempt = submitLogin();

    await harness.navigateByUrl('/products');
    await harness.navigateByUrl('/auth/login');
    await rejectLogin(previousAttempt);

    expect(errorAlert()).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });

  async function signInWithReturnUrl(returnUrl: string, role: 'consumer' | 'vendor'): Promise<string> {
    await harness.navigateByUrl(`/auth/login?returnUrl=${encodeURIComponent(returnUrl)}`);
    submitLogin().flush({ accessToken: 'new-session', user: { id: 'shopper', email: 'user@example.test', role } });
    await harness.fixture.whenStable();
    return TestBed.inject(Router).url;
  }

  it('preserves query parameters and fragments on a valid product return', async () => {
    const destination = `/products/${productId}?quote=1&source=gallery#dimensions`;
    expect(await signInWithReturnUrl(destination, 'consumer')).toBe(destination);
  });

  it.each(['/auth/login', '/products/incomplete-id', '/unknown', '/seller/profile', 'https://example.test/products'])(
    'uses the shopper home for an inadmissible return to %s',
    async destination => {
      expect(await signInWithReturnUrl(destination, 'consumer')).toBe('/home');
    },
  );

  it('uses the seller landing page for a login return', async () => {
    expect(await signInWithReturnUrl('/auth/login', 'vendor')).toBe('/seller');
  });
});
