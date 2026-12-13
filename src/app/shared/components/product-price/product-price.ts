import { Component, computed, inject, input } from '@angular/core';
import { isProductCurrencyCode } from '@core/models/product/product-price';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';

@Component({
  selector: 'app-product-price',
  template: '{{ formattedAmount() }}',
})
export class ProductPrice {
  private readonly market = inject(MarketService);
  private readonly i18n = inject(I18nService);
  readonly amount = input.required<number>();
  readonly currencyCode = input.required<string>();

  private readonly formatter = computed(() => {
    const currency = this.currencyCode();
    return isProductCurrencyCode(currency)
      ? new Intl.NumberFormat(this.market.locale(), { style: 'currency', currency })
      : null;
  });

  readonly formattedAmount = computed(() => {
    const amount = this.amount();
    const formatter = this.formatter();
    return formatter && Number.isFinite(amount)
      ? formatter.format(amount)
      : this.i18n.t('catalog.priceUnavailable');
  });
}
