import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  linkedSignal,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, catchError, map, of, switchMap } from 'rxjs';
import { resolveStorefrontOrigin } from '@core/constants/storefront-origin';
import type { ProductSummary } from '@core/models/product/product-summary';
import { CategoryNamePipe, TranslatePipe } from '@core/services/i18n/translation-pipes';
import { ProductDetailStore } from '@core/services/product/product-detail.store';
import { PRODUCT_SHARE_ACTION } from '@core/services/product/product-share-action';
import { ProductService } from '@core/services/product/product';
import { MarketService } from '@core/services/market/market';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { RouteMetadata } from '@core/services/i18n/route-metadata';
import { quotationDimensions } from '@core/models/quotation/quotation-dimensions';
import { ImageGallery, ProductOverview, SimilarProducts } from './components';
import { DimensionStudio } from './components/dimension-studio/dimension-studio';
import { ProductVisualization } from './components/product-visualization/product-visualization';

interface SimilarProductRequest {
  categoryId: string;
  excludeId: string;
  marketCode: string;
}

const SIMILAR_PRODUCT_LIMIT = 4;

@Component({
  selector: 'app-product-detail',
  imports: [
    CategoryNamePipe,
    TranslatePipe,
    RouterLink,
    ImageGallery,
    ProductVisualization,
    ProductOverview,
    SimilarProducts,
    DimensionStudio,
  ],
  templateUrl: './product-detail.html',
  host: { class: 'block min-w-0 bg-canvas' },
  providers: [ProductDetailStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetail {
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly productDetailStore = inject(ProductDetailStore);
  private readonly productService = inject(ProductService);
  private readonly market = inject(MarketService);
  private readonly marketCode = computed(() => this.market.selectedMarket().code);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);
  private readonly metadata = inject(RouteMetadata);
  private readonly shareAction = inject(PRODUCT_SHARE_ACTION);
  private readonly similarProductRequests = new Subject<SimilarProductRequest | null>();

  readonly id = input.required<string>();
  readonly product = this.productDetailStore.product;
  readonly isLoading = this.productDetailStore.isLoading;
  readonly error = computed(() => this.productDetailStore.error()?.message ?? null);
  readonly canRetry = computed(() => this.productDetailStore.error()?.retryable ?? false);
  readonly similarProducts = signal<ProductSummary[]>([]);
  readonly studioOpen = linkedSignal({
    source: this.id,
    computation: () => this.route.snapshot.queryParamMap.get('quote') === '1',
  });
  readonly shareFeedback = linkedSignal<string | undefined, TranslationKey | null>({
    source: () => this.product()?.id,
    computation: () => null,
  });
  readonly canCustomize = computed(
    () =>
      this.product()?.acceptsCustomDimensions === true &&
      !!quotationDimensions(this.product()?.specifications?.dimensions),
  );

  openStudio(): void {
    if (!this.canCustomize()) return;
    this.studioOpen.set(true);
    this.host.nativeElement.querySelector<HTMLElement>('#dimension-studio-title')?.focus();
  }

  async shareProduct(): Promise<void> {
    const product = this.product();
    if (!product || !this.browser || typeof navigator === 'undefined') return;

    const shareData = {
      title: `${product.title} · Muvia`,
      text: this.i18n.t('catalog.shareText', { title: product.title }),
      url: new URL(
        `/products/${encodeURIComponent(product.id)}`,
        resolveStorefrontOrigin(this.document.location),
      ).href,
    };

    const canShare = typeof navigator.share === 'function';
    if (canShare) {
      try {
        await navigator.share(shareData);
        this.shareFeedback.set('catalog.productShared');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    if (typeof navigator.clipboard?.writeText !== 'function') {
      this.shareFeedback.set(canShare ? 'catalog.productShareFailed' : 'catalog.productShareUnavailable');
      return;
    }

    try {
      await navigator.clipboard.writeText(shareData.url);
      this.shareFeedback.set('catalog.productLinkCopied');
    } catch {
      this.shareFeedback.set('catalog.productShareFailed');
    }
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.metadata.setProduct(null);
      this.shareAction.set(null);
    });
    this.observeSimilarProducts();
    effect(() => this.loadProduct(this.id()));
    effect(() => {
      const product = this.product();
      this.metadata.setProduct(product);
      this.shareAction.set(product ? () => this.shareProduct() : null);
    });
    effect(() => {
      const product = this.product();
      this.loadSimilarProducts(product?.categoryId ?? '', product?.id ?? '', this.marketCode());
    });
  }

  loadProduct(id: string): void {
    this.productDetailStore.loadProduct(id);
  }

  retryProduct(): void {
    if (!this.isLoading() && this.canRetry()) this.loadProduct(this.id());
  }

  loadSimilarProducts(categoryId: string, excludeId: string, marketCode: string): void {
    this.similarProducts.set([]);
    this.similarProductRequests.next(categoryId ? { categoryId, excludeId, marketCode } : null);
  }

  private observeSimilarProducts(): void {
    this.similarProductRequests
      .pipe(
        switchMap((request) => (request ? this.fetchSimilarProducts(request) : of([]))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((products) => this.similarProducts.set(products));
  }

  private fetchSimilarProducts({ categoryId, excludeId, marketCode }: SimilarProductRequest) {
    return this.productService
      .searchProducts(
        { page: 1, limit: SIMILAR_PRODUCT_LIMIT + 1, search: '', categoryId, marketCode },
        { errorFeedback: 'none' },
      )
      .pipe(
        map((response) =>
          response.data
            .filter((product) => product.id !== excludeId)
            .slice(0, SIMILAR_PRODUCT_LIMIT),
        ),
        catchError(() => of([])),
      );
  }
}
