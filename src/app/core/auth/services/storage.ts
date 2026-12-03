import { inject, PLATFORM_ID, Injectable } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { USER_ROLES } from '@core/models/user/user-role';
import type { User } from '../models/auth.models';

const AUTH_TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

@Injectable({
    providedIn: 'root'
})
export class AuthStorageService {
    private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
    private ignoreStoredSession = false;

    store(token: string, user: User): boolean {
        if (!this.browser) return false;

        try {
            localStorage.setItem(USER_KEY, JSON.stringify(user));
            localStorage.setItem(AUTH_TOKEN_KEY, token);
            this.ignoreStoredSession = false;
            return true;
        } catch {
            this.clear();
            return false;
        }
    }

    storeUser(user: User): void {
        if (!this.browser) return;

        try {
            localStorage.setItem(USER_KEY, JSON.stringify(user));
        } catch {
            // The verified profile remains available for the current session.
        }
    }

    clear(): void {
        if (!this.browser) return;

        const tokenRemoved = this.removeItem(AUTH_TOKEN_KEY);
        const userRemoved = this.removeItem(USER_KEY);
        this.ignoreStoredSession = !tokenRemoved || !userRemoved;
    }

    getToken(): string | null {
        return this.getItem(AUTH_TOKEN_KEY);
    }

    getUser(): User | null {
        const userJson = this.getItem(USER_KEY);
        if (userJson === null) return null;

        try {
            const value: unknown = JSON.parse(userJson);
            if (isStoredUser(value)) return value;
        } catch {
            // An unusable identity must not leave its token behind.
        }
        this.clear();
        return null;
    }

    private getItem(key: string): string | null {
        if (!this.browser || this.ignoreStoredSession) return null;

        try {
            return localStorage.getItem(key);
        } catch {
            return null;
        }
    }

    private removeItem(key: string): boolean {
        try {
            localStorage.removeItem(key);
            return true;
        } catch {
            return false;
        }
    }
}

function isStoredUser(value: unknown): value is User {
    return typeof value === 'object' && value !== null
        && 'id' in value && typeof value.id === 'string' && value.id.length > 0
        && 'email' in value && typeof value.email === 'string'
        && 'role' in value && Object.values(USER_ROLES).some(role => role === value.role);
}
