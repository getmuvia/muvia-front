import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import type { ProductSummary } from '@core/models/product/product-summary';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { Pagination } from '@shared/components/pagination/pagination';
import { ProductPrice } from '@shared/components/product-price/product-price';
import type { ArItem } from '../ar-item';

@Component({
  selector: 'app-ar-catalog',
  imports: [Pagination, ProductPrice, TranslatePipe],
  templateUrl: './ar-catalog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArCatalog {
  private readonly products = inject(ProductService);
  private readonly market = inject(MarketService);

  readonly items = input.required<readonly ArItem[]>();
  readonly pendingId = input<string | null>(null);
  readonly selectProduct = output<ProductSummary>();
  readonly deselectProduct = output<string>();
  readonly selectedIds = computed(() => new Set(this.items().map((item) => item.id)));
  readonly query = signal({ search: '', page: 1 });
  readonly results = rxResource({
    params: () => ({ ...this.query(), marketCode: this.market.selectedMarket().code }),
    stream: ({ params }) => this.products.searchProducts(
      { ...params, requireImage: true, limit: 6 },
      { errorFeedback: 'local' },
    ),
  });

  search(value: string): void {
    this.query.set({ search: value.trim(), page: 1 });
  }

  changePage(page: number): void {
    this.query.update((query) => ({ ...query, page }));
  }
}
