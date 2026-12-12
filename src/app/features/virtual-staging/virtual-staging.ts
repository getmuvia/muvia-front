import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import {
    Component,
    DestroyRef,
    OnDestroy,
    OnInit,
    computed,
    inject,
    signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { VirtualStagingService } from '@core/services/virtual-staging/virtual-staging';
import { LoggerService } from '@core/services/logger/logger';
import type { ProductSummary } from '@core/models/product/product-summary';
import { toAppError } from '@core/models/errors/api-error.model';
import { Pagination } from '@shared/components/pagination/pagination';
import { firstValueFrom, takeUntil } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthStateService, type SessionSnapshot } from '@core/auth/services/auth-state';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { VirtualStagingCatalogStore } from './virtual-staging-catalog.store';

@Component({
    selector: 'app-virtual-staging',
    imports: [TranslatePipe, Pagination, ProductPrice],
    providers: [VirtualStagingCatalogStore],
    templateUrl: './virtual-staging.html',
})
export class VirtualStaging implements OnInit, OnDestroy {
    private readonly stagingService = inject(VirtualStagingService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly logger = inject(LoggerService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly authState = inject(AuthStateService);

    readonly catalog = inject(VirtualStagingCatalogStore);
    isGenerating = signal(false);
    isQuotaLoading = signal(true);
    dragActive = signal(false);
    errorMessage = signal<TranslationKey | null>(null);
    quotaErrorMessage = signal<TranslationKey | null>(null);
    selectionMessage = signal<TranslationKey | null>(null);
    selectedFile = signal<File | null>(null);
    selectedProduct = signal<ProductSummary | null>(null);
    readonly selectedProductId = computed(() => this.selectedProduct()?.id ?? null);
    readonly offPageSelection = computed(() => {
        const selected = this.selectedProduct();
        return selected && !this.catalog.products().some(product => product.id === selected.id)
            ? selected
            : null;
    });
    previewUrl = signal<string | null>(null);
    readonly quota = this.stagingService.quota;
    readonly canSelectPhoto = computed(() =>
        !this.isGenerating() && !this.isQuotaLoading() && !this.quotaErrorMessage()
            && (this.quota()?.remaining ?? 0) > 0
    );
    readonly canGenerate = computed(() =>
        this.canSelectPhoto() && !!this.selectedFile() && !!this.selectedProductId()
    );

    ngOnInit(): void {
        this.authState.sessionChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            this.revokePreviewUrl();
            this.selectedFile.set(null);
            this.selectedProduct.set(null);
            this.selectionMessage.set(null);
            this.errorMessage.set(null);
            this.quotaErrorMessage.set(null);
            this.dragActive.set(false);
            this.isGenerating.set(false);
            void this.loadQuota();
        });
        this.catalog.load();
        void this.loadQuota();
        const requestedProductId = this.route.snapshot.queryParamMap.get('productId');

        if (requestedProductId) {
            this.loadSelectedProduct(requestedProductId);
        }
    }

    ngOnDestroy(): void {
        this.revokePreviewUrl();
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];

        if (file) {
            this.selectFile(file);
        }

