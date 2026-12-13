import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { vendorProfileFixture } from '@core/models/user/testing/vendor-profile-fixture';
import { MarketService } from '@core/services/market/market';
import { StoreProfile } from './store-profile';

describe('Public StoreProfile', () => {
    let fixture: ComponentFixture<StoreProfile>;
    let http: HttpTestingController;
    let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let selectedMarket: ReturnType<typeof signal<{ code: string }>>;
    const firstStoreId = '4b6ac6af-9ba0-4a86-8fab-1543160c6e1d';
    const secondStoreId = 'b694d2b1-e7a5-4be9-8897-d5d16078c280';
    const response = {
        id: firstStoreId, role: 'vendor', createdAt: '',
        vendorProfile: vendorProfileFixture(),
    };
    const product = {
        id: 'product-one', title: 'Chair', price: 100, currencyCode: 'BOB',
        primaryImage: null, category: { id: 'chairs', code: 'CHAIR', name: 'Chairs' },
    };

    const catalogRequest = (sellerId = firstStoreId, page = 1, marketCode = 'BO') => {
        const request = http.expectOne(req => req.url === API_ENDPOINTS.PRODUCTS.BASE);
        expect(request.request.params.get('sellerId')).toBe(sellerId);
        expect(request.request.params.get('page')).toBe(String(page));
        expect(request.request.params.get('marketCode')).toBe(marketCode);
        expect(request.request.params.get('limit')).toBe('10');
        return request;
    };

    const loadStore = (total = 1) => {
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`).flush(response);
        fixture.detectChanges();
        catalogRequest().flush({
            data: total ? [product] : [], total, page: 1, limit: 10, totalPages: Math.ceil(total / 10),
        });
        fixture.detectChanges();
    };

    beforeEach(() => {
        params = new BehaviorSubject(convertToParamMap({ id: firstStoreId }));
        selectedMarket = signal({ code: 'BO' });
        TestBed.configureTestingModule({
            imports: [StoreProfile],
            providers: [provideHttpClient(), provideHttpClientTesting(), {
                provide: ActivatedRoute, useValue: { paramMap: params.asObservable() },
            }, {
                provide: MarketService,
                useValue: { selectedMarket, locale: signal('es-BO') },
            }],
        });
        http = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(StoreProfile);
        fixture.detectChanges();
    });

    afterEach(() => http.verify());

    it('shows the full profile and published products without edit controls or a session', () => {
        expect(fixture.nativeElement.querySelector('[aria-busy="true"]')).not.toBeNull();
        loadStore();
        const element = fixture.nativeElement as HTMLElement;
        expect(element.querySelector('h1')?.textContent?.trim()).toBe('Store one');
        expect(element.querySelector('[data-repair-badge]')).not.toBeNull();
        const sidebar = element.querySelector('app-store-sidebar');
        expect(sidebar?.textContent).toContain('A family workshop');
        expect(sidebar?.textContent).toContain('09:00');
        expect(element.querySelector('a[href="https://example.com"]')).not.toBeNull();
        expect(element.querySelector('app-product-card h3')?.textContent?.trim()).toBe('Chair');
        expect(element.querySelector('app-product-card .product-category')).toBeNull();
        expect(element.querySelector('a[href="/products/product-one"]')).not.toBeNull();
        expect(element.querySelector('app-edit-trigger-button')).toBeNull();
        expect(element.querySelector('a[href*="/seller/"]')).toBeNull();
        expect(element.querySelector('button')).toBeNull();
    });

    it.each([
        { desktop: true, coverImage: '/images/hero/muvia-home-2026-09.webp' },
        { desktop: false, coverImage: '/images/hero/muvia-home-2026-09.webp' },
        { desktop: true, coverImage: null },
    ])(
        'prioritizes the expected storefront image with desktop=$desktop and cover=$coverImage',
        ({ desktop, coverImage }) => {
            vi.stubGlobal('matchMedia', () => ({ matches: desktop }));
            try {
                http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`).flush({
                    ...response, vendorProfile: { ...response.vendorProfile, coverImage },
                });
                fixture.detectChanges();
                catalogRequest().flush({
                    data: [{ ...product, primaryImage: { url: '/images/categories/sillas-hogar-2026-09.webp', alt: null } }],
                    total: 1, page: 1, limit: 10, totalPages: 1,
                });
                fixture.detectChanges();

                const store = fixture.nativeElement as HTMLElement;
                const cover = store.querySelector('app-store-cover-banner img');
                const card = store.querySelector('app-product-card img');
                const prioritizeCover = desktop && !!coverImage;
                expect(cover?.getAttribute('fetchpriority') ?? null).toBe(prioritizeCover ? 'high' : null);
                expect(card?.getAttribute('fetchpriority')).toBe(prioritizeCover ? 'auto' : 'high');
            } finally {
                vi.unstubAllGlobals();
            }
        },
    );

    it('keeps pagination scoped to the store and resets it after changing market', () => {
        loadStore(32);
        fixture.componentInstance.changeProductPage(3);
        fixture.detectChanges();
        const previous = catalogRequest(firstStoreId, 3);
        selectedMarket.set({ code: 'PE' });
        fixture.detectChanges();
        expect(previous.cancelled).toBe(true);
        catalogRequest(firstStoreId, 1, 'PE').flush({
            data: [product], total: 12, page: 1, limit: 10, totalPages: 2,
        });
        fixture.detectChanges();
        expect(fixture.componentInstance.currentProductPage()).toBe(1);

        fixture.componentInstance.changeProductPage(2);
        fixture.detectChanges();
        catalogRequest(firstStoreId, 2, 'PE').flush({
            data: [{ ...product, id: 'product-two', title: 'Table' }],
            total: 12, page: 2, limit: 10, totalPages: 2,
        });
        fixture.detectChanges();
        expect(fixture.componentInstance.currentProductPage()).toBe(2);
        expect(fixture.nativeElement.querySelector('h3').textContent.trim()).toBe('Table');
    });

    it('cancels the previous lookup when navigating to another store', () => {
        const previous = http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`);
        params.next(convertToParamMap({ id: secondStoreId }));
        expect(previous.cancelled).toBe(true);
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${secondStoreId}`).flush({
            ...response, id: secondStoreId, vendorProfile: { ...response.vendorProfile, businessName: 'Store two' },
        });
        fixture.detectChanges();
        catalogRequest(secondStoreId).flush({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('Store two');
    });

    it('cancels pending products and hides the previous store while navigating', () => {
        loadStore(32);
        fixture.componentInstance.changeProductPage(3);
        fixture.detectChanges();
        const previous = catalogRequest(firstStoreId, 3);
        params.next(convertToParamMap({ id: secondStoreId }));
        fixture.detectChanges();
        expect(previous.cancelled).toBe(true);
        expect(fixture.nativeElement.querySelector('[data-store-profile]')).toBeNull();
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${secondStoreId}`).flush({ ...response, id: secondStoreId });
        fixture.detectChanges();
        catalogRequest(secondStoreId).flush({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 });
        fixture.detectChanges();
    });

    it('retries products independently while retaining the profile', () => {
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`).flush(response);
        fixture.detectChanges();
        catalogRequest().flush({}, { status: 503, statusText: 'Unavailable' });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-store-profile]')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('#productos [role="alert"]')).not.toBeNull();
        (fixture.nativeElement.querySelector('#productos button') as HTMLButtonElement).click();
        fixture.detectChanges();
        catalogRequest().flush({ data: [product], total: 1, page: 1, limit: 10, totalPages: 1 });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('#productos [role="alert"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('h3').textContent.trim()).toBe('Chair');
    });

    it('returns to the last available page when products are removed', () => {
        loadStore(12);
        fixture.componentInstance.changeProductPage(2);
        fixture.detectChanges();
        catalogRequest(firstStoreId, 2).flush({ data: [], total: 1, page: 2, limit: 10, totalPages: 1 });
        fixture.detectChanges();
        catalogRequest().flush({ data: [product], total: 1, page: 1, limit: 10, totalPages: 1 });
        fixture.detectChanges();
        expect(fixture.componentInstance.currentProductPage()).toBe(1);
        expect(fixture.nativeElement.querySelector('h3').textContent.trim()).toBe('Chair');
    });

    it('shows an empty catalog without pagination', () => {
        loadStore(0);
        expect(fixture.nativeElement.querySelector('app-product-card')).toBeNull();
        expect(fixture.nativeElement.querySelector('app-pagination')).toBeNull();
        expect(fixture.nativeElement.querySelector('#productos').textContent).toContain('No hay productos disponibles');
    });

    it('provides a retry after a temporary profile failure', () => {
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`).flush({}, { status: 503, statusText: 'Unavailable' });
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
        loadStore();
        expect(fixture.nativeElement.querySelector('[data-store-profile]')).not.toBeNull();
    });

    it.each([400, 404])('shows unavailable profiles without a retry or catalog request (%s)', status => {
        http.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${firstStoreId}`).flush({}, { status, statusText: 'Unavailable' });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('button')).toBeNull();
        http.expectNone(req => req.url === API_ENDPOINTS.PRODUCTS.BASE);
    });
});
