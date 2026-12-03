import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, type ActivatedRouteSnapshot } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '@environments/environment';
import { AuthStateService } from '../services/auth-state';
import { ToastService } from '@core/services/toast/toast';
import { RETRY_AS_GUEST, SILENT_SESSION_CHECK } from '../models/auth-http-context';
import { getCredentialRequestKind } from '../models/credential-request';

/** Adds the active session token to API requests and handles its expiration. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
    const apiUrl = environment.apiUrl.replace(/\/+$/, '');
    const isApiRequest = request.url === apiUrl || request.url.startsWith(`${apiUrl}/`);
    if (!isApiRequest || getCredentialRequestKind(request)) return next(request);

    const authState = inject(AuthStateService);
    const session = authState.getSession();
    if (!session) return next(request);

    const platformId = inject(PLATFORM_ID);
    const router = inject(Router);
    const toastService = inject(ToastService);

    const authenticatedRequest = request.clone({
        setHeaders: { Authorization: `Bearer ${session.token}` },
    });

    return next(authenticatedRequest).pipe(
        catchError((error: unknown) => {
            if (!(error instanceof HttpErrorResponse) || error.status !== 401 ||
                !isPlatformBrowser(platformId)) {
                return throwError(() => error);
            }

            const invalidated = authState.invalidateSession(session);
            if (invalidated && !request.context.get(SILENT_SESSION_CHECK)
                && requiresSession(router.routerState.snapshot.root)) {
                toastService.warning('Tu sesión ha expirado. Inicia sesión nuevamente.', 6000);
                void router.navigate(['/auth/login'], {
                    queryParams: { returnUrl: router.url },
                    replaceUrl: true,
                });
            }

            if (request.method === 'GET' && request.context.get(RETRY_AS_GUEST)
                && !authState.getSession()) {
                return next(request.clone({ headers: request.headers.delete('Authorization') }));
            }

            return throwError(() => error);
        })
    );
};

function requiresSession(route: ActivatedRouteSnapshot): boolean {
    return route.data['requiresSession'] === true || route.children.some(requiresSession);
}
