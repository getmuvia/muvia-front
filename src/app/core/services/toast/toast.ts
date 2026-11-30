import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
    readonly id: number;
    readonly message: string;
    readonly type: ToastType;
}

@Injectable({
    providedIn: 'root'
})
export class ToastService {
    private readonly activeToasts = signal<readonly Toast[]>([]);
    private nextId = 0;

    readonly toasts = this.activeToasts.asReadonly();

    show(message: string, type: ToastType = 'info', duration = 3000): void {
        const normalizedMessage = message.trim();
        if (!normalizedMessage) return;

        const isDuplicate = this.activeToasts().some(toast =>
            toast.type === type && toast.message === normalizedMessage
        );
        if (isDuplicate) return;

        const id = ++this.nextId;
        const toast: Toast = { id, message: normalizedMessage, type };

        this.activeToasts.update(current => [...current, toast]);

        if (duration > 0) {
            setTimeout(() => this.remove(id), duration);
        }
    }

    success(message: string, duration = 4000): void {
        this.show(message, 'success', duration);
    }

    error(message: string, duration = 6000): void {
        this.show(message, 'error', duration);
    }

    info(message: string, duration = 4000): void {
        this.show(message, 'info', duration);
    }

    warning(message: string, duration = 6000): void {
        this.show(message, 'warning', duration);
    }

    remove(id: number): void {
        this.activeToasts.update(current => current.filter(t => t.id !== id));
    }
}
