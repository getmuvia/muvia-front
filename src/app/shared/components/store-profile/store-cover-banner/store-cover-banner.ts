import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, computed, input, output, signal } from '@angular/core';
import { EditTriggerButton } from '@shared/components/buttons/edit-trigger-button/edit-trigger-button';

@Component({
    selector: 'app-store-cover-banner',
    imports: [TranslatePipe, EditTriggerButton],
    templateUrl: './store-cover-banner.html'
})
export class StoreCoverBanner {
    readonly coverImage = input<string | null>(null);
    readonly isLoading = input(false);
    readonly editable = input(false);
    readonly priority = input(false);
    private readonly failedImage = signal<string | null>(null);
    readonly edit = output<HTMLButtonElement>();

    coverImageUrl = computed(() => {
        const image = this.coverImage();
        return image && image !== this.failedImage() ? image : null;
    });

    onImageError(): void {
        this.failedImage.set(this.coverImage());
    }
}
