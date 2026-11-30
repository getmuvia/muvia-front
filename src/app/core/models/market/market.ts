export interface Market {
  readonly code: string;
  readonly name: string;
  readonly regionCode: string;
  readonly defaultLocale: string;
  readonly supportedLocales: readonly string[];
  readonly currencyCode: string;
  readonly flagEmoji: string;
  readonly timeZones: readonly string[];
  readonly isActive: boolean;
  readonly isDefault: boolean;
  readonly sortOrder: number;
}

export interface StorefrontContext {
  market: Market;
  locale: string;
  detectedCountryCode: string | null;
  detectedMarketAvailable: boolean;
  source: 'selection' | 'edge' | 'timezone' | 'default';
}

export interface StorefrontBootstrap {
  markets: Market[];
  context: StorefrontContext;
}
