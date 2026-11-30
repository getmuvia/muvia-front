import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '@environments/environment';
import { AuthStateService } from '../services/auth-state';
import { ToastService } from '@core/services/toast/toast';
import { SILENT_SESSION_CHECK } from '../models/auth-http-context';

/**
 * Interceptor that handles 401 Unauthorized errors and attaches the Bearer token.
 * Logs out the user and redirects to login page on 401.
 * 
 * During SSR, only throws the error without trying to logout/navigate.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
    const platformId = inject(PLATFORM_ID);
    const router = inject(Router);
    const authState = inject(AuthStateService);
    const toastService = inject(ToastService);

    const session = authState.getSession();
    const apiUrl = environment.apiUrl.replace(/\/+$/, '');
    const isApiRequest = req.url === apiUrl || req.url.startsWith(`${apiUrl}/`);
    const isAuthenticationRequest =
        req.url === `${apiUrl}/auth/login` || req.url === `${apiUrl}/auth/register`;

    if (session && isApiRequest && !isAuthenticationRequest) {
        req = req.clone({
            setHeaders: {
                Authorization: `Bearer ${session.token}`
            }
        });
    }

    return next(req).pipe(
        catchError((error: HttpErrorResponse) => {
            const shouldInvalidateSession =
                error.status === 401 &&
                session &&
                isApiRequest &&
                !isAuthenticationRequest &&
                isPlatformBrowser(platformId);

            if (shouldInvalidateSession
                && authState.invalidateSession(session)
                && !req.context.get(SILENT_SESSION_CHECK)) {
                toastService.warning('Tu sesión ha expirado. Inicia sesión nuevamente.', 6000);
                void router.navigate(['/auth/login']);
            }
            return throwError(() => error);
        })
    );
};
