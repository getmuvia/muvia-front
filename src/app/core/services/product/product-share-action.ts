import { InjectionToken, signal } from '@angular/core';

/** The active product page owns sharing, including native and clipboard feedback. */
export const PRODUCT_SHARE_ACTION = new InjectionToken('Product share action', {
  factory: () => signal<(() => Promise<void>) | null>(null),
});
