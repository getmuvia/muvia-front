import { TranslatePipe, UiTextPipe } from '@core/services/i18n/translation-pipes';
import { Component, inject, signal, input, afterNextRender, DestroyRef, effect, computed, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ProductDetailStore } from '@core/services/product/product-detail.store';
import { ProductService } from '@core/services/product/product';
import { CategoryService } from '@core/services/category/category';
import { LoggerService } from '@core/services/logger/logger';
import { MarketService } from '@core/services/market/market';
import { I18nService } from '@core/services/i18n/i18n';
import { firstValueFrom } from 'rxjs';
import { Category } from '@core/models/category/category';
import { Product, ProductAsset } from '@core/models/product/product';
import { ProductFormData } from '@core/models/product/product-form.model';
import { CreateProductDto, CreateProductAsset } from '@core/models/product/create-product.dto';
import { UpdateProductDto } from '@core/models/product/update-product.dto';
import { toAppError, type AppError } from '@core/models/errors/api-error.model';
import { resolveProductListing } from '@core/models/product/product-price';
import { ProductForm } from './components';
import type { Model3dFileSelection, Model3dSlot } from './components/model-3d-upload/model-3d-upload';
import {
    DraftFileUploadError,
    DraftSubmissionCancelledError,
    ProductDraftAssets,
    ProductDraftFiles,
} from './product-draft-files';
import {
    mapProductToFormData,
    buildCreateDto,
    buildUpdateDto,
    extractImageAssets,
    extract3dAsset,
    checkAssetsChanged,
    buildAssetsForUpdate,
    combineAssets,
    MAX_PRODUCT_IMAGES,
} from './utils';

interface ProductPricing {
    currencyCode: string;
    listingId?: string;
}

interface ProductSubmission {
    id: string | null;
    form: ProductFormData;
    keywords: string[];
    assets: ProductDraftAssets;
    originalAssets: ProductAsset[];
    hasAssetsChanged: boolean;
    pricing: ProductPricing;
}

const PRODUCT_MUTATION_OPTIONS = {
    errorFeedback: 'local',
    errorTelemetry: { expectedStatuses: [400, 409, 422] },
} as const;

@Component({
    selector: 'app-product-create',
    imports: [TranslatePipe, UiTextPipe, ProductForm],
    templateUrl: './product-create.html',
    styleUrl: './product-create.css',
    providers: [ProductDetailStore, ProductDraftFiles]
})
export class ProductCreate {
    private readonly destroyRef = inject(DestroyRef);
    private readonly logger = inject(LoggerService);
    private readonly router = inject(Router);
    private readonly productDetailStore = inject(ProductDetailStore);
    private readonly productService = inject(ProductService);
    private readonly categoryService = inject(CategoryService);
    private readonly draftFiles = inject(ProductDraftFiles);
    private readonly market = inject(MarketService);
    private readonly i18n = inject(I18nService);

    // Edit mode state
    readonly id = input<string | null>(null);
    isEditMode = computed(() => !!this.id());

    // Form data (passed to child)
    formData = signal<ProductFormData | null>(null);
    private readonly pricing = signal<ProductPricing | null>(null);
    private readonly pricingError = signal<Pick<AppError, 'message' | 'retryable'> | null>(null);
    readonly currencyCode = computed(() => this.pricing()?.currencyCode ?? '');
    categories = signal<Category[]>([]);
    isLoadingCategories = signal(true);
    hasCategoryLoadError = signal(false);
    isSubmitting = signal(false);
    submissionError = signal<string | null>(null);

    // Asset state
    keywords = signal<string[]>([]);
    imageAssets = signal<CreateProductAsset[]>([]);
    model3dGlbAsset = signal<CreateProductAsset | null>(null);
    model3dUsdzAsset = signal<CreateProductAsset | null>(null);
    originalAssets = signal<ProductAsset[]>([]);
    private editorVersion = 0;
    private isDestroyed = false;

    readonly productLoadError = computed(() => {
        const pricingError = this.pricingError();
        if (pricingError) return pricingError.message;
        if (!this.isEditMode() || this.formData() || !this.productDetailStore.isError()) {
            return null;
        }

        return this.productDetailStore.error()?.message || 'No pudimos cargar el producto.';
    });

    readonly canRetryProductLoad = computed(() =>
        this.pricingError()?.retryable ?? this.productDetailStore.error()?.retryable ?? false
    );

    readonly isLoadingProduct = computed(() =>
        !this.pricing() && !this.productLoadError()
    );

    // Asset change detection
    hasAssetsChanged = computed(() => checkAssetsChanged(
        this.originalAssets(),
        combineAssets(
            this.imageAssets(),
            this.model3dGlbAsset(),
            this.model3dUsdzAsset()
        ),
        this.draftFiles.pendingCount()
    ));

