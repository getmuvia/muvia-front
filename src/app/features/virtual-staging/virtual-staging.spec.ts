import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';

import type { VirtualStagingQuota } from '@core/models/ai/virtual-staging.models';
import type { ProductSummary } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import { ProductService, type PaginatedResponse, type SearchParams } from '@core/services/product/product';
import { VirtualStagingService } from '@core/services/virtual-staging/virtual-staging';
import { VirtualStaging } from './virtual-staging';
import { VirtualStagingCatalogStore } from './virtual-staging-catalog.store';

describe('VirtualStagingCatalogStore', () => {
  let catalog: InstanceType<typeof VirtualStagingCatalogStore>;
  let searchProducts: ReturnType<typeof vi.fn>;
  let getProductById: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    searchProducts = vi.fn(({ page = 1, search }: SearchParams) =>
      of(productPage(`${search || 'product'}-page-${page}`, page)),
    );
    getProductById = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        VirtualStagingCatalogStore,
        { provide: ProductService, useValue: { searchProducts, getProductById } },
        { provide: MarketService, useValue: { selectedMarket: signal({ code: 'PE' }) } },
      ],
    });
    catalog = TestBed.inject(VirtualStagingCatalogStore);
  });

  afterEach(() => vi.useRealTimers());

  it('keeps the current page on failure and retries the requested page', () => {
    catalog.load();
    expect(searchProducts).toHaveBeenCalledWith(
      { search: '', page: 1, limit: 6, requireImage: true },
      { errorFeedback: 'local' },
    );
    searchProducts.mockReturnValueOnce(throwError(() => new Error('offline')));

    catalog.changePage(2);

    expect(catalog.page()).toBe(1);
    expect(catalog.products().map(product => product.id)).toEqual(['product-page-1']);
    expect(catalog.error()).toBe('errors.weCouldNotLoadTheProductsTryAgain');
    expect(catalog.isLoading()).toBe(false);

    catalog.retry();

    expect(searchProducts).toHaveBeenLastCalledWith(
      { search: '', page: 2, limit: 6, requireImage: true },
      { errorFeedback: 'local' },
    );
    expect(catalog.page()).toBe(2);
    expect(catalog.products().map(product => product.id)).toEqual(['product-page-2']);
    expect(catalog.error()).toBeNull();
  });

  it('cancels an older page request when a different search starts', () => {
    vi.useFakeTimers();
    catalog.load();
    const delayedPage = new Subject<PaginatedResponse<ProductSummary>>();
    searchProducts.mockReturnValueOnce(delayedPage);
    catalog.changePage(2);
    expect(delayedPage.observed).toBe(true);

    const searchResult = new Subject<PaginatedResponse<ProductSummary>>();
    searchProducts.mockReturnValueOnce(searchResult);
    catalog.search(' mesa ');
    vi.advanceTimersByTime(299);
    expect(delayedPage.observed).toBe(true);
    expect(searchProducts).toHaveBeenCalledTimes(2);
    expect(catalog.products().map(product => product.id)).toEqual(['product-page-1']);

    vi.advanceTimersByTime(1);
    expect(delayedPage.observed).toBe(false);
    expect(searchProducts).toHaveBeenLastCalledWith(
      { search: 'mesa', page: 1, limit: 6, requireImage: true },
      { errorFeedback: 'local' },
    );
    expect(catalog.products()).toEqual([]);
    expect(catalog.isLoading()).toBe(true);
    searchResult.next(productPage('mesa-page-1', 1));
    delayedPage.next(productPage('old-page-2', 2));

    expect(catalog.page()).toBe(1);
    expect(catalog.products().map(product => product.id)).toEqual(['mesa-page-1']);
    expect(catalog.isLoading()).toBe(false);
  });

  it('keeps the loaded page when the shopper returns to the active search during the delay', () => {
    vi.useFakeTimers();
    catalog.search('mesa');
    vi.advanceTimersByTime(300);
    catalog.changePage(2);

    catalog.search('mesas');
    vi.advanceTimersByTime(200);
    expect(catalog.products().map(product => product.id)).toEqual(['mesa-page-2']);
    expect(catalog.isLoading()).toBe(false);

    catalog.search(' mesa ');
    vi.advanceTimersByTime(300);

    expect(searchProducts).toHaveBeenCalledTimes(2);
    expect(catalog.page()).toBe(2);
    expect(catalog.products().map(product => product.id)).toEqual(['mesa-page-2']);
    expect(catalog.isLoading()).toBe(false);
  });

  it('uses an eligible fallback image and the selected market listing for a linked product', async () => {
    const imageUrl = 'https://storage.example/desk.webp';
    const product = {
      id: 'desk',
      title: 'Desk',
      price: '800',
      stock: 3,
      listings: [
        { marketCode: 'BO', isActive: true, price: '800', currencyCode: 'BOB', stock: 3 },
        { marketCode: 'PE', isActive: true, price: '120', currencyCode: 'PEN', stock: 0 },
      ],
      assets: [
        { type: 'image', isPrimary: true, url: 'old-desk.webp' },
        { type: 'image', isPrimary: false, url: imageUrl },
      ],
    };
    getProductById.mockReturnValueOnce(of(product));

    const selection = await firstValueFrom(catalog.findProduct(product.id));

    expect(selection).toMatchObject({
      product: {
        id: product.id,
        price: 120,
        currencyCode: 'PEN',
        stock: 0,
        primaryImage: { url: imageUrl },
      },
      message: null,
    });
  });
});

