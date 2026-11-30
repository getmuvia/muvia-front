import { TranslatePipe, UiTextPipe } from '@core/services/i18n/translation-pipes';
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
import type { ProductPreview, ProductSummary } from '@core/models/product/product-summary';
import { toAppError } from '@core/models/errors/api-error.model';
import { Pagination } from '@shared/components/pagination/pagination';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { resolveProductPrice } from '@core/models/product/product-price';
import { MarketService } from '@core/services/market/market';
import { VirtualStagingCatalogStore } from './virtual-staging-catalog.store';

@Component({
    selector: 'app-virtual-staging',
    imports: [TranslatePipe, UiTextPipe, Pagination, ProductPrice],
    providers: [VirtualStagingCatalogStore],
    templateUrl: './virtual-staging.html',
    styleUrl: './virtual-staging.css'
})
export class VirtualStaging implements OnInit, OnDestroy {
    private readonly stagingService = inject(VirtualStagingService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly logger = inject(LoggerService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly market = inject(MarketService);

    readonly catalog = inject(VirtualStagingCatalogStore);
    isGenerating = signal(false);
    productPrice(product: ProductPreview) {
        return resolveProductPrice(product, this.market.selectedMarket().code);
    }
    isQuotaLoading = signal(true);
    dragActive = signal(false);
    errorMessage = signal<string | null>(null);
    quotaErrorMessage = signal<string | null>(null);
    selectionMessage = signal<string | null>(null);
    selectedFile = signal<File | null>(null);
    selectedProductId = signal<string | null>(null);
    selectedProductDetails = signal<ProductPreview | null>(null);
    previewUrl = signal<string | null>(null);
    readonly quota = this.stagingService.quota;
    readonly canGenerate = computed(() => {
        const quota = this.quota();
        return !!this.selectedFile()
            && !!this.selectedProductId()
            && !!quota
            && quota.remaining > 0
            && !this.isGenerating();
    });

    ngOnInit(): void {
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

        const quota = this.quota();
        if (!this.isGenerating() && !!quota && quota.remaining > 0) {
            this.dragActive.set(true);
        }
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
            this.selectedProductId.set(product.id);
            this.selectedProductDetails.set(product);
            this.selectionMessage.set(null);
            this.errorMessage.set(null);
            void this.updateSelectedProductQueryParam(product.id);
        }
    }

    changeProduct(): void {
        if (this.isGenerating()) return;

        this.selectedProductId.set(null);
        this.selectedProductDetails.set(null);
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
        const productId = this.selectedProductId();

        if (!file || !productId || !this.canGenerate()) {
            this.errorMessage.set('Selecciona una fotografía y un producto antes de generar la imagen.');
            return;
        }

        this.errorMessage.set(null);
        this.isGenerating.set(true);

        try {
            await firstValueFrom(this.stagingService.generateStagedRoom(file, productId));
            this.logger.info('Staged room generated successfully', undefined, 'VirtualStaging');
            await this.router.navigate(['/virtual-staging/result']);
        } catch (error) {
            this.logger.error('Generation failed', error, 'VirtualStaging');
            this.errorMessage.set(this.getGenerationErrorMessage(error));
            await this.refreshQuota();
        } finally {
            this.isGenerating.set(false);
        }
    }

    private selectFile(file: File): void {
        const quota = this.quota();
        if (this.isQuotaLoading() || !quota || quota.remaining === 0 || this.isGenerating()) {
            return;
        }

        if (!file.type.startsWith('image/')) {
            this.errorMessage.set('Selecciona un archivo de imagen válido.');
            return;
        }

        this.revokePreviewUrl();
        this.selectedFile.set(file);
        this.previewUrl.set(URL.createObjectURL(file));
        this.errorMessage.set(null);
    }

    private async loadQuota(): Promise<void> {
        this.isQuotaLoading.set(true);
        this.quotaErrorMessage.set(null);

        try {
            await firstValueFrom(this.stagingService.getQuota());
        } catch (error) {
            this.logger.error('Could not load quota', error, 'VirtualStaging');
            this.quotaErrorMessage.set('No pudimos consultar tus generaciones disponibles. Inténtalo nuevamente.');
        } finally {
            this.isQuotaLoading.set(false);
        }
    }

    private loadSelectedProduct(productId: string): void {
        this.catalog.findProduct(productId).pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(({ product, message }) => {
                if (this.selectedProductId()) return;
                this.selectionMessage.set(message);
                if (product) {
                    this.selectedProductId.set(product.id);
                    this.selectedProductDetails.set(product);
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
            await firstValueFrom(this.stagingService.getQuota());
        } catch (error) {
            this.logger.error('Could not refresh quota', error, 'VirtualStaging');
        }
    }

    private getGenerationErrorMessage(error: unknown): string {
        const appError = toAppError(error);

        if (appError.kind === 'rate-limit') {
            return 'Has alcanzado el límite de 10 generaciones de hoy. Inténtalo nuevamente mañana.';
        }

        if (appError.kind === 'validation' || appError.kind === 'not-found') {
            return 'El producto seleccionado ya no está disponible para generar esta visualización.';
        }

        return 'No pudimos generar la imagen. Inténtalo nuevamente.';
    }

    private revokePreviewUrl(): void {
        const currentUrl = this.previewUrl();
        if (currentUrl) {
            URL.revokeObjectURL(currentUrl);
        }
    }
}
