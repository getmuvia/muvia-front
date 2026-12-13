import { DOCUMENT } from '@angular/common';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { of, Subject } from 'rxjs';
import type { Observable } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import type { VendorResponse } from '@core/models/user/vendor-profile';
import { UserService } from '@core/services/user/user';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { ProductService, PaginatedResponse } from '@core/services/product/product';
import type { ProductSummary } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import { STORE_CONFIG } from '@core/store/store.config';
import { getErrorMessage } from '@core/models/errors/api-error.model';
import { Pagination } from '@shared/components/pagination/pagination';
import { Skeleton } from '@shared/components/loaders/skeleton/skeleton';
import { StoreCoverBanner } from '@shared/components/store-profile/store-cover-banner/store-cover-banner';
import { StoreProfileHeader } from '@shared/components/store-profile/store-profile-header/store-profile-header';
import { StoreSidebar } from '@shared/components/store-profile/store-sidebar/store-sidebar';
import { StoreProductGrid } from '@shared/components/store-profile/store-product-grid/store-product-grid';

type StoreProfileState =
    | { status: 'loading' }
    | { status: 'ready'; vendor: VendorResponse }
    | { status: 'error'; notFound: boolean };

type StoreProductsState =
    | { status: 'loading' }
    | { status: 'ready'; page: PaginatedResponse<ProductSummary> }
    | { status: 'error'; message: TranslationKey };

@Component({
    selector: 'app-store-profile',
    imports: [TranslatePipe, Skeleton, Pagination,
        StoreCoverBanner, StoreProfileHeader, StoreSidebar, StoreProductGrid],
    templateUrl: './store-profile.html',
    styleUrl: '../../../shared/components/store-profile/store-profile-layout.css',
})
export class StoreProfile {
    private readonly route = inject(ActivatedRoute);
    private readonly userService = inject(UserService);
    private readonly productService = inject(ProductService);
    private readonly market = inject(MarketService);
    private readonly view = inject(DOCUMENT).defaultView;
    private readonly retries = new Subject<void>();
    private readonly productRetries = signal(0);
    private readonly storeId = toSignal(this.route.paramMap.pipe(map(params => params.get('id'))));
    private readonly marketCode = computed(() => this.market.selectedMarket().code);

    readonly state = signal<StoreProfileState>({ status: 'loading' });
    readonly productsState = signal<StoreProductsState>({ status: 'loading' });
    readonly prioritizeCover = computed(() => {
        const store = this.state();
        return store.status === 'ready' && !!store.vendor.vendorProfile.coverImage
            && (this.view?.matchMedia?.('(min-width: 64rem)').matches ?? false);
    });
    readonly currentProductPage = linkedSignal({
        source: () => [this.storeId(), this.marketCode()] as const,
        computation: () => STORE_CONFIG.PAGINATION.DEFAULT_PAGE,
    });
    readonly hasSidebar = computed(() => {
        const view = this.state();
        if (view.status !== 'ready') return false;
        const profile = view.vendor.vendorProfile;
        return !!profile.aboutMe || !!profile.socialLinks?.length
            || Object.keys(profile.businessHours ?? {}).length > 0;
    });

    constructor() {
        this.route.paramMap.pipe(
            switchMap(params => this.retries.pipe(
                startWith(undefined),
                switchMap(() => this.loadStore(params.get('id'))),
            )),
            takeUntilDestroyed(),
        ).subscribe(state => this.state.set(state));

        effect(onCleanup => {
            const view = this.state();
            const marketCode = this.marketCode();
            if (view.status !== 'ready') {
                this.productsState.set({ status: 'loading' });
                return;
            }

            const page = this.currentProductPage();
            this.productRetries();
            this.productsState.set({ status: 'loading' });
            const request = this.productService.searchProducts({
                search: '', sellerId: view.vendor.id, marketCode, page,
                limit: STORE_CONFIG.PAGINATION.DEFAULT_LIMIT,
            }, { errorFeedback: 'local' }).subscribe({
                next: result => {
                    const lastPage = Math.max(1, result.totalPages);
                    if (page > lastPage) {
                        this.currentProductPage.set(lastPage);
                        return;
                    }
                    this.productsState.set({ status: 'ready', page: result });
                },
                error: (error: unknown) => this.productsState.set({
                    status: 'error',
                    message: getErrorMessage(error,
                        'seller.storeProductsUnavailable'),
                }),
            });
            onCleanup(() => request.unsubscribe());
        });
    }

    private loadStore(id: string | null): Observable<StoreProfileState> {
        if (!id) return of({ status: 'error', notFound: true });
        return this.userService.getPublicVendorProfile(id).pipe(
            map((vendor): StoreProfileState => vendor.vendorProfile
                ? { status: 'ready', vendor }
                : { status: 'error', notFound: true }),
            catchError((error: unknown) => of<StoreProfileState>({
                status: 'error',
                notFound: error instanceof HttpErrorResponse && (error.status === 400 || error.status === 404),
            })),
            startWith<StoreProfileState>({ status: 'loading' }),
        );
    }

    retry(): void {
        this.retries.next();
    }

    retryProducts(): void {
        this.productRetries.update(value => value + 1);
    }

    changeProductPage(page: number): void {
        const products = this.productsState();
        if (products.status === 'ready' && page >= 1 && page <= products.page.totalPages
            && page !== this.currentProductPage()) {
            this.currentProductPage.set(page);
        }
    }
}
