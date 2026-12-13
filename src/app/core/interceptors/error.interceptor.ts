import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { getCredentialRequestKind } from '@core/auth/models/credential-request';
import { ToastService } from '@core/services/toast/toast';
import { toAppError } from '@core/models/errors/api-error.model';
import { HTTP_ERROR_FEEDBACK } from '@core/models/errors/http-error-feedback';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
    const toastService = inject(ToastService);
    const isCredentialRequest = getCredentialRequestKind(req) !== null;
    const errorFeedback = req.context.get(HTTP_ERROR_FEEDBACK);

    return next(req).pipe(
        tap({
            error: (error: HttpErrorResponse) => {
                // Authentication owns 401 presentation so concurrent failures
                // produce a single logout, redirect and notification.
                const isSessionUnauthorized =
                    error.status === 401 && req.headers.has('Authorization');
                if (isCredentialRequest || errorFeedback !== 'global' || isSessionUnauthorized) return;

                toastService.error(toAppError(error).message);
            }
        })
    );
};
