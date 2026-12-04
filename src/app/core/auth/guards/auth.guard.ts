import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { USER_ROLES } from '@core/models/user/user-role';
import { AuthService } from '../services/auth';

/**
 * Guard that protects routes requiring authentication.
 * Redirects to login if user is not authenticated.
 * 
 * During SSR, allows navigation since localStorage is not available.
 * The actual validation happens after hydration on the client.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
    const platformId = inject(PLATFORM_ID);
    const authService = inject(AuthService);
    const router = inject(Router);

    // During SSR, allow navigation - validation happens on the client
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    if (await authService.verifySession()) {
        return true;
    }

    return router.createUrlTree(['/auth/login'], {
        queryParams: { returnUrl: state.url },
    });
};

/**
 * Guard that prevents authenticated users from accessing guest-only pages.
 * Redirects to home if user is already authenticated.
 * 
 * During SSR, allows navigation since localStorage is not available.
 * The actual validation happens after hydration on the client.
 */
export const guestGuard: CanActivateFn = async () => {
    const platformId = inject(PLATFORM_ID);
    const authService = inject(AuthService);
    const router = inject(Router);

    // During SSR, allow navigation - validation happens on the client
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    if (!await authService.verifySession()) {
        return true;
    }

    return router.parseUrl(authService.getPostAuthRoute());
};

/**
 * Guard that restricts seller pages to vendor accounts.
 */
export const vendorGuard: CanActivateChildFn = async (_route, state) => {
    const platformId = inject(PLATFORM_ID);
    const authService = inject(AuthService);
    const router = inject(Router);

    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    const verified = await authService.verifySession({ refresh: true });
    const user = verified ? authService.currentUser() : null;
    if (!user) {
        return router.createUrlTree(['/auth/login'], {
            queryParams: { returnUrl: state.url },
        });
    }

    return user.role === USER_ROLES.VENDOR
        ? true
        : router.createUrlTree(['/home']);
};
