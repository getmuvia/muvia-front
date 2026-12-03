import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RETRY_AS_GUEST } from '@core/auth/models/auth-http-context';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import type { Market, StorefrontBootstrap } from '@core/models/market/market';
import { I18nService } from '@core/services/i18n/i18n';

const MARKET_STORAGE_KEY = 'muvia.market';
const BOLIVIA_MARKET: Market = {
  code: 'BO',
  name: 'Bolivia',
  regionCode: 'SOUTH_AMERICA',
  defaultLocale: 'es-BO',
  supportedLocales: ['es-BO'],
  currencyCode: 'BOB',
  flagEmoji: '🇧🇴',
  timeZones: ['America/La_Paz'],
  isActive: true,
  isDefault: true,
  sortOrder: 10,
};

@Injectable({ providedIn: 'root' })
export class MarketService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly i18n = inject(I18nService);
  private readonly availableMarkets = signal<readonly Market[]>([BOLIVIA_MARKET]);
  private readonly currentMarket = signal<Market>(BOLIVIA_MARKET);
  private selectionRevision = 0;

  readonly markets = this.availableMarkets.asReadonly();
  readonly selectedMarket = this.currentMarket.asReadonly();
  readonly locale = computed(() => `${this.i18n.language()}-${this.selectedMarket().code}`);

  flagAssetUrl(marketCode: string): string {
    return `/flags/${marketCode.toLowerCase()}.svg`;
  }

  async initialize(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const selectionRevision = this.selectionRevision;
    let storedCode: string | null = null;
    try { storedCode = localStorage.getItem(MARKET_STORAGE_KEY); } catch { /* Use detected market. */ }
    const browserLocale = navigator.language || BOLIVIA_MARKET.defaultLocale;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let params = new HttpParams().set('locale', browserLocale);
    if (storedCode) params = params.set('countryCode', storedCode);
    if (timeZone) params = params.set('timeZone', timeZone);
    const context = createHttpErrorFeedbackContext('none').set(RETRY_AS_GUEST, true);

    try {
      const response = await firstValueFrom(
        this.http.get<StorefrontBootstrap>(API_ENDPOINTS.MARKETS.BOOTSTRAP, {
          context,
          params,
        }),
      );
      const activeMarkets = response.markets.filter(market => market.isActive);
      const changedDuringBootstrap = selectionRevision !== this.selectionRevision;
      if (changedDuringBootstrap) {
        const selected = this.currentMarket();
        if (!activeMarkets.some(market => market.code === selected.code)) activeMarkets.push(selected);
      } else {
        this.currentMarket.set(response.context.market);
      }
      if (activeMarkets.length) this.availableMarkets.set(activeMarkets);
    } catch {
      if (selectionRevision === this.selectionRevision) this.currentMarket.set(BOLIVIA_MARKET);
    }
  }

  selectMarket(market: Market): void {
    if (!market.isActive) return;
    this.selectionRevision++;
    this.currentMarket.set(market);
    if (isPlatformBrowser(this.platformId)) {
      try { localStorage.setItem(MARKET_STORAGE_KEY, market.code); } catch { /* Selection still applies. */ }
    }
  }
}
