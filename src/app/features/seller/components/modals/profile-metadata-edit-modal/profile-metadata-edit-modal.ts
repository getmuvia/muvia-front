import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SellerEditDialog } from '../seller-edit-dialog/seller-edit-dialog';

export interface ProfileMetadataFormData {
  businessName: string;
  description: string;
  offersRepairs: boolean;
  repairScope: string;
  repairDetails: string;
  repairsExternalProducts: boolean;
}

@Component({
  selector: 'app-profile-metadata-edit-modal',
  imports: [TranslatePipe, ReactiveFormsModule, SellerEditDialog],
  templateUrl: './profile-metadata-edit-modal.html',
})
export class ProfileMetadataEditModal {
  readonly isOpen = input(false);
  readonly returnFocusTo = input<HTMLElement | null>(null);
  readonly initialData = input<ProfileMetadataFormData | null>(null);
  readonly isLoading = input(false);
  readonly errorMessage = input<TranslationKey | null>(null);

  readonly save = output<ProfileMetadataFormData>();
  readonly closeModal = output<void>();
  readonly formChange = output<void>();

  private readonly fb = inject(FormBuilder);
  readonly form = this.fb.nonNullable.group({
    businessName: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    description: [''],
    offersRepairs: [false],
    repairScope: [''],
    repairDetails: [''],
    repairsExternalProducts: [false],
  });

  readonly businessName = this.form.controls.businessName;
  readonly repairScope = this.form.controls.repairScope;

  constructor() {
    this.form.controls.offersRepairs.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((enabled) => {
        this.repairScope.setValidators(
          enabled ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(160)] : [],
        );
        this.form.controls.repairDetails.setValidators(enabled ? [Validators.maxLength(500)] : []);
        this.repairScope.updateValueAndValidity({ emitEvent: false });
        this.form.controls.repairDetails.updateValueAndValidity({ emitEvent: false });
      });
    effect(() => {
      const data = this.initialData();
      if (!this.isOpen() || !data) return;

      this.form.setValue({
        businessName: data.businessName,
        description: data.description,
        offersRepairs: data.offersRepairs ?? false,
        repairScope: data.repairScope ?? '',
        repairDetails: data.repairDetails ?? '',
        repairsExternalProducts: data.repairsExternalProducts ?? false,
      });
      this.form.markAsPristine();
      this.form.markAsUntouched();
    });
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.isLoading()) return;

    const value = this.form.getRawValue();
    this.save.emit({
      businessName: value.businessName.trim(),
      description: value.description.trim(),
      offersRepairs: value.offersRepairs,
      repairScope: value.offersRepairs ? value.repairScope.trim() : '',
      repairDetails: value.offersRepairs ? value.repairDetails.trim() : '',
      repairsExternalProducts: value.offersRepairs && value.repairsExternalProducts,
    });
  }
}
