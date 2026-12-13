import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterOutlet, RouterStateSnapshot } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import type { UserRole } from '@core/models/user/user-role';
import { routes } from '../../../app.routes';
import { AuthStateService } from '../services/auth-state';
import { AuthService } from '../services/auth';
import { authGuard, guestGuard, vendorGuard } from './auth.guard';

describe('session-aware route guards', () => {
  let verifySession: ReturnType<typeof vi.fn>;
  let currentUser: WritableSignal<{ role: UserRole }>;
  let router: { createUrlTree: ReturnType<typeof vi.fn>; parseUrl: ReturnType<typeof vi.fn> };
  const route = {} as ActivatedRouteSnapshot;
  const state = { url: '/seller/products/create' } as RouterStateSnapshot;

  beforeEach(() => {
    verifySession = vi.fn();
    currentUser = signal({ role: 'vendor' });
    router = { createUrlTree: vi.fn().mockReturnValue('login'), parseUrl: vi.fn().mockReturnValue('home') };
    TestBed.configureTestingModule({ providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: Router, useValue: router },
      { provide: AuthService, useValue: {
        verifySession,
        currentUser,
        getPostAuthRoute: () => '/seller',
      } },
    ] });
  });

  it('waits for verification before allowing a protected route', async () => {
    let resolve!: (verified: boolean) => void;
    verifySession.mockReturnValue(new Promise<boolean>(done => { resolve = done; }));
    const result = TestBed.runInInjectionContext(() => authGuard(route, state));
    expect(router.createUrlTree).not.toHaveBeenCalled();
    resolve(true);
    await expect(result).resolves.toBe(true);
  });

  it('preserves the return URL when a stored session cannot be verified', async () => {
    verifySession.mockResolvedValue(false);
    const result = TestBed.runInInjectionContext(() => authGuard(route, state));
    await expect(result).resolves.toBe('login');
    expect(router.createUrlTree).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { returnUrl: state.url },
    });
  });

  it('does not admit a restored vendor before verification succeeds', async () => {
    verifySession.mockResolvedValue(false);
    await expect(TestBed.runInInjectionContext(() => vendorGuard(route, state))).resolves.toBe('login');
  });

  it('allows a verified account with the API vendor role to access seller pages', async () => {
    verifySession.mockResolvedValue(true);

    await expect(TestBed.runInInjectionContext(() => vendorGuard(route, state))).resolves.toBe(true);
    expect(verifySession).toHaveBeenCalledWith({ refresh: true });
  });

  it.each(['consumer', 'admin'] as const)(
    'redirects a verified %s account away from seller pages',
    async (role) => {
      verifySession.mockResolvedValue(true);
      currentUser.set({ role });
      router.createUrlTree.mockReturnValueOnce('home');

      await expect(TestBed.runInInjectionContext(() => vendorGuard(route, state))).resolves.toBe('home');
      expect(router.createUrlTree).toHaveBeenCalledWith(['/home']);
    },
  );

  it('allows login when verification rejects the restored session', async () => {
    verifySession.mockResolvedValue(false);
    await expect(TestBed.runInInjectionContext(() => guestGuard(route, state))).resolves.toBe(true);
  });

  it('redirects a verified guest to the correct landing page', async () => {
    verifySession.mockResolvedValue(true);
    await expect(TestBed.runInInjectionContext(() => guestGuard(route, state))).resolves.toBe('home');
    expect(router.parseUrl).toHaveBeenCalledWith('/seller');
  });

  it('does not attempt browser session verification during prerendering', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    await expect(TestBed.runInInjectionContext(() => authGuard(route, state))).resolves.toBe(true);
    expect(verifySession).not.toHaveBeenCalled();
  });
});

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class SellerOutlet {}

@Component({ template: '' })
class Page {}

describe('Seller child navigation', () => {
  it('lets an active vendor change pages and sends an expired session back to login', async () => {
    const seller = { id: 'vendor', email: 'vendor@example.test', role: 'vendor' as const };
    const get = vi.fn().mockReturnValue(of(seller));
    const sellerRoute = routes.find(route => route.path === 'seller')!;
    const children = sellerRoute.children!
      .filter(route => ['profile', 'products/create', 'quotations'].includes(route.path ?? ''))
      .map(route => ({ path: route.path, component: Page }));
    TestBed.configureTestingModule({ providers: [
      { provide: HttpClient, useValue: { get } },
      provideRouter([
        { ...sellerRoute, loadComponent: undefined, component: SellerOutlet, children },
        { path: 'auth/login', component: Page },
      ]),
    ] });
    const auth = TestBed.inject(AuthStateService);
    auth.startSession({ accessToken: 'seller-session', user: seller });

    try {
      const harness = await RouterTestingHarness.create('/seller/profile');
      const router = TestBed.inject(Router);
      expect(router.url).toBe('/seller/profile');
      await harness.navigateByUrl('/seller/quotations');
      expect(router.url).toBe('/seller/quotations');
      expect(get).toHaveBeenCalledTimes(2);

      get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })));
      await harness.navigateByUrl('/seller/products/create');
      expect(router.parseUrl(router.url).queryParams['returnUrl']).toBe('/seller/products/create');
      expect(router.url.split('?')[0]).toBe('/auth/login');
      expect(auth.currentUser()).toBeNull();
    } finally {
      auth.endSession();
    }
  });
});