        input.value = '';
    }

    onDragOver(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();

        this.dragActive.set(this.canSelectPhoto());
    }

    onDragLeave(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.dragActive.set(false);
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.dragActive.set(false);

        const file = event.dataTransfer?.files?.[0];
        if (file) {
            this.selectFile(file);
        }
    }

    selectProduct(product: ProductSummary): void {
        if (!this.isGenerating()) {
            this.selectedProduct.set(product);
            this.selectionMessage.set(null);
            this.errorMessage.set(null);
            void this.updateSelectedProductQueryParam(product.id);
        }
    }

    changeProduct(): void {
        if (this.isGenerating()) return;

        this.selectedProduct.set(null);
        this.selectionMessage.set(null);
        void this.updateSelectedProductQueryParam(null);
    }

    async retryQuota(): Promise<void> {
        if (!this.isQuotaLoading()) {
            await this.loadQuota();
        }
    }

    async generateImage(): Promise<void> {
        const file = this.selectedFile();
        const product = this.selectedProduct();
        const session = this.authState.getSession();

        if (!session) return;

        if (!file || !product || !this.canGenerate()) {
            this.errorMessage.set('common.selectAPhotoAndAProductBeforeGeneratingThe');
            return;
        }

        this.errorMessage.set(null);
        this.isGenerating.set(true);

        try {
            const response = await firstValueFrom(this.stagingService.generateStagedRoom(file, product), {
                defaultValue: null,
            });
            if (response && this.isActiveSession(session)) {
                this.logger.info('Staged room generated successfully', undefined, 'VirtualStaging');
                await this.router.navigate(['/virtual-staging/result']);
            }
        } catch (error) {
            if (!this.isActiveSession(session)) return;
            this.logger.error('Generation failed', error, 'VirtualStaging');
            this.errorMessage.set(this.getGenerationErrorMessage(error));
            await this.refreshQuota();
        } finally {
            if (this.isActiveSession(session)) this.isGenerating.set(false);
        }
    }

    private selectFile(file: File): void {
        if (!this.canSelectPhoto()) return;

        if (!file.type.startsWith('image/')) {
            this.errorMessage.set('common.selectAValidImageFile');
            return;
        }

        this.revokePreviewUrl();
        this.selectedFile.set(file);
        this.previewUrl.set(URL.createObjectURL(file));
        this.errorMessage.set(null);
    }

    private async loadQuota(): Promise<void> {
        const session = this.authState.getSession();
        if (!session) {
            this.isQuotaLoading.set(false);
            return;
        }
        this.isQuotaLoading.set(true);
        this.quotaErrorMessage.set(null);

        try {
            await firstValueFrom(this.stagingService.getQuota(), { defaultValue: null });
        } catch (error) {
            if (!this.isActiveSession(session)) return;
            this.logger.error('Could not load quota', error, 'VirtualStaging');
            this.quotaErrorMessage.set('errors.weCouldNotCheckYourAvailableGenerationsTryAgain');
        } finally {
            if (this.isActiveSession(session)) this.isQuotaLoading.set(false);
        }
    }

    private loadSelectedProduct(productId: string): void {
        this.catalog.findProduct(productId).pipe(
            takeUntil(this.authState.sessionChanges),
            takeUntilDestroyed(this.destroyRef),
        )
            .subscribe(({ product, message }) => {
                if (this.selectedProductId()) return;
                this.selectionMessage.set(message);
                if (product) {
                    this.selectedProduct.set(product);
                } else {
                    void this.updateSelectedProductQueryParam(null);
                }
            });
    }

    private updateSelectedProductQueryParam(productId: string | null): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { productId },
            queryParamsHandling: 'merge',
            replaceUrl: true,
        });
    }

    private async refreshQuota(): Promise<void> {
        try {
            await firstValueFrom(this.stagingService.getQuota(), { defaultValue: null });
        } catch (error) {
            this.logger.error('Could not refresh quota', error, 'VirtualStaging');
        }
    }

    private getGenerationErrorMessage(error: unknown): TranslationKey {
        const appError = toAppError(error);

        if (appError.kind === 'rate-limit') {
            return 'errors.youHaveReachedTodaySLimitOf10Generations';
        }

        if (appError.kind === 'validation' || appError.kind === 'not-found') {
            return 'common.theSelectedProductIsNoLongerAvailableForThis';
        }

        return 'errors.weCouldNotGenerateTheImageTryAgain';
    }

    private revokePreviewUrl(): void {
        const currentUrl = this.previewUrl();
        if (currentUrl) {
            URL.revokeObjectURL(currentUrl);
            this.previewUrl.set(null);
        }
    }

    private isActiveSession(session: SessionSnapshot): boolean {
        return !this.destroyRef.destroyed && this.authState.isCurrentSession(session);
    }
}