describe('VirtualStaging', () => {
  let component: VirtualStaging;
  let fixture: ComponentFixture<VirtualStaging>;
  let quota: WritableSignal<VirtualStagingQuota>;
  let searchProducts: ReturnType<typeof vi.fn>;
  let getQuota: ReturnType<typeof vi.fn>;
  let generateStagedRoom: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    quota = signal({ limit: 10, remaining: 10 });
    searchProducts = vi.fn(({ page = 1 }: SearchParams) => of(productPage(`product-page-${page}`, page)));
    getQuota = vi.fn(() => of(quota()));
    generateStagedRoom = vi.fn().mockReturnValue(of({ stagedImageUrl: 'https://storage.example/staged.webp' }));

    await TestBed.configureTestingModule({
      imports: [VirtualStaging],
      providers: [
        provideRouter([]),
        {
          provide: VirtualStagingService,
          useValue: {
            quota: quota.asReadonly(),
            getQuota,
            generateStagedRoom,
          },
        },
        {
          provide: ProductService,
          useValue: {
            searchProducts,
          },
        },
      ],
    }).compileComponents();

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(AuthStateService).startSession({
      accessToken: 'staging-session',
      user: { id: 'shopper', email: 'shopper@example.test', role: 'consumer' },
    });
    fixture = TestBed.createComponent(VirtualStaging);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(AuthStateService).endSession();
  });

  it('passes the offer selected on the next page to scene generation', async () => {
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('input[type="radio"]')?.getAttribute('aria-label')).toContain('product-page-1');
    const offer = { ...createProduct('product-page-2'), price: 120, currencyCode: 'PEN', stock: 0 };
    searchProducts.mockReturnValueOnce(of({ ...productPage(offer.id, 2), data: [offer] }));
    page.querySelector<HTMLButtonElement>('app-pagination button[aria-label="Ir a la página siguiente"]')?.click();
    fixture.detectChanges();

    const product = page.querySelector<HTMLInputElement>('input[type="radio"]');
    expect(product?.getAttribute('aria-label')).toContain('product-page-2');
    product?.click();
    const file = new File(['room image'], 'room.webp', { type: 'image/webp' });
    component.selectedFile.set(file);
    await component.generateImage();

    expect(generateStagedRoom).toHaveBeenCalledExactlyOnceWith(file, offer);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/virtual-staging/result']);
  });

  it('uses one native radio group and keeps exactly one selected product', () => {
    const page: HTMLElement = fixture.nativeElement;
    const products = [createProduct('chair'), createProduct('table')];
    searchProducts.mockReturnValueOnce(of({ ...productPage('chair', 1), data: products }));
    component.catalog.retry();
    fixture.detectChanges();

    const group = page.querySelector<HTMLElement>('[role="radiogroup"]')!;
    const [chair, table] = group.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(group.getAttribute('aria-label')).toBe('Productos disponibles para la visualización');
    expect(chair.name).toBe(table.name);
    expect(chair.name).toBe('staging-product');
    expect(chair.getAttribute('aria-label')).toBe(products[0].title);
    expect(table.getAttribute('aria-label')).toBe(products[1].title);
    expect(group.querySelector('input:checked')).toBeNull();

    chair.click();
    fixture.detectChanges();
    expect(chair.checked).toBe(true);
    table.click();
    fixture.detectChanges();
    expect(Array.from(group.querySelectorAll('input:checked'))).toEqual([table]);
    expect(component.selectedProduct()).toBe(products[1]);
    expect(TestBed.inject(Router).navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { productId: 'table' },
    }));
  });

  it('shows the chosen product once and keeps it visible when browsing another page', () => {
    const page: HTMLElement = fixture.nativeElement;
    const product = component.catalog.products()[0];
    component.selectProduct(product);
    fixture.detectChanges();

    expect(page.querySelector('[role="radiogroup"] button')?.textContent).toContain('Elegido');
    expect(page.textContent).not.toContain('Producto seleccionado');

    component.catalog.changePage(2);
    fixture.detectChanges();

    expect(page.querySelector('input:checked')).toBeNull();
    expect(page.textContent).toContain('Producto seleccionado');
    expect(page.textContent).toContain(product.title);
    expect(component.selectedProduct()).toBe(product);

    component.catalog.changePage(1);
    fixture.detectChanges();
    expect(page.textContent).not.toContain('Producto seleccionado');
    expect(page.querySelector('input:checked')?.getAttribute('aria-label')).toBe(product.title);
    page.querySelector<HTMLButtonElement>('[role="radiogroup"] button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('input:checked')).toBeNull();
    expect(component.selectedProduct()).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { productId: null },
    }));
  });

  it('allows generation only with a photo, a product and confirmed remaining quota', () => {
    const page: HTMLElement = fixture.nativeElement;
    const file = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    const generate = page.querySelector<HTMLButtonElement>('button[aria-describedby="generation-help"]')!;
    expect(file.disabled).toBe(false);
    expect(generate.disabled).toBe(true);

    component.selectedFile.set(new File(['room'], 'room.png', { type: 'image/png' }));
    fixture.detectChanges();
    expect(generate.disabled).toBe(true);
    component.selectProduct(component.catalog.products()[0]);
    fixture.detectChanges();
    expect(generate.disabled).toBe(false);
    expect(generateStagedRoom).not.toHaveBeenCalled();

    quota.set({ remaining: 0, limit: 5 });
    fixture.detectChanges();
    expect(file.disabled).toBe(true);
    expect(generate.disabled).toBe(true);
    expect(page.textContent).toContain('0 de 5 generaciones disponibles hoy');
    expect(page.textContent).toContain('Límite diario alcanzado');
    expect(page.textContent).toContain('Mañana volverás a tener 5 generaciones disponibles.');
  });

  it('releases the old selection and ignores a generation that resolves after an account switch', async () => {
    const response = new Subject<{ stagedImageUrl: string }>();
    generateStagedRoom.mockReturnValueOnce(response);
    component.selectedFile.set(new File(['room'], 'room.webp', { type: 'image/webp' }));
    component.selectedProduct.set(createProduct('armchair'));
    const pending = component.generateImage();

    const authState = TestBed.inject(AuthStateService);
    authState.endSession();
    authState.startSession({
      accessToken: 'next-session',
      user: { id: 'next-shopper', email: 'next@example.test', role: 'consumer' },
    });
    response.next({ stagedImageUrl: 'https://storage.example/old-scene.webp' });
    await pending;

    expect(component.selectedFile()).toBeNull();
    expect(component.selectedProduct()).toBeNull();
    expect(component.isGenerating()).toBe(false);
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('exposes a recoverable quota error', async () => {
    getQuota.mockReturnValueOnce(throwError(() => new Error('offline')));

    await component.retryQuota();

    expect(component.isQuotaLoading()).toBe(false);
    expect(component.quotaErrorMessage()).toBe(
      'errors.weCouldNotCheckYourAvailableGenerationsTryAgain',
    );
    expect(component.canSelectPhoto()).toBe(false);

    getQuota.mockReturnValueOnce(of({ limit: 10, remaining: 9 }));
    await component.retryQuota();

    expect(component.quotaErrorMessage()).toBeNull();
    expect(component.canSelectPhoto()).toBe(true);
  });
});

function productPage(id: string, page: number): PaginatedResponse<ProductSummary> {
  return { data: [createProduct(id)], total: 12, page, limit: 6, totalPages: 2 };
}

function createProduct(id: string): ProductSummary {
  return {
    id,
    title: `Producto ${id}`,
    price: 100,
    currencyCode: 'BOB',
    primaryImage: {
      url: 'https://storage.googleapis.com/example/product.webp',
      alt: null,
    },
    category: {
      id: 'category-id',
      name: 'Muebles',
    },
  };
}
