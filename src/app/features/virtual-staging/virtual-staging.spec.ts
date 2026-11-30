import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { ProductSummary } from '@core/models/product/product-summary';
import { ProductService, type PaginatedResponse, type SearchParams } from '@core/services/product/product';
import { VirtualStagingService } from '@core/services/virtual-staging/virtual-staging';
import { VirtualStaging } from './virtual-staging';
import { VirtualStagingCatalogStore } from './virtual-staging-catalog.store';

describe('VirtualStagingCatalogStore', () => {
  let catalog: InstanceType<typeof VirtualStagingCatalogStore>;
  let searchProducts: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    searchProducts = vi.fn(({ page = 1, search }: SearchParams) =>
      of(productPage(`${search || 'product'}-page-${page}`, page)),
    );
    TestBed.configureTestingModule({
      providers: [VirtualStagingCatalogStore, {
        provide: ProductService,
        useValue: { searchProducts },
      }],
    });
    catalog = TestBed.inject(VirtualStagingCatalogStore);
  });

  afterEach(() => vi.useRealTimers());

  it('keeps the current page on failure and retries the requested page', () => {
    catalog.load();
    expect(searchProducts).toHaveBeenCalledWith({ search: '', page: 1, limit: 6 }, { errorFeedback: 'local' });
    searchProducts.mockReturnValueOnce(throwError(() => new Error('offline')));

    catalog.changePage(2);

    expect(catalog.page()).toBe(1);
    expect(catalog.products().map(product => product.id)).toEqual(['product-page-1']);
    expect(catalog.error()).toBe('errors.weCouldNotLoadTheProductsTryAgain');
    expect(catalog.isLoading()).toBe(false);

    catalog.retry();

    expect(searchProducts).toHaveBeenLastCalledWith({ search: '', page: 2, limit: 6 }, { errorFeedback: 'local' });
    expect(catalog.page()).toBe(2);
    expect(catalog.products().map(product => product.id)).toEqual(['product-page-2']);
    expect(catalog.error()).toBeNull();
  });

  it('cancels a pending page as soon as the shopper changes the search', () => {
    vi.useFakeTimers();
    catalog.load();
    const delayedPage = new Subject<PaginatedResponse<ProductSummary>>();
    searchProducts.mockReturnValueOnce(delayedPage);
    catalog.changePage(2);
    expect(delayedPage.observed).toBe(true);

    catalog.search(' mesa ');
    expect(delayedPage.observed).toBe(false);
    expect(catalog.products()).toEqual([]);
    expect(catalog.isLoading()).toBe(true);
    vi.advanceTimersByTime(300);
    delayedPage.next(productPage('old-page-2', 2));

    expect(searchProducts).toHaveBeenLastCalledWith({ search: 'mesa', page: 1, limit: 6 }, { errorFeedback: 'local' });
    expect(catalog.page()).toBe(1);
    expect(catalog.products().map(product => product.id)).toEqual(['mesa-page-1']);
    expect(catalog.isLoading()).toBe(false);
  });

  it('loads the previous search again when the shopper returns to it during the delay', () => {
    vi.useFakeTimers();
    catalog.search('mesa');
    vi.advanceTimersByTime(300);
    catalog.search('silla');
    catalog.search('mesa');
    vi.advanceTimersByTime(300);

    expect(searchProducts).toHaveBeenCalledTimes(2);
    expect(catalog.products().map(product => product.id)).toEqual(['mesa-page-1']);
    expect(catalog.isLoading()).toBe(false);
  });
});

describe('VirtualStaging', () => {
  let component: VirtualStaging;
  let fixture: ComponentFixture<VirtualStaging>;
  let searchProducts: ReturnType<typeof vi.fn>;
  let getQuota: ReturnType<typeof vi.fn>;
  let generateStagedRoom: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    searchProducts = vi.fn(({ page = 1 }: SearchParams) => of(productPage(`product-page-${page}`, page)));
    getQuota = vi.fn().mockReturnValue(of({ limit: 10, remaining: 10 }));
    generateStagedRoom = vi.fn().mockReturnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [VirtualStaging],
      providers: [
        provideRouter([]),
        {
          provide: VirtualStagingService,
          useValue: {
            quota: signal({ limit: 10, remaining: 10 }).asReadonly(),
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
    fixture = TestBed.createComponent(VirtualStaging);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('passes the product selected on the next catalog page to scene generation', async () => {
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="radio"]')?.textContent).toContain('product-page-1');
    page.querySelector<HTMLButtonElement>('app-pagination button[aria-label="Ir a la página siguiente"]')?.click();
    fixture.detectChanges();

    const product = page.querySelector<HTMLButtonElement>('[role="radio"]');
    expect(product?.textContent).toContain('product-page-2');
    product?.click();
    const file = new File(['room image'], 'room.webp', { type: 'image/webp' });
    component.selectedFile.set(file);
    await component.generateImage();

    expect(generateStagedRoom).toHaveBeenCalledExactlyOnceWith(file, 'product-page-2');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/virtual-staging/result']);
  });

  it('exposes a recoverable quota error', async () => {
    getQuota.mockReturnValueOnce(throwError(() => new Error('offline')));

    await component.retryQuota();

    expect(component.isQuotaLoading()).toBe(false);
    expect(component.quotaErrorMessage()).toBe(
      'No pudimos consultar tus generaciones disponibles. Inténtalo nuevamente.',
    );

    getQuota.mockReturnValueOnce(of({ limit: 10, remaining: 9 }));
    await component.retryQuota();

    expect(component.quotaErrorMessage()).toBeNull();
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
