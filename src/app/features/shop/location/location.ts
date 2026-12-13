import { TranslatePipe, CountryNamePipe } from '@core/services/i18n/translation-pipes';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Market } from '@core/models/market/market';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';

@Component({
  selector: 'app-location',
  imports: [CountryNamePipe, TranslatePipe],
  templateUrl: './location.html',
  styleUrl: './location.css',
})
export class Location {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  readonly marketService = inject(MarketService);
  private readonly regionLabels: Readonly<Partial<Record<string, TranslationKey>>> = {
    SOUTH_AMERICA: 'common.southAmerica',
    NORTH_AMERICA: 'common.northAmerica',
    CENTRAL_AMERICA: 'common.centralAmericaAndTheCaribbean',
    EUROPE: 'common.europe',
    AFRICA: 'common.africa',
    ASIA_PACIFIC: 'common.asiaPacific',
    MIDDLE_EAST: 'common.middleEast',
  };
  readonly marketGroups = computed(() => {
    const groups = new Map<string, Market[]>();
    for (const market of this.marketService.markets()) {
      const group = groups.get(market.regionCode) ?? [];
      group.push(market);
      groups.set(market.regionCode, group);
    }
    return [...groups.entries()].map(([regionCode, markets]) => {
      const label = this.regionLabels[regionCode];
      return { regionCode, name: label ? this.i18n.t(label) : regionCode, markets };
    });
  });

  selectMarket(market: Market): void {
    this.marketService.selectMarket(market);
    void this.router.navigate(['/products']);
  }
}
