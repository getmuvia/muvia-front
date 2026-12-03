import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { USER_ROLES } from '@core/models/user/user-role';
import type { AuthResponse, LoginData, RegisterData, User } from '../models/auth.models';
import { AuthStateService, type SessionSnapshot } from './auth-state';
import { parseAuthError } from './auth-error';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { I18nService } from '@core/services/i18n/i18n';
import { SILENT_SESSION_CHECK } from '../models/auth-http-context';

const SESSION_VERIFICATION_TIMEOUT_MS = 5000;

type LoginResult = { success: true } | { success: false; message: string };

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly state = inject(AuthStateService);
  private readonly i18n = inject(I18nService);

  readonly currentUser = this.state.currentUser;
  readonly isAuthenticated = this.state.isAuthenticated;
  readonly isLoading = this.state.isLoading;
  readonly error = this.state.error;
  readonly sessionStatus = this.state.sessionStatus;
  readonly isSessionVerified = this.state.isSessionVerified;

  private pendingVerification: {
    session: SessionSnapshot;
    promise: Promise<boolean>;
  } | null = null;

  /**
   * Login with credentials.
   */
  async login(credentials: LoginData): Promise<LoginResult> {
    this.state.setLoading(true);

    try {
      const response = await firstValueFrom(
        this.http.post<AuthResponse>(API_ENDPOINTS.AUTH.LOGIN, credentials, {
          context: createHttpErrorFeedbackContext('local'),
        })
      );
      return this.state.startSession(response)
        ? { success: true }
        : { success: false, message: this.i18n.t('auth.sessionStorageUnavailable') };
    } catch (error) {
      return { success: false, message: parseAuthError(error) };
    } finally {
      this.state.setLoading(false);
    }
  }

  /**
   * Register a new user.
   */
  async register(data: RegisterData): Promise<boolean> {
    this.state.setLoading(true);
    this.state.clearError();

    try {
      const response = await firstValueFrom(
        this.http.post<AuthResponse>(API_ENDPOINTS.AUTH.REGISTER, data, {
          context: createHttpErrorFeedbackContext('local'),
        })
      );
      if (this.state.startSession(response)) return true;
      this.state.setError(this.i18n.t('auth.sessionStorageUnavailable'));
      return false;
    } catch (error) {
      this.state.setError(parseAuthError(error));
      return false;
    } finally {
      this.state.setLoading(false);
    }
  }

  /**
   * Logout the current user.
   */
  logout(): void {
    this.state.endSession();
  }

  /**
   * Return the landing route appropriate for the authenticated user's role.
   */
  getPostAuthRoute(): string {
    return this.currentUser()?.role === USER_ROLES.VENDOR ? '/seller' : '/home';
  }

  /**
   * Verify the current session with the backend.
   * A confirmed 401 invalidates the active token. Transient failures preserve
   * the stored credentials but do not grant access to protected routes.
   * Initializers and guards share the same in-flight verification.
   */
  verifySession(): Promise<boolean> {
    const session = this.state.getSession();
    if (!session) {
      return Promise.resolve(false);
    }

    if (this.state.hasVerifiedSession()) return Promise.resolve(true);
    if (this.pendingVerification && this.state.isCurrentSession(this.pendingVerification.session)) {
      return this.pendingVerification.promise;
    }

    this.state.setSessionStatus('verifying');
    const promise = this.checkSession(session);
    this.pendingVerification = { session, promise };
    void promise.then(() => {
      if (this.pendingVerification?.promise === promise) {
        this.pendingVerification = null;
      }
    });
    return promise;
  }

  private async checkSession(session: SessionSnapshot): Promise<boolean> {
    const userBeforeVerification = this.currentUser();
    try {
      const user = await firstValueFrom(
        this.http.get<User>(API_ENDPOINTS.USERS.ME, {
          context: createHttpErrorFeedbackContext('none', { expectedStatuses: [401] })
            .set(SILENT_SESSION_CHECK, true),
          transferCache: false,
        }).pipe(timeout({ first: SESSION_VERIFICATION_TIMEOUT_MS }))
      );
      if (!this.state.isCurrentSession(session)) return this.state.hasVerifiedSession();
      return this.state.confirmSession(session.token, user, userBeforeVerification);
    } catch (error) {
      if (!this.state.isCurrentSession(session)) return this.state.hasVerifiedSession();
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.state.invalidateSession(session);
        return false;
      }

      this.state.setSessionStatus('unavailable');
      return false;
    }
  }
}
