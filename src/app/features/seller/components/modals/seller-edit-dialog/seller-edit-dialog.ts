import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { TranslationKey, TranslationMessage } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';

@Component({
  selector: 'app-seller-edit-dialog',
  imports: [TranslatePipe],
  templateUrl: './seller-edit-dialog.html',
})
export class SellerEditDialog {
  readonly isOpen = input.required<boolean>();
  readonly title = input.required<TranslationKey>();
  readonly titleId = input.required<string>();
  readonly isSaving = input(false);
  readonly canSave = input.required<boolean>();
  readonly wide = input(false);
  readonly saveIcon = input('save');
  readonly errorMessage = input<TranslationMessage | null>(null);
  readonly validationMessage = input<TranslationKey | null>(null);

  readonly save = output<void>();
  readonly dismiss = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');
  private readonly injector = inject(Injector);

  constructor() {
    afterRenderEffect({
      write: () => {
        const dialog = this.dialog().nativeElement;
        if (!this.isOpen()) {
          if (dialog.open) dialog.close();
          return;
        }

        if (!dialog.open) dialog.showModal();
        if (this.isSaving()) {
          const focused = dialog.ownerDocument.activeElement;
          if (!dialog.contains(focused) || focused?.matches(':disabled, [aria-disabled="true"]')) {
            this.heading().nativeElement.focus();
          }
        }
      },
    });
  }

  keepTabInside(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;

    const dialog = this.dialog().nativeElement;
    const controls = Array.from(
      dialog.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
    ).filter(
      (control) =>
        control.tabIndex >= 0 &&
        !control.matches(':disabled') &&
        control.getClientRects().length > 0,
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }

    const focused = dialog.ownerDocument.activeElement;
    const wraps = event.shiftKey
      ? focused === first || focused === this.heading().nativeElement
      : focused === last;
    if (wraps) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  requestClose(): void {
    if (!this.isSaving()) this.dismiss.emit();
  }

  onCancel(event: Event): void {
    event.preventDefault();
    this.requestClose();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.requestClose();
  }

  onSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (this.isSaving() || !this.canSave()) return;

    this.save.emit();
    afterNextRender(
      {
        write: () => {
          if (this.isOpen() && !this.isSaving() && this.validationMessage()) {
            this.dialog().nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
          }
        },
      },
      { injector: this.injector },
    );
  }
}
