import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import type { ProductSummary } from '@core/models/product/product-summary';
import { CategoryService } from '@core/services/category/category';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { CategoryNamePipe, TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { Pagination } from '@shared/components/pagination/pagination';
import { ProductPrice } from '@shared/components/product-price/product-price';
import type {
  CatalogModelStatus,
  RoomProductItem,
} from '../models/room-furniture';
import { FurnitureEditor } from '../services/furniture-editor';
import { RoomCatalogModels } from '../services/room-catalog-models';

export const VIRTUAL_ROOM_PRODUCT_MIME = 'application/x-muvia-virtual-room-product';

@Component({
  selector: 'app-room-catalog',
  imports: [CategoryNamePipe, Pagination, ProductPrice, TranslatePipe],
  templateUrl: './room-catalog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomCatalog {
  private readonly products = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly market = inject(MarketService);
  private readonly models = inject(RoomCatalogModels);

  protected readonly editor = inject(FurnitureEditor);
  protected readonly placed = this.editor.items;
  readonly loadingProductId = input<string | null>(null);
  readonly errorMessage = input<TranslationKey | null>(null);

  readonly addProduct = output<ProductSummary>();
  readonly addExisting = output<RoomProductItem>();
  readonly dragProductChange = output<ProductSummary | null>();

  protected readonly query = signal({ search: '', categoryId: '', page: 1 });

  protected readonly categories = rxResource({
    params: () => this.market.locale(),
    stream: () => this.categoriesApi.getCategories(),
  });

  protected readonly results = rxResource({
    params: () => ({
      ...this.query(),
      marketCode: this.market.selectedMarket().code,
    }),
    stream: ({ params }) =>
      this.products.searchProducts(
        {
          search: params.search,
          categoryId: params.categoryId || undefined,
          page: params.page,
          limit: 6,
          requireImage: true,
          marketCode: params.marketCode,
        },
        { errorFeedback: 'local' },
      ),
  });

  protected readonly instanceCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const item of this.placed()) {
      counts.set(item.product.id, (counts.get(item.product.id) ?? 0) + 1);
    }
    return counts;
  });

  constructor() {
    effect(() => {
      const page = this.results.value();
      if (page?.data.length) this.models.inspect(page.data);
    });
  }

  protected modelStatus(productId: string): CatalogModelStatus {
    return this.models.status(productId);
  }

  protected countFor(productId: string): number {
    return this.instanceCounts().get(productId) ?? 0;
  }

  protected search(value: string): void {
    this.query.update((current) => ({ ...current, search: value.trim(), page: 1 }));
  }

  protected clearSearch(inputElement: HTMLInputElement): void {
    inputElement.value = '';
    this.query.update((current) => ({ ...current, search: '', page: 1 }));
  }

  protected selectCategory(categoryId: string): void {
    this.query.update((current) => ({ ...current, categoryId, page: 1 }));
  }

  protected changePage(page: number): void {
    this.query.update((current) => ({ ...current, page }));
  }

  protected onDragStart(event: DragEvent, product: ProductSummary): void {
    if (this.modelStatus(product.id) === 'unavailable') {
      event.preventDefault();
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData(VIRTUAL_ROOM_PRODUCT_MIME, JSON.stringify(product));
      event.dataTransfer.setData('text/plain', product.id);
    }
    this.dragProductChange.emit(product);
  }

  protected onDragEnd(): void {
    this.dragProductChange.emit(null);
  }
}
