import { computed, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { VendorProfile } from '@core/models/user/vendor-profile';
import type { TranslationKey } from '@core/services/i18n/i18n';
import type { AuthResponse, User } from '../models/auth.models';
import { AuthStorageService } from './storage';

export type SessionStatus = 'anonymous' | 'unverified' | 'verifying' | 'verified' | 'unavailable';

export interface SessionSnapshot {
    readonly token: string;
    readonly version: number;
}

@Injectable({
    providedIn: 'root'
})
export class AuthStateService {
    private readonly storage = inject(AuthStorageService);
    private readonly sessionUser = signal<{ token: string; user: User } | null>(null);
    private readonly sessionChange = new Subject<void>();
    private readonly _loading = signal<boolean>(false);
    private readonly _error = signal<TranslationKey | null>(null);
    private readonly _sessionStatus = signal<SessionStatus>('anonymous');
    private sessionVersion = 0;

    readonly currentUser = computed(() => this.sessionUser()?.user ?? null);
    readonly isAuthenticated = computed(() => this.currentUser() !== null);
    readonly isLoading = this._loading.asReadonly();
    readonly error = this._error.asReadonly();
    readonly sessionStatus = this._sessionStatus.asReadonly();
    readonly sessionChanges = this.sessionChange.asObservable();
    readonly isSessionVerified = computed(() =>
        this._sessionStatus() === 'verified' && this.currentUser() !== null
    );

    constructor() {
        const token = this.storage.getToken();
        const user = token ? this.storage.getUser() : null;
        if (token && user) {
            this.sessionUser.set({ token, user });
            this.setSessionStatus('unverified');
        }
    }

    getSession(): SessionSnapshot | null {
        const token = this.storage.getToken();
        return token ? { token, version: this.sessionVersion } : null;
    }

    isCurrentSession(session: SessionSnapshot): boolean {
        return session.version === this.sessionVersion && session.token === this.storage.getToken();
    }

    hasVerifiedSession(): boolean {
        return this.isSessionVerified() && this.sessionUser()?.token === this.storage.getToken();
    }

    startSession({ accessToken, user }: AuthResponse): boolean {
        if (!this.saveVerifiedSession(accessToken, user)) return false;
        this.notifySessionChange();
        return true;
    }

    confirmSession(token: string, user: User, userBeforeVerification: User | null): boolean {
        const current = this.sessionUser();
        const sameAccount = current?.token === token && current.user.id === user.id;
        // A profile save can finish while session verification is in flight.
        const nextUser = sameAccount && current.user !== userBeforeVerification
            ? { ...user, vendorProfile: current.user.vendorProfile }
            : user;
        if (!this.saveVerifiedSession(token, nextUser)) return false;
        if (!sameAccount) this.notifySessionChange();
        return true;
    }

    updateVendorProfile(session: SessionSnapshot, userId: string, vendorProfile: VendorProfile | null): boolean {
        const current = this.sessionUser();
        if (!this.isCurrentSession(session) || current?.token !== session.token || current.user.id !== userId) {
            return false;
        }

        const user = { ...current.user, vendorProfile };
        this.storage.storeUser(user);
        this.sessionUser.set({ token: current.token, user });
        return true;
    }

    /** Invalidates the session that sent the rejected request exactly once. */
    invalidateSession(session: SessionSnapshot): boolean {
        if (!this.isCurrentSession(session)) return false;

        this.endSession();
        return true;
    }

    endSession(): void {
        this.storage.clear();
        this.resetSessionState();
    }

    private resetSessionState(): void {
        this.sessionUser.set(null);
        this.setLoading(false);
        this.clearError();
        this.setSessionStatus('anonymous');
        this.notifySessionChange();
    }

    setSessionStatus(status: SessionStatus): void {
        this._sessionStatus.set(status);
    }

    /**
     * Sets the loading state.
     */
    setLoading(loading: boolean): void {
        this._loading.set(loading);
    }

    /**
     * Sets an error message.
     */
    setError(error: TranslationKey | null): void {
        this._error.set(error);
    }

    /**
     * Clears the error state.
     */
    clearError(): void {
        this._error.set(null);
    }

    private saveVerifiedSession(token: string, user: User): boolean {
        if (!this.storage.store(token, user)) {
            this.resetSessionState();
            return false;
        }
        this.sessionUser.set({ token, user });
        this.setSessionStatus('verified');
        return true;
    }

    private notifySessionChange(): void {
        this.sessionVersion++;
        this.sessionChange.next();
    }
}
