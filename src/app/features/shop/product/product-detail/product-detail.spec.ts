import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import type { Product } from '@core/models/product/product';
import { ProductDetailStore } from '@core/services/product/product-detail.store';
import { PRODUCT_SHARE_ACTION } from '@core/services/product/product-share-action';
import { ProductService } from '@core/services/product/product';
import { UserService } from '@core/services/user/user';
import { vendorProfileFixture } from '@core/models/user/testing/vendor-profile-fixture';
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
  let getPublicVendorProfile: ReturnType<typeof vi.fn>;
  let errorState: WritableSignal<AppError | null>;
  let selectedProduct: WritableSignal<Product | null>;
  let selectedMarket: WritableSignal<{ code: string }>;

  beforeEach(async () => {
    loadProduct = vi.fn();
    getPublicVendorProfile = vi.fn().mockReturnValue(of({ vendorProfile: vendorProfileFixture() }));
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
        { provide: UserService, useValue: { getPublicVendorProfile } },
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
    expect(page.querySelector('app-image-gallery section img')?.getAttribute('src')).toBe(
      'https://example.test/primary.webp',
    );
    const sections = Array.from(page.querySelectorAll<HTMLDetailsElement>('app-product-overview details'));
    expect(sections.map(section => section.querySelector('summary')?.textContent)).toEqual([
      expect.stringContaining('Descripción'),
      expect.stringContaining('Medidas y materiales'),
      expect.stringContaining('Entrega y coordinación'),
    ]);
    expect(sections.every(section => !section.open)).toBe(true);
    sections[0].querySelector('summary')!.click();
    expect(sections[0].open).toBe(true);
    expect(sections[0].textContent).toContain('Descripción original del vendedor.');
    sections[1].querySelector('summary')!.click();
    expect(sections[1].open).toBe(true);
    expect(sections[1].textContent).toContain('140 cm');
    expect(sections[1].textContent).toContain('60 cm');
    expect(sections[1].textContent).toContain('75 cm');
    expect(sections[1].textContent).toContain('Roble macizo');
    expect(sections[2].textContent).toContain('2 unidades');
    expect(page.querySelector('a[href="/stores/seller"]')).not.toBeNull();
    expect(page.querySelector('app-product-contact')?.textContent).toContain('Store one');
    const inquiry = page.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')!;
    expect(decodeURIComponent(inquiry.href)).toContain(productFixture().title);
    expect(decodeURIComponent(inquiry.href)).toContain(productFixture().id);
    expect(getPublicVendorProfile).toHaveBeenCalledWith('seller');
    expect(page.querySelector('a[href="/virtual-staging?productId=desk"]')).not.toBeNull();
    expect(page.querySelector('input')).toBeNull();
    expect(page.textContent).not.toContain('Por pedido');
    expect(page.textContent).not.toContain('Solicitar cotización');
  });

  it('offers 3D and AR above the gallery when a model is the only asset', async () => {
    selectedProduct.set(productFixture({
      assets: [{
        id: 'model',
        productId: 'desk',
        type: 'model_3d',
        url: 'https://example.test/desk.glb',
        isPrimary: false,
        metadata: { format: 'glb' },
      }],
    }));
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const tools = page.querySelector('app-product-visualization')!;
    expect(tools.textContent).toContain('Ver en 3D');
    expect(tools.textContent).toContain('Ver en tu espacio (AR)');
    expect(tools.querySelector('a[href^="/virtual-staging"]')).toBeNull();
    expect(tools.compareDocumentPosition(page.querySelector('app-image-gallery')!))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('keeps the product and store link available if the public store profile fails', async () => {
    getPublicVendorProfile.mockReturnValue(throwError(() => new Error('profile unavailable')));
    selectedProduct.set(productFixture());
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toBe(productFixture().title);
    expect(page.querySelector('a[href="/stores/seller"]')).not.toBeNull();
    expect(page.textContent).not.toContain('Store one');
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

  it('keeps inquiries available and adds quotes only with valid, customizable dimensions', async () => {
    const action = '[aria-controls="dimension-studio"]';
    const inquiry = 'app-product-contact a[href^="mailto:"]';
    const page = fixture.nativeElement as HTMLElement;

    selectedProduct.set(productFixture({ acceptsCustomDimensions: true, specifications: null }));
    await fixture.whenStable();
    expect(page.querySelector(inquiry)?.textContent).toContain('Solicitar información');
    expect(page.querySelector(action)).toBeNull();
    expect(page.textContent).not.toContain('Medidas personalizables');

    selectedProduct.set(productFixture({ acceptsCustomDimensions: true }));
    await fixture.whenStable();
    expect(page.querySelector(inquiry)?.textContent).toContain('Solicitar información');
    expect(page.querySelector(action)?.textContent).toContain('Cotizar a medida');
    expect(page.textContent).toContain('Medidas personalizables');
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

  describe('native sharing and clipboard recovery', () => {
    const writeText = vi.fn();
    const share = vi.fn();

    beforeEach(async () => {
      selectedProduct.set(productFixture());
      await fixture.whenStable();
      share.mockReset();
      writeText.mockReset();
      vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    });

    afterEach(() => vi.unstubAllGlobals());

    it('shares only the current product from the compact bar and clears the action on exit', async () => {
      const action = TestBed.inject(PRODUCT_SHARE_ACTION);
      await action()!();
      expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Escritorio del vendedor · Muvia' }));
      selectedProduct.set(null);
      fixture.detectChanges();
      expect(action()).toBeNull();
      selectedProduct.set(productFixture({ id: 'next', title: 'Mesa' }));
      fixture.detectChanges();
      await action()!();
      expect(share).toHaveBeenLastCalledWith(expect.objectContaining({
        title: 'Mesa · Muvia',
        url: new URL('/products/next', document.location.origin).href,
      }));
      fixture.destroy();
      expect(action()).toBeNull();
    });

    it('uses native sharing when the system accepts the request', async () => {
      await component.shareProduct();
      expect(share).toHaveBeenCalledWith(expect.objectContaining({
        url: new URL('/products/desk', document.location.origin).href,
      }));
      expect(writeText).not.toHaveBeenCalled();
      expect(component.shareFeedback()).toBe('catalog.productShared');
    });

    it('copies the product link after native sharing is denied', async () => {
      share.mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
      await component.shareProduct();
      expect(writeText).toHaveBeenCalledWith(new URL('/products/desk', document.location.origin).href);
      expect(component.shareFeedback()).toBe('catalog.productLinkCopied');
    });

    it('leaves the clipboard alone when sharing is cancelled', async () => {
      share.mockRejectedValue(new DOMException('Share cancelled', 'AbortError'));
      await component.shareProduct();
      expect(writeText).not.toHaveBeenCalled();
      expect(component.shareFeedback()).toBeNull();
    });

    it('reports a failure if the native share fails and copying is denied', async () => {
      share.mockRejectedValue(new DOMException('Share failed', 'DataError'));
      writeText.mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
      await component.shareProduct();
      expect(component.shareFeedback()).toBe('catalog.productShareFailed');
    });

    it('reports unavailable sharing when neither API exists', async () => {
      vi.stubGlobal('navigator', {});
      await component.shareProduct();
      expect(component.shareFeedback()).toBe('catalog.productShareUnavailable');
    });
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
