import { Injectable } from '@angular/core';

@Injectable({
    providedIn: 'root'
})
export class ImageOptimizerService {
    async compressImage(file: File): Promise<File> {
        if (!file.type.startsWith('image/')) {
            return file;
        }

        try {
            const { default: imageCompression } = await import('browser-image-compression');
            const compressedFile = await imageCompression(file, {
                maxSizeMB: 1,
                maxWidthOrHeight: 1920,
                useWebWorker: true,
                fileType: 'image/webp',
                initialQuality: 0.8
            });
            const newName = this.ensureWebpExtension(file.name);

            return new File([compressedFile], newName, { type: 'image/webp' });
        } catch (error) {
            console.error('Image compression failed:', error);
            return file;
        }
    }

    private ensureWebpExtension(filename: string): string {
        const lastDotIndex = filename.lastIndexOf('.');
        if (lastDotIndex === -1) return `${filename}.webp`;
        return `${filename.substring(0, lastDotIndex)}.webp`;
    }
}
