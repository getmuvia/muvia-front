import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStorageService } from '@core/auth/services/storage';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { AUTH_ROUTES } from '../auth.routes';

@Component({ template: '' })
class CatalogPage {}

describe('Login form feedback', () => {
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
          { path: 'products', component: CatalogPage },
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
});
