import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { PRODUCT_CONDITION_LABELS } from '@core/models/product/product-condition';
import { resolveProductAvailability } from '@core/models/product/product-availability';
import type { Product } from '@core/models/product/product';
import { resolveProductListing, resolveProductPrice } from '@core/models/product/product-price';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { ProductAvailability } from '@shared/components/product-availability/product-availability';
import { normalizePublishedDimensions } from '@core/models/product/product-dimensions';
import { ProductContact } from '../product-contact/product-contact';
import { PublishedDimensions } from '../published-dimensions/published-dimensions';

@Component({
  selector: 'app-product-overview',
  imports: [TranslatePipe, ProductPrice, ProductAvailability, PublishedDimensions, ProductContact],
  templateUrl: './product-overview.html',
  host: { class: 'contents min-w-0 lg:block lg:w-full' },
  styleUrl: './product-overview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductOverview {
  private readonly market = inject(MarketService);

  readonly product = input.required<Product>();
  readonly canCustomize = input(false);
  readonly customize = output<void>();
  readonly share = output<void>();
  readonly price = computed(() =>
    resolveProductPrice(this.product(), this.market.selectedMarket().code),
  );
  readonly conditionLabel = computed(() => PRODUCT_CONDITION_LABELS[this.product().condition]);
  readonly dimensions = computed(() =>
    normalizePublishedDimensions(this.product().specifications?.dimensions),
  );
  readonly availability = computed(() =>
    resolveProductAvailability(this.product(), this.market.selectedMarket().code),
  );
  readonly description = computed(() => this.product().description?.trim() || null);
  readonly specifications = computed(() => {
    const specifications = this.product().specifications;
    return [
      { label: 'common.material' as const, value: specifications?.material },
      { label: 'common.color' as const, value: specifications?.color },
      { label: 'common.weight' as const, value: specifications?.weight },
    ].filter((item) => typeof item.value === 'string' && item.value.trim());
  });
  readonly stock = computed(() => {
    const product = this.product();
    if (this.availability().status === 'madeToOrder') return null;

    const listing = resolveProductListing(product, this.market.selectedMarket().code);
    const stock = listing?.stock ?? product.stock;
    return Number.isFinite(stock) && stock >= 0 ? stock : null;
  });
}
