import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { I18nService } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { SellerEditDialog } from '../seller-edit-dialog/seller-edit-dialog';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

@Component({
  selector: 'app-image-editor-modal',
  imports: [TranslatePipe, SellerEditDialog],
  templateUrl: './image-editor-modal.html',
  styles: `
    .crop-guide::before {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      box-shadow: 0 0 0 100vmax var(--color-ink);
      opacity: 0.6;
      content: '';
    }
  `,
})
export class ImageEditorModal {
  readonly isOpen = input(false);
  readonly mode = input<'cover' | 'avatar'>('cover');
  readonly isLoading = input(false);
  readonly errorMessage = input<string | null>(null);
  readonly save = output<File>();
  readonly cancel = output<void>();
  readonly selectionChange = output<void>();

  private readonly i18n = inject(I18nService);
  private readonly fileError = signal<{ key: 'files.profileImageType' | 'files.imageSize'; file: string } | null>(null);
  readonly previewUrl = signal('');
  readonly selectedFile = signal<File | null>(null);

  readonly displayedError = computed(() => {
    const error = this.fileError();
    return error ? this.i18n.t(error.key, { file: error.file }) : this.errorMessage();
  });

  constructor() {
    effect(() => {
      if (!this.isOpen()) {
        this.selectedFile.set(null);
        this.previewUrl.set('');
        this.fileError.set(null);
      }
    });
  }

  onFileSelected(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.isLoading()) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      this.fileError.set({ key: 'files.profileImageType', file: file.name });
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      this.fileError.set({ key: 'files.imageSize', file: file.name });
      return;
    }

    this.fileError.set(null);
    this.selectedFile.set(file);
    this.selectionChange.emit();
    const reader = new FileReader();
    reader.onload = () => {
      if (this.selectedFile() === file && typeof reader.result === 'string') {
        this.previewUrl.set(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  onSave(): void {
    const file = this.selectedFile();
    if (file && !this.isLoading()) this.save.emit(file);
  }
}
