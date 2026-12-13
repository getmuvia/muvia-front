import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, EMPTY, filter, finalize, merge, Observable, Subject, switchMap, takeUntil, tap, throwError } from 'rxjs';
import { UploadFileService } from '../uploadFile/upload-file';
import type {
    VirtualStagingQuota,
    VirtualStagingRequest,
    VirtualStagingResponse,
    VirtualStagingResult,
} from '@core/models/ai/virtual-staging.models';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { AuthStateService } from '@core/auth/services/auth-state';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import type { ProductSummary } from '@core/models/product/product-summary';

@Injectable({
    providedIn: 'root'
})
export class VirtualStagingService {
    private readonly http = inject(HttpClient);
    private readonly uploadService = inject(UploadFileService);
    private readonly authState = inject(AuthStateService);
    private readonly sessionChanges = this.authState.sessionChanges;
    private readonly generationStarted = new Subject<void>();
    private resultExpiryTimer?: ReturnType<typeof setTimeout>;

    private readonly _currentResult = signal<VirtualStagingResult | null>(null);
    readonly currentResult = this._currentResult.asReadonly();

    private readonly _originalImageUrl = signal<string | null>(null);
    readonly originalImageUrl = this._originalImageUrl.asReadonly();

    private readonly _quota = signal<VirtualStagingQuota | null>(null);
    readonly quota = this._quota.asReadonly();

    constructor() {
        this.sessionChanges.pipe(takeUntilDestroyed()).subscribe(() => {
            this.clearResult();
            this._quota.set(null);
        });
        inject(DestroyRef).onDestroy(() => this.clearResult());
    }

    getQuota(): Observable<VirtualStagingQuota> {
        const session = this.authState.getSession();
        return defer(() => {
            if (!session || !this.authState.isCurrentSession(session)) return EMPTY;

            return this.http.get<VirtualStagingQuota>(`${API_ENDPOINTS.AI.VIRTUAL_STAGING}/quota`, {
                context: createHttpErrorFeedbackContext('local'),
            }).pipe(
                takeUntil(this.sessionChanges),
                filter(() => this.authState.isCurrentSession(session)),
                tap(quota => this._quota.set(quota)),
            );
        });
    }

    generateStagedRoom(file: File, selectedProduct: ProductSummary): Observable<VirtualStagingResponse> {
        const session = this.authState.getSession();
        return defer(() => {
            if (!session || !this.authState.isCurrentSession(session)) return EMPTY;

            this.generationStarted.next();
            this.clearResult();
            const previewUrl = URL.createObjectURL(file);
            this._originalImageUrl.set(previewUrl);

            return defer(() => this.uploadService.uploadPrivateFile(
                file,
                API_ENDPOINTS.AI.VIRTUAL_STAGING_UPLOAD,
                'local',
            )).pipe(
                switchMap(({ key }) => {
                    const requestBody: VirtualStagingRequest = {
                        gcsStorageKey: key,
                        productId: selectedProduct.id,
                        preferredStyle: 'modern',
                    };

                    return this.http.post<VirtualStagingResponse>(API_ENDPOINTS.AI.VIRTUAL_STAGING, requestBody, {
                        context: createHttpErrorFeedbackContext('local', {
                            expectedStatuses: [400, 404, 422],
                        }),
                    });
                }),
                takeUntil(merge(this.generationStarted, this.sessionChanges)),
                filter(() => this.authState.isCurrentSession(session)),
                tap(response => this.saveResult(response, selectedProduct)),
                catchError(error => this.authState.isCurrentSession(session) ? throwError(() => error) : EMPTY),
                finalize(() => {
                    if (this._originalImageUrl() === previewUrl && !this._currentResult()) this.clearResult();
                }),
            );
        });
    }

    getActiveResult(): VirtualStagingResult | null {
        const result = this._currentResult();
        if (result && Date.parse(result.stagedImageExpiresAt) <= Date.now()) {
            this.clearResult();
            return null;
        }
        return result;
    }

    private saveResult(
        { stagedImageUrl, stagedImageExpiresAt, quota }: VirtualStagingResponse,
        selectedProduct: ProductSummary,
    ): void {
        this._quota.set(quota);
        const remainingTime = Date.parse(stagedImageExpiresAt) - Date.now();
        if (!Number.isFinite(remainingTime) || remainingTime <= 0) {
            this.clearResult();
            return;
        }
        this._currentResult.set({ stagedImageUrl, stagedImageExpiresAt, selectedProduct });
        this.resultExpiryTimer = setTimeout(() => this.clearResult(), remainingTime);
    }

    private clearResult(): void {
        clearTimeout(this.resultExpiryTimer);
        this.resultExpiryTimer = undefined;
        this._currentResult.set(null);
        const currentUrl = this._originalImageUrl();
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        this._originalImageUrl.set(null);
    }
}
