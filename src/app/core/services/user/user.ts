import { computed, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { defer, finalize, Observable, Subscription, tap } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';
import { RETRY_AS_GUEST } from '@core/auth/models/auth-http-context';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { invalidResourcePath, uuidPathSegment } from '@core/constants/resource-path';
import type {
  VendorResponse,
  UpdateVendorProfilePayload,
} from '@core/models/user/vendor-profile';
import type { User } from '@core/auth/models/auth.models';
import { LoggerService } from '../logger/logger';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { getErrorMessage } from '@core/models/errors/api-error.model';
import type { TranslationKey } from '@core/services/i18n/i18n';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly logger = inject(LoggerService);
  private readonly authState = inject(AuthStateService);
  private vendorProfileRequest: Subscription | null = null;

  readonly vendorProfile = computed(() => this.authState.currentUser()?.vendorProfile ?? null);
  private readonly _isVendorProfileLoading = signal(false);
  readonly isVendorProfileLoading = this._isVendorProfileLoading.asReadonly();
  private readonly _vendorProfileError = signal<TranslationKey | null>(null);
  readonly vendorProfileError = this._vendorProfileError.asReadonly();

  constructor() {
    this.authState.sessionChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.resetProfileRefresh();
    });
  }

  updateProfile(data: UpdateVendorProfilePayload): Observable<User> {
    return defer(() => {
      const session = this.authState.getSession();
      return this.http
        .patch<User>(API_ENDPOINTS.USERS.ME, data, {
          context: createHttpErrorFeedbackContext('local'),
        })
        .pipe(
          tap(({ id, vendorProfile }) => {
            if (session && vendorProfile !== undefined &&
                this.authState.updateVendorProfile(session, id, vendorProfile)) {
              this.resetProfileRefresh();
            }
          }),
        );
    });
  }

  getPublicVendorProfile(userId: string): Observable<VendorResponse> {
    const segment = uuidPathSegment(userId);
    if (!segment) return invalidResourcePath();
    return this.http
      .get<VendorResponse>(`${API_ENDPOINTS.USERS.VENDOR}/${segment}`, {
        context: createHttpErrorFeedbackContext('none').set(RETRY_AS_GUEST, true),
      });
  }

  /**
   * Stale-While-Revalidate strategy for loading profile
   */
  loadVendorProfile(userId: string): void {
    const session = this.authState.getSession();
    if (!session || this.authState.currentUser()?.id !== userId) return;

    this.vendorProfileRequest?.unsubscribe();
    this._isVendorProfileLoading.set(true);
    this._vendorProfileError.set(null);

    const request = this.getPublicVendorProfile(userId)
      .pipe(
        finalize(() => {
          this._isVendorProfileLoading.set(false);
          this.vendorProfileRequest = null;
        }),
      )
      .subscribe({
        next: ({ id, vendorProfile }) => {
          this.authState.updateVendorProfile(session, id, { ...this.vendorProfile(), ...vendorProfile });
        },
        error: (error: HttpErrorResponse) => {
          if (!this.authState.isCurrentSession(session)) return;

          this.logger.error('Background profile refresh failed', error, 'UserService');
          this._vendorProfileError.set(
            getErrorMessage(error, 'errors.weCouldNotLoadYourBusinessInformation'),
          );
        },
      });
    this.vendorProfileRequest = request.closed ? null : request;
  }

  private resetProfileRefresh(): void {
    this.vendorProfileRequest?.unsubscribe();
    this.vendorProfileRequest = null;
    this._isVendorProfileLoading.set(false);
    this._vendorProfileError.set(null);
  }
}