    constructor() {
        this.destroyRef.onDestroy(() => {
            this.isDestroyed = true;
        });

        afterNextRender(() => {
            this.loadCategories();
        });

        effect(() => {
            const id = this.id();
            this.resetProductData();
            this.productDetailStore.loadProduct(id ?? null);
            if (!id) this.loadPublicationMarket();
        });

        effect(() => {
            const product = this.productDetailStore.product();
            if (product && product.id === this.id()) {
                this.populateFromProduct(product);
            }
        });
    }

    private populateFromProduct(product: Product): void {
        const listing = resolveProductListing(product, untracked(() => this.market.selectedMarket().code));
        if (!listing) {
            this.pricingError.set({ message: 'seller.priceOfferUnavailable', retryable: false });
            return;
        }
        this.pricingError.set(null);
        this.pricing.set({ currencyCode: listing.currencyCode, listingId: listing.id });
        this.formData.set(mapProductToFormData(product, listing));
        this.keywords.set(product.keywords || []);
        this.originalAssets.set([...product.assets]);
        this.setAssets({
            images: extractImageAssets(product),
            glb: extract3dAsset(product, 'glb'),
            usdz: extract3dAsset(product, 'usdz'),
        });
        this.draftFiles.retain(new Set());
    }

    retryProductLoad(): void {
        if (this.isLoadingProduct() || !this.canRetryProductLoad()) return;
        const id = this.id();
        if (id) this.productDetailStore.loadProduct(id);
        else this.loadPublicationMarket();
    }

    private loadPublicationMarket(): void {
        const version = this.editorVersion;
        this.pricingError.set(null);
        this.productService.getPublicationMarket({
            errorFeedback: 'local',
            errorTelemetry: { expectedStatuses: [400, 404] },
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: ({ currencyCode }) => {
                if (this.isCurrentEditor(version)) this.pricing.set({ currencyCode });
            },
            error: (error: unknown) => {
                if (!this.isCurrentEditor(version)) return;
                const unavailable = this.i18n.t('seller.publicationMarketUnavailable');
                this.pricingError.set(toAppError(error, {
                    fallbackMessage: unavailable,
                    codeMessages: {
                        VENDOR_LOCATION_REQUIRED: unavailable,
                        MARKET_NOT_AVAILABLE: unavailable,
                    },
                }));
            },
        });
    }

    retryCategories(): void {
        if (this.hasCategoryLoadError()) this.loadCategories();
    }

    private loadCategories(): void {
        this.isLoadingCategories.set(true);
        this.hasCategoryLoadError.set(false);
        this.categoryService.getCategories().pipe(
            takeUntilDestroyed(this.destroyRef)
        ).subscribe({
            next: (categories) => {
                this.categories.set(categories);
                this.isLoadingCategories.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.logger.error('Failed to load categories', error, 'ProductCreate');
                this.categories.set([]);
                this.hasCategoryLoadError.set(true);
                this.isLoadingCategories.set(false);
            }
        });
    }

    // Event handlers from child form
    onKeywordsChange(keywords: string[]): void {
        if (this.isSubmitting()) return;
        this.keywords.set(keywords);
    }

    onImagesChange(assets: CreateProductAsset[]): void {
        if (this.isSubmitting() || this.isDestroyed) return;
        this.imageAssets.set(assets);
        this.retainDraftPreviews();
    }

    onImageFilesSelected(files: readonly File[]): void {
        if (this.isSubmitting() || this.isDestroyed) return;

        const current = this.imageAssets();
        const available = Math.max(0, MAX_PRODUCT_IMAGES - current.length);
        const selected = files.slice(0, available);
        if (!selected.length) return;

        const needsPrimary = !current.some(asset => asset.isPrimary);
        const added = selected.map((file, index): CreateProductAsset => ({
            url: this.draftFiles.createPreview(file, 'image'),
            type: 'image',
            isPrimary: needsPrimary && index === 0,
            metadata: { alt: file.name.replace(/\.[^/.]+$/, '') },
        }));
        this.imageAssets.set([...current, ...added]);
        this.submissionError.set(null);
    }

    onModelFileSelected({ slot, file, extension }: Model3dFileSelection): void {
        if (this.isSubmitting() || this.isDestroyed) return;

        this.setModelAsset(slot, {
            url: this.draftFiles.createPreview(file, 'model_3d'),
            type: 'model_3d',
            isPrimary: false,
            metadata: {
                format: extension.slice(1),
                originalName: file.name,
                scale: '1:1',
                arPlacement: 'floor',
            },
        });
        this.submissionError.set(null);
    }

    onModelRemoved(slot: Model3dSlot): void {
        if (this.isSubmitting() || this.isDestroyed) return;
        this.setModelAsset(slot, null);
    }

    private setModelAsset(slot: Model3dSlot, asset: CreateProductAsset | null): void {
        const target = slot === 'glb' ? this.model3dGlbAsset : this.model3dUsdzAsset;
        target.set(asset);
        this.retainDraftPreviews();
    }

