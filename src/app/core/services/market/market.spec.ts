import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector, isWritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import type { Market } from '@core/models/market/market';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from './market';

const peru: Market = {
  code: 'PE', name: 'Perú', regionCode: 'SOUTH_AMERICA', defaultLocale: 'es-PE',
  supportedLocales: ['es-PE'], currencyCode: 'PEN', flagEmoji: '', timeZones: [],
  isActive: true, isDefault: false, sortOrder: 20,
};

describe('language and market independence', () => {
  beforeEach(() => {
    localStorage.removeItem('muvia.language');
    localStorage.removeItem('muvia.market');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.removeItem('muvia.language');
    localStorage.removeItem('muvia.market');
  });

  it('exposes read-only signals for the market list and selection', () => {
    const market = TestBed.inject(MarketService);

    expect(isWritableSignal(market.markets)).toBe(false);
    expect(isWritableSignal(market.selectedMarket)).toBe(false);
  });

  it('changes number formatting without changing the country or currency', async () => {
    const market = TestBed.inject(MarketService);
    const bolivia = market.selectedMarket();
    await TestBed.inject(I18nService).selectLanguage('en');
    expect(market.locale()).toBe('en-BO');
    expect(market.selectedMarket()).toBe(bolivia);
    expect(market.selectedMarket().currencyCode).toBe('BOB');
  });

  it('retains English when switching to a Spanish-speaking market', async () => {
    const market = TestBed.inject(MarketService);
    await TestBed.inject(I18nService).selectLanguage('en');
    market.selectMarket(peru);
    expect(market.locale()).toBe('en-PE');
    expect(market.selectedMarket().currencyCode).toBe('PEN');
    expect(localStorage.getItem('muvia.language')).toBe('en');
    expect(localStorage.getItem('muvia.market')).toBe('PE');
  });

  it('does not overwrite a language choice when the bootstrap request completes', async () => {
    const market = TestBed.inject(MarketService);
    const pending = market.initialize();
    await TestBed.inject(I18nService).selectLanguage('en');
    TestBed.inject(HttpTestingController).expectOne(request => request.url === API_ENDPOINTS.MARKETS.BOOTSTRAP)
      .flush({ markets: [peru], context: { market: peru, locale: 'es-PE' } });
    await pending;
    expect(market.locale()).toBe('en-PE');
  });

  it('restores a selection made through the service when a new instance starts', async () => {
    const market = TestBed.inject(MarketService);
    const bolivia = market.selectedMarket();
    market.selectMarket(peru);
    expect(market.selectedMarket()).toEqual(peru);
    expect(localStorage.getItem('muvia.market')).toBe('PE');

    const reloadInjector = createEnvironmentInjector([MarketService], TestBed.inject(EnvironmentInjector));
    try {
      const restoredMarket = reloadInjector.get(MarketService);
      expect(restoredMarket.selectedMarket()).toEqual(bolivia);

      const pending = restoredMarket.initialize();
      const request = TestBed.inject(HttpTestingController)
        .expectOne(request => request.url === API_ENDPOINTS.MARKETS.BOOTSTRAP);
      expect(request.request.params.get('countryCode')).toBe('PE');
      request.flush({ markets: [bolivia, peru], context: { market: peru, locale: 'es-PE' } });
      await pending;

      expect(restoredMarket.selectedMarket()).toEqual(peru);
      expect(restoredMarket.markets()).toEqual([bolivia, peru]);
    } finally {
      reloadInjector.destroy();
    }
  });

  it('retains a manual selection when bootstrap returns a different country and list', async () => {
    const service = TestBed.inject(MarketService);
    const bolivia = service.selectedMarket();
    const pending = service.initialize();
    service.selectMarket(peru);
    TestBed.inject(HttpTestingController).expectOne(request => request.url === API_ENDPOINTS.MARKETS.BOOTSTRAP)
      .flush({ markets: [bolivia], context: { market: bolivia, locale: 'es-BO' } });

    await pending;
    expect(service.selectedMarket()).toEqual(peru);
    expect(service.markets()).toEqual([bolivia, peru]);
    expect(localStorage.getItem('muvia.market')).toBe('PE');
  });

  it('retains a manual selection when bootstrap fails after the selection', async () => {
    const service = TestBed.inject(MarketService);
    const pending = service.initialize();
    service.selectMarket(peru);
    TestBed.inject(HttpTestingController).expectOne(request => request.url === API_ENDPOINTS.MARKETS.BOOTSTRAP)
      .flush({}, { status: 503, statusText: 'Unavailable' });

    await pending;
    expect(service.selectedMarket()).toEqual(peru);
    expect(localStorage.getItem('muvia.market')).toBe('PE');
  });

  it('preserves the selected and stored country when an inactive market is chosen', () => {
    const market = TestBed.inject(MarketService);
    market.selectMarket(peru);

    market.selectMarket({ ...peru, code: 'CL', name: 'Chile', isActive: false });

    expect(market.selectedMarket()).toEqual(peru);
    expect(localStorage.getItem('muvia.market')).toBe('PE');
  });

  it('does not overwrite English when market bootstrap fails', async () => {
    const market = TestBed.inject(MarketService);
    await TestBed.inject(I18nService).selectLanguage('en');
    const pending = market.initialize();
    TestBed.inject(HttpTestingController).expectOne(request => request.url === API_ENDPOINTS.MARKETS.BOOTSTRAP)
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await pending;
    expect(market.locale()).toBe('en-BO');
  });
});
