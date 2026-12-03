import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { VirtualStagingService } from '@core/services/virtual-staging/virtual-staging';
import { ProductCard } from '@shared/components/product-card/product-card';
import { LoggerService } from '@core/services/logger/logger';

const DOWNLOAD_URL_LIFETIME_MS = 40_000;
const DOWNLOAD_EXTENSIONS = new Map([
    ['image/jpeg', '.jpg'],
    ['image/jpg', '.jpg'],
    ['image/png', '.png'],
    ['image/webp', '.webp'],
]);

async function downloadExtension(blob: Blob): Promise<string> {
    // Older staged images can have a storage content type that differs from the image bytes.
    const header = String.fromCharCode(...new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
    if (header.startsWith('\x89PNG\r\n\x1a\n')) return '.png';
    if (header.startsWith('\xff\xd8\xff')) return '.jpg';
    if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return '.webp';

    const mimeType = blob.type.split(';', 1)[0].trim().toLowerCase();
    return DOWNLOAD_EXTENSIONS.get(mimeType) ?? '';
}

@Component({
    selector: 'app-result',
    imports: [TranslatePipe, ProductCard],
    templateUrl: './result.html',
})
export class Result {
    private readonly router = inject(Router);
    private readonly stagingService = inject(VirtualStagingService);
    private readonly logger = inject(LoggerService);

    readonly result = this.stagingService.currentResult;
    readonly originalImageUrl = this.stagingService.originalImageUrl;
    readonly sliderPosition = signal(50);

    constructor() {
        this.stagingService.getActiveResult();
        effect(() => {
            if (!this.result()) {
                void this.router.navigate(['/virtual-staging'], { replaceUrl: true });
            }
        });
    }

    onSliderChange(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.sliderPosition.set(Number(input.value));
    }

    async downloadImage(): Promise<void> {
        const result = this.stagingService.getActiveResult();
        if (!result) return;
        const imageUrl = result.stagedImageUrl;

        try {
            const response = await fetch(imageUrl);
            if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
            const blob = await response.blob();
            const extension = await downloadExtension(blob);
            if (this.stagingService.getActiveResult() !== result) return;

            const link = document.createElement('a');
            const url = URL.createObjectURL(blob);
            link.href = url;
            link.download = `muvia-staging-${Date.now()}${extension}`;
            link.rel = 'noopener noreferrer';
            try {
                document.body.appendChild(link);
                link.click();
            } finally {
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
            }
        } catch (error) {
            if (this.stagingService.getActiveResult() !== result) return;
            this.logger.error('Error downloading image', error, 'VirtualStagingResult');
            window.open(imageUrl, '_blank', 'noopener,noreferrer');
        }
    }
}
