import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import type { Product } from '@core/models/product/product';
import { ProductDetailStore } from '@core/services/product/product-detail.store';
import { ProductService } from '@core/services/product/product';
import type { AppError } from '@core/models/errors/api-error.model';
import { ProductDetail } from './product-detail';
import { MarketService } from '@core/services/market/market';
import { I18nService } from '@core/services/i18n/i18n';
import { resolveStorefrontOrigin } from '@core/constants/storefront-origin';
import { productFixture } from './testing/product-fixture';

describe('ProductDetail', () => {
  let component: ProductDetail;
  let fixture: ComponentFixture<ProductDetail>;
  let loadProduct: ReturnType<typeof vi.fn>;
  let searchProducts: ReturnType<typeof vi.fn>;
  let errorState: WritableSignal<AppError | null>;
  let selectedProduct: WritableSignal<Product | null>;
  let selectedMarket: WritableSignal<{ code: string }>;

  beforeEach(async () => {
    loadProduct = vi.fn();
    searchProducts = vi.fn().mockReturnValue(
      of({
        data: [],
        total: 0,
        page: 1,
        limit: 5,
        totalPages: 0,
      }),
    );
    errorState = signal<AppError | null>(null);
    selectedProduct = signal<Product | null>(null);
    selectedMarket = signal({ code: 'BO' });

    await TestBed.configureTestingModule({
      imports: [ProductDetail],
      providers: [
        { provide: ProductService, useValue: { searchProducts } },
        {
          provide: MarketService,
          useValue: { selectedMarket, locale: signal('es-BO') },
        },
      ],
    })
      .overrideComponent(ProductDetail, {
        set: {
          providers: [
            {
              provide: ProductDetailStore,
              useValue: {
                product: selectedProduct.asReadonly(),
                isLoading: signal(false).asReadonly(),
                error: errorState.asReadonly(),
                loadProduct,
              },
            },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProductDetail);
    fixture.componentRef.setInput('id', 'product-id');
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('allows retrying the current product after an error', () => {
    loadProduct.mockClear();
    errorState.set({
      kind: 'network',
      message: 'errors.weCouldNotLoadTheProduct2',
      status: 0,
      code: null,
      retryable: true,
      correlationId: null,
    });
    fixture.detectChanges();

    component.retryProduct();

    expect(loadProduct).toHaveBeenCalledWith('product-id');
    expect(fixture.nativeElement.textContent).toContain('Reintentar');
  });

  it('loads a bounded category page and clears stale recommendations on failure', () => {
    const relatedProduct = { id: 'related-id', categoryId: 'category-id' } as Product;
    searchProducts.mockReturnValueOnce(
      of({
        data: [relatedProduct],
        total: 1,
        page: 1,
        limit: 5,
        totalPages: 1,
      }),
    );

    component.loadSimilarProducts('category-id', 'product-id', 'BO');

    expect(searchProducts).toHaveBeenCalledWith(
      { page: 1, limit: 5, search: '', categoryId: 'category-id', marketCode: 'BO' },
      { errorFeedback: 'none' },
    );
    expect(component.similarProducts()).toEqual([relatedProduct]);

    searchProducts.mockReturnValueOnce(throwError(() => new Error('catalog unavailable')));
    component.loadSimilarProducts('next-category-id', 'next-id', 'BO');

    expect(component.similarProducts()).toEqual([]);
  });

  it('connects the complete published product view to the selected API product', async () => {
    selectedProduct.set(productFixture());
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toBe('Escritorio del vendedor');
    expect(page.querySelector('.gallery-image img')?.getAttribute('src')).toBe(
      'https://example.test/primary.webp',
    );
    expect(page.querySelector('[data-price-dimensions]')?.textContent).toContain(
      '140 × 60 × 75 cm',
    );
    expect(page.textContent).toContain('Descripción original del vendedor.');
    expect(page.querySelector('a[href="/stores/seller"]')).not.toBeNull();
    expect(page.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(page.querySelector('input')).toBeNull();
    expect(page.textContent).not.toContain('Por pedido');
    expect(page.textContent).not.toContain('Solicitar cotización');
    const panel = page.querySelector<HTMLDialogElement>('#product-technical-details')!;
    panel.showModal = vi.fn();
    page.querySelector<HTMLButtonElement>('[aria-controls="product-technical-details"]')!.click();
    expect(panel.showModal).toHaveBeenCalledOnce();
    expect(panel.textContent).toContain('140 cm');
    expect(panel.textContent).toContain('60 cm');
    expect(panel.textContent).toContain('Roble macizo');
    expect(panel.querySelector('svg')).toBeNull();
  });

  it('translates the home breadcrumb and keeps the seller’s product name as written', async () => {
    selectedProduct.set(productFixture({ title: 'Depth', assets: [] }));
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const home = page.querySelector('nav a[href="/home"]');
    expect(home?.textContent?.trim()).toBe('Inicio');
    expect(page.querySelector('h1')?.textContent).toBe('Depth');

    try {
      await TestBed.inject(I18nService).selectLanguage('en');
      fixture.detectChanges();
      expect(home?.textContent?.trim()).toBe('Home');
      expect(page.querySelector('h1')?.textContent).toBe('Depth');
    } finally {
      localStorage.removeItem('muvia.language');
    }
  });

  it('offers personalization only for enabled products with valid published dimensions', async () => {
    const action = '[aria-controls="dimension-studio"]';
    const page = fixture.nativeElement as HTMLElement;

    selectedProduct.set(productFixture({ acceptsCustomDimensions: true, specifications: null }));
    await fixture.whenStable();
    expect(page.querySelector(action)).toBeNull();
    expect(page.textContent).not.toContain('Medidas personalizables');

    selectedProduct.set(productFixture({ acceptsCustomDimensions: true }));
    await fixture.whenStable();
    expect(page.querySelector(action)?.textContent).toContain('Personalizar medidas');
    expect(page.textContent).toContain('Medidas personalizables');
    expect(page.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it('copies the selected product link and translates share feedback', async () => {
    localStorage.removeItem('muvia.language');
    const i18n = TestBed.inject(I18nService);
    i18n.selectLanguage('es');
    selectedProduct.set(productFixture());
    await fixture.whenStable();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      await component.shareProduct();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledWith(new URL('/products/desk', document.location.origin).href);
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
        'Enlace copiado',
      );
      await i18n.selectLanguage('en');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
        'Link copied',
      );
      expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Escritorio del vendedor');
    } finally {
      vi.unstubAllGlobals();
      i18n.selectLanguage('es');
    }
  });

  it.each([
    ['https://app.getmuvia.com', 'https://app.getmuvia.com'],
    ['https://getmuvia-app.web.app', 'https://app.getmuvia.com'],
    ['https://getmuvia-app.firebaseapp.com', 'https://app.getmuvia.com'],
    ['https://getmuvia-app--preview.web.app', 'https://getmuvia-app--preview.web.app'],
    ['http://localhost:4200', 'http://localhost:4200'],
  ])('chooses the storefront origin for %s', (url, expected) => {
    expect(resolveStorefrontOrigin(new URL(url))).toBe(expected);
  });

  it('cancels stale recommendations when a product has no category', () => {
    const pending = new Subject<{ data: Product[] }>();
    searchProducts.mockReturnValueOnce(pending);
    component.loadSimilarProducts('category', 'current', 'BO');
    component.loadSimilarProducts('', 'next', 'BO');
    pending.next({ data: [productFixture()] });
    expect(component.similarProducts()).toEqual([]);
    expect(searchProducts).toHaveBeenCalledTimes(1);
  });

  it('reloads similar products in the new market without accepting the previous result', () => {
    const previous = new Subject<{ data: Product[] }>();
    const current = new Subject<{ data: Product[] }>();
    searchProducts.mockReturnValueOnce(previous).mockReturnValueOnce(current);
    selectedProduct.set(productFixture({ categoryId: 'chairs' }));
    fixture.detectChanges();
    expect(searchProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoryId: 'chairs', marketCode: 'BO' }),
      { errorFeedback: 'none' },
    );

    selectedMarket.set({ code: 'PE' });
    fixture.detectChanges();
    expect(searchProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoryId: 'chairs', marketCode: 'PE' }),
      { errorFeedback: 'none' },
    );
    expect(previous.observed).toBe(false);
    current.next({ data: [productFixture({ id: 'current-market' })] });
    previous.next({ data: [productFixture({ id: 'previous-market' })] });
    expect(component.similarProducts().map(({ id }) => id)).toEqual(['current-market']);
  });
});