    private retainDraftPreviews(): void {
        const assets = combineAssets(this.imageAssets(), this.model3dGlbAsset(), this.model3dUsdzAsset());
        this.draftFiles.retain(new Set(assets.map(asset => asset.url)));
    }

    private setAssets(assets: ProductDraftAssets): void {
        this.imageAssets.set(assets.images);
        this.model3dGlbAsset.set(assets.glb);
        this.model3dUsdzAsset.set(assets.usdz);
    }

    async onFormSubmit(formValue: ProductFormData): Promise<void> {
        const pricing = this.pricing();
        if (this.isSubmitting() || this.isDestroyed || !pricing) return;

        const version = this.editorVersion;
        const submission = this.captureSubmission(formValue, pricing);
        this.isSubmitting.set(true);
        this.submissionError.set(null);

        try {
            await this.draftFiles.save(submission.assets, async assets => {
                await this.persistProduct(submission, assets);
                if (this.isCurrentEditor(version)) this.setAssets(assets);
            });
            if (!this.isCurrentEditor(version)) return;
            await this.router.navigate(['/seller/profile']);
        } catch (error) {
            if (!(error instanceof DraftSubmissionCancelledError) && this.isCurrentEditor(version)) {
                this.logger.error('Failed to save product', error, 'ProductCreate');
                this.submissionError.set(this.getSubmissionErrorMessage(error));
            }
        } finally {
            if (this.isCurrentEditor(version)) this.isSubmitting.set(false);
        }
    }

    async onCancel(): Promise<void> {
        if (this.isSubmitting()) return;

        await this.router.navigate(['/seller/profile']);
    }

    private isCurrentEditor(version: number): boolean {
        return !this.isDestroyed && version === this.editorVersion;
    }

    private resetProductData(): void {
        this.editorVersion++;
        this.draftFiles.reset();
        this.isSubmitting.set(false);
        this.formData.set(null);
        this.pricing.set(null);
        this.pricingError.set(null);
        this.keywords.set([]);
        this.originalAssets.set([]);
        this.setAssets({ images: [], glb: null, usdz: null });
        this.submissionError.set(null);
    }

    private getSubmissionErrorMessage(error: unknown): string {
        if (error instanceof DraftFileUploadError) {
            return `No pudimos subir “${error.fileName}”. Revisa tu conexión e inténtalo nuevamente; tus datos siguen guardados en el formulario.`;
        }

        const appError = toAppError(error, {
            fallbackMessage: 'No pudimos guardar el producto.',
            codeMessages: {
                PRODUCT_LIMIT_REACHED: 'Alcanzaste el límite de productos permitidos.',
                PRODUCT_CURRENCY_CHANGED: this.i18n.t('seller.priceCurrencyChanged'),
            },
        });
        return `${appError.message} Tus datos siguen guardados en el formulario.`;
    }

    private captureSubmission(formValue: ProductFormData, pricing: ProductPricing): ProductSubmission {
        const copyAsset = (asset: CreateProductAsset): CreateProductAsset => ({
            ...asset, metadata: { ...asset.metadata },
        });
        const glb = this.model3dGlbAsset();
        const usdz = this.model3dUsdzAsset();
        return {
            id: this.id(),
            form: { ...formValue },
            keywords: [...this.keywords()],
            assets: {
                images: this.imageAssets().map(copyAsset),
                glb: glb ? copyAsset(glb) : null,
                usdz: usdz ? copyAsset(usdz) : null,
            },
            originalAssets: [...this.originalAssets()],
            hasAssetsChanged: this.hasAssetsChanged(),
            pricing,
        };
    }

    private async persistProduct(submission: ProductSubmission, resolvedAssets: ProductDraftAssets): Promise<void> {
        const allAssets = combineAssets(
            resolvedAssets.images,
            resolvedAssets.glb,
            resolvedAssets.usdz
        );

        if (!submission.id) {
            const dto: CreateProductDto = {
                ...buildCreateDto(submission.form, submission.keywords, allAssets),
                currencyCode: submission.pricing.currencyCode,
            };
            await firstValueFrom(this.productService.createProduct(dto, PRODUCT_MUTATION_OPTIONS));
            return;
        }

        const updateAssets = submission.hasAssetsChanged
            ? buildAssetsForUpdate(
                resolvedAssets.images,
                resolvedAssets.glb,
                resolvedAssets.usdz,
                submission.originalAssets
            )
            : undefined;

        const dto: UpdateProductDto = {
            ...buildUpdateDto(submission.form, submission.keywords, updateAssets),
            ...submission.pricing,
        };
        await firstValueFrom(this.productService.updateProduct(submission.id, dto, PRODUCT_MUTATION_OPTIONS));
    }
}
