import { Injectable, signal } from '@angular/core';
import type { TranslationKey } from '@core/services/i18n/i18n';

export type ToastType = 'success' | 'error' | 'warning';

export interface Toast {
    readonly id: number;
    readonly message: TranslationKey;
    readonly type: ToastType;
}

@Injectable({
    providedIn: 'root'
})
export class ToastService {
    private readonly activeToasts = signal<readonly Toast[]>([]);
    private nextId = 0;

    readonly toasts = this.activeToasts.asReadonly();

    private show(message: TranslationKey, type: ToastType, duration: number): void {
        const isDuplicate = this.activeToasts().some(toast =>
            toast.type === type && toast.message === message
        );
        if (isDuplicate) return;

        const id = ++this.nextId;
        const toast: Toast = { id, message, type };

        this.activeToasts.update(current => [...current, toast]);

        if (duration > 0) {
            setTimeout(() => this.remove(id), duration);
        }
    }

    success(message: TranslationKey, duration = 4000): void {
        this.show(message, 'success', duration);
    }

    error(message: TranslationKey, duration = 6000): void {
        this.show(message, 'error', duration);
    }

    warning(message: TranslationKey, duration = 6000): void {
        this.show(message, 'warning', duration);
    }

    remove(id: number): void {
        this.activeToasts.update(current => current.filter(t => t.id !== id));
    }
}
