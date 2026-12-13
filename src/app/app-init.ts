import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, PRIMARY_OUTLET, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { AuthService } from '@core/auth/services/auth';
import { MarketService } from '@core/services/market/market';
import { I18nService } from '@core/services/i18n/i18n';
import { NewArrivalsStore } from '@core/services/product/new-arrivals.store';

/**
 * Starts public bootstrap requests without blocking rendering.
 * Protected route guards await the shared session verification separately.
 */
export const appInit = (): void => {
    inject(I18nService);
    const auth = inject(AuthService);
    const market = inject(MarketService);
    const entryPath = inject(Location).path().split(/[?#]/, 1)[0];
    if (!entryPath || entryPath === '/home') {
        const arrivals = inject(NewArrivalsStore);
        const router = inject(Router);
        arrivals.prefetch();
        router.events.pipe(
            filter(event => event instanceof NavigationEnd
                && router.parseUrl(event.urlAfterRedirects).root.children[PRIMARY_OUTLET]?.segments[0]?.path !== 'home'),
            take(1),
            takeUntilDestroyed(),
        ).subscribe(() => arrivals.releasePrefetch());
    }
    void market.initialize();
    void auth.verifySession();
};
