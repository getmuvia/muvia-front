import { TranslatePipe, UiTextPipe } from '@core/services/i18n/translation-pipes';
import { Component, ElementRef, effect, inject, input, output } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  type FormControl,
} from '@angular/forms';
import type { BusinessHours, SocialLink } from '@core/models/user/vendor-profile';

const DEFAULT_BUSINESS_HOURS = { open: '09:00', close: '18:00', isClosed: false };

export interface SidebarFormData {
  aboutMe: string;
  businessHours: BusinessHours;
  socialLinks: SocialLink[];
}

@Component({
  selector: 'app-sidebar-edit-modal',
  standalone: true,
  imports: [TranslatePipe, UiTextPipe, ReactiveFormsModule],
  template: `
    @if (isOpen()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center p-4 scrim backdrop-blur-sm"
        (click)="close()"
      >
        <div
          class="bg-canvas rounded-dialog w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fade-in-up"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sidebar-edit-title"
          (click)="$event.stopPropagation()"
        >
          <!-- Header -->
          <div
            class="px-6 py-4 border-b border-line flex justify-between items-center bg-canvas sticky top-0 z-10"
          >
            <h3 id="sidebar-edit-title" class="text-ink type-card-title">
              {{ 'seller.editInformation' | translate }}
            </h3>
            <button
              type="button"
              (click)="close()"
              [attr.aria-label]="'common.close' | translate"
              [disabled]="isLoading()"
              class="text-ink hover:text-ink transition-colors rounded-full p-1 hover:bg-paper disabled:opacity-50"
            >
              <span class="material-symbols-outlined icon-lg">close</span>
            </button>
          </div>

          <!-- Body -->
          <div
            class="p-6 overflow-y-auto flex flex-col gap-6"
            [formGroup]="form"
            (input)="formChange.emit()"
            (change)="formChange.emit()"
          >
            @if (errorMessage()) {
              <p
                class="rounded-control border border-error/20 bg-error/5 p-3 font-medium text-error type-body"
                role="alert"
              >
                {{ errorMessage() | uiText }}
              </p>
            }

            @if (form.invalid && form.touched) {
              <p
                class="rounded-control border border-error/20 bg-error/5 p-3 font-bold text-error type-body"
                role="alert"
              >
                {{ 'seller.reviewTheHighlightedSocialLinksBeforeSaving' | translate }}
              </p>
            }

            <!-- About Me -->
            <div class="flex flex-col gap-2">
              <label class="text-sm font-bold text-ink">{{
                'seller.aboutUs' | translate
              }}</label>
              <textarea
                formControlName="aboutMe"
                rows="4"
                class="w-full px-4 py-2 rounded-control border border-line bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-ink resize-none type-control"
                [placeholder]="'seller.yourBusinessDescription' | translate"
              ></textarea>
            </div>

            <!-- Business Hours -->
            <div class="flex flex-col gap-3">
              <label class="text-sm font-bold text-ink">{{
                'seller.businessHours' | translate
              }}</label>
              <div
                class="flex flex-col gap-2 bg-paper p-4 rounded-panel border border-line"
              >
                <div formGroupName="businessHours">
                  @for (day of weekDays; track day.key) {
                    <div
                      [formGroupName]="day.key"
                      class="flex flex-wrap items-center gap-3 py-1 border-b border-line last:border-0 hover:bg-canvas px-2 rounded-panel transition-colors"
                    >
                      <span class="w-24 text-sm font-medium text-ink">{{
                        day.label | uiText
                      }}</span>

                      <label class="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          formControlName="isClosed"
                          class="accent-ink w-4 h-4 rounded-control"
                        />
                        <span class="text-sm text-ink">{{
                          'seller.closed' | translate
                        }}</span>
                      </label>

                      @if (!form.get('businessHours')?.get(day.key)?.get('isClosed')?.value) {
                        <div class="flex items-center gap-2 ml-auto sm:ml-0">
                          <input
                            type="time"
                            formControlName="open"
                            class="px-2 py-1 rounded-control border border-line bg-paper text-ink type-control"
                          />
                          <span class="text-ink">-</span>
                          <input
                            type="time"
                            formControlName="close"
                            class="px-2 py-1 rounded-control border border-line bg-paper text-ink type-control"
                          />
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>

            <!-- Social Links -->
            <div class="flex flex-col gap-3">
              <div class="flex justify-between items-center">
                <label class="text-sm font-bold text-ink">{{
                  'seller.socialLinks' | translate
                }}</label>
                <button
                  type="button"
                  (click)="addSocialLink()"
                  class="text-ink hover:text-ink font-bold flex items-center gap-1 type-control"
                >
                  <span class="material-symbols-outlined icon-md">add</span>
                  {{ 'seller.add' | translate }}
                </button>
              </div>

              <div formArrayName="socialLinks" class="flex flex-col gap-3">
                @for (link of socialLinksControls.controls; track $index) {
                  <div [formGroupName]="$index" class="flex flex-col gap-1 animate-fade-in-up">
                    <div class="flex items-center gap-2">
                      <select
                        formControlName="icon"
                        [attr.aria-label]="'seller.socialType' | translate: { index: $index + 1 }"
                        class="px-3 py-2 rounded-control border border-line bg-paper text-ink max-w-[120px] type-control"
                      >
                        <option value="language">{{ 'seller.website' | translate }}</option>
                        <option value="instagram">Instagram</option>
                        <option value="facebook">Facebook</option>
                        <option value="twitter">Twitter</option>
                        <option value="pinterest">Pinterest</option>
                      </select>
                      <input
                        [id]="'social-name-' + $index"
                        type="text"
                        formControlName="name"
                        [attr.aria-label]="'seller.socialName' | translate: { index: $index + 1 }"
                        [attr.aria-invalid]="isSocialFieldInvalid($index, 'name')"
                        [attr.aria-describedby]="
                          isSocialFieldInvalid($index, 'name')
                            ? 'social-name-error-' + $index
                            : null
                        "
                        [placeholder]="'seller.nameEGInstagram' | translate"
                        class="flex-1 px-3 py-2 rounded-control border border-line bg-paper text-ink placeholder:text-ink w-0 min-w-[80px] type-control"
                      />
                      <input
                        [id]="'social-url-' + $index"
                        type="url"
                        formControlName="url"
                        [attr.aria-label]="
                          'seller.socialAddress' | translate: { index: $index + 1 }
                        "
                        [attr.aria-invalid]="isSocialFieldInvalid($index, 'url')"
                        [attr.aria-describedby]="
                          isSocialFieldInvalid($index, 'url') ? 'social-url-error-' + $index : null
                        "
                        [placeholder]="'seller.urlHttps' | translate"
                        class="flex-[2] px-3 py-2 rounded-control border border-line bg-paper text-ink placeholder:text-ink w-0 min-w-[120px] type-control"
                      />
                      <button
                        type="button"
                        (click)="removeSocialLink($index)"
                        [attr.aria-label]="
                          'seller.removeSocialLink' | translate: { index: $index + 1 }
                        "
                        class="p-2 text-error hover:bg-error/5 rounded-control"
                      >
                        <span class="material-symbols-outlined icon-md">delete</span>
                      </button>
                    </div>
                    @if (isSocialFieldInvalid($index, 'name')) {
                      <p
                        [id]="'social-name-error-' + $index"
                        class="font-medium text-error type-body"
                        role="alert"
                      >
                        {{ 'seller.enterANameForThisLink' | translate }}
                      </p>
                    }
                    @if (isSocialFieldInvalid($index, 'url')) {
                      <p
                        [id]="'social-url-error-' + $index"
                        class="font-medium text-error type-body"
                        role="alert"
                      >
                        {{ getSocialUrlError($index) | uiText }}
                      </p>
                    }
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="p-4 border-t border-line flex justify-end gap-3 bg-paper">
            <button
              type="button"
              (click)="close()"
              [disabled]="isLoading()"
              class="px-4 py-2 rounded-control font-medium text-ink hover:bg-mist transition-colors type-control"
            >
              {{ 'common.cancel' | translate }}
            </button>
            <button
              type="button"
              (click)="onSubmit()"
              [disabled]="isLoading() || form.pristine"
              class="px-6 py-2 rounded-control font-bold text-canvas bg-ink hover:bg-sand hover:text-ink transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 type-control"
            >
              @if (isLoading()) {
                <span class="material-symbols-outlined icon-md animate-spin">refresh</span>
              } @else {
                <span class="material-symbols-outlined icon-md">save</span>
              }
              {{ 'common.save' | translate }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [],
})
export class SidebarEditModal {
  readonly isOpen = input(false);
  readonly initialData = input<SidebarFormData | null>(null);
  readonly isLoading = input(false);
  readonly errorMessage = input<string | null>(null);

  readonly save = output<SidebarFormData>();
  readonly closeModal = output<void>();
  readonly formChange = output<void>();

  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly form = this.fb.group({
    aboutMe: '',
    businessHours: this.fb.record<FormGroup<{
      open: FormControl<string>;
      close: FormControl<string>;
      isClosed: FormControl<boolean>;
    }>>({}),
    socialLinks: this.fb.array<FormGroup<{
      name: FormControl<string>;
      url: FormControl<string>;
      icon: FormControl<SocialLink['icon']>;
    }>>([]),
  });

  readonly weekDays = [
    { key: 'monday', label: 'Lunes' },
    { key: 'tuesday', label: 'Martes' },
    { key: 'wednesday', label: 'Miércoles' },
    { key: 'thursday', label: 'Jueves' },
    { key: 'friday', label: 'Viernes' },
    { key: 'saturday', label: 'Sábado' },
    { key: 'sunday', label: 'Domingo' },
  ];

  constructor() {
    for (const { key } of this.weekDays) {
      this.form.controls.businessHours.addControl(key, this.fb.group(DEFAULT_BUSINESS_HOURS));
    }

    effect(() => {
      const data = this.initialData();
      if (this.isOpen() && data) {
        this.patchForm(data);
      }
    });
  }

  get socialLinksControls() {
    return this.form.controls.socialLinks;
  }

  addSocialLink(data: SocialLink = { name: '', url: '', icon: 'language' }): void {
    this.socialLinksControls.push(
      this.fb.group(
        {
          name: data.name,
          url: data.url,
          icon: data.icon,
        },
        { validators: (control) => this.validateSocialLink(control) },
      ),
    );
  }

  removeSocialLink(index: number): void {
    this.socialLinksControls.removeAt(index);
    this.form.markAsDirty();
  }

  private patchForm(data: SidebarFormData): void {
    this.form.controls.aboutMe.setValue(data.aboutMe || '');

    for (const { key } of this.weekDays) {
      const savedDay = data.businessHours?.[key];
      this.form.controls.businessHours.controls[key].reset({
        open: savedDay?.open ?? DEFAULT_BUSINESS_HOURS.open,
        close: savedDay?.close ?? DEFAULT_BUSINESS_HOURS.close,
        isClosed: savedDay?.isClosed ?? DEFAULT_BUSINESS_HOURS.isClosed,
      });
    }

    this.socialLinksControls.clear();
    if (data.socialLinks && Array.isArray(data.socialLinks)) {
      data.socialLinks.forEach((link: SocialLink) => this.addSocialLink(link));
    } else {
      this.addSocialLink();
    }
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (!this.form.valid || this.isLoading()) {
      queueMicrotask(() => {
        this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }

    const { aboutMe, socialLinks } = this.form.getRawValue();
    this.save.emit({
      aboutMe,
      businessHours: this.collectBusinessHours(),
      socialLinks: socialLinks
        .map((link) => ({ ...link, name: link.name.trim(), url: link.url.trim() }))
        .filter((link) => link.name || link.url),
    });
  }

  private collectBusinessHours(): BusinessHours {
    const hours: BusinessHours = {};
    const savedHours = this.initialData()?.businessHours;
    for (const { key } of this.weekDays) {
      const control = this.form.controls.businessHours.controls[key];
      if (control.pristine) {
        const savedDay = savedHours?.[key];
        if (savedDay) hours[key] = savedDay;
        continue;
      }

      const day = control.getRawValue();
      hours[key] = day.isClosed ? { ...day, open: '00:00', close: '00:00' } : day;
    }
    return hours;
  }

  close(): void {
    if (!this.isLoading()) this.closeModal.emit();
  }

  isSocialFieldInvalid(index: number, field: 'name' | 'url'): boolean {
    const group = this.socialLinksControls.at(index);
    if (!group.touched) return false;
    return field === 'name'
      ? group.hasError('nameRequired')
      : group.hasError('urlRequired') || group.hasError('urlPattern');
  }

  getSocialUrlError(index: number): string {
    const group = this.socialLinksControls.at(index);
    return group.hasError('urlRequired')
      ? 'Ingresa la dirección del enlace.'
      : 'Usa una dirección completa que comience con http:// o https://.';
  }

  private validateSocialLink(control: AbstractControl): ValidationErrors | null {
    const name = String(control.get('name')?.value ?? '').trim();
    const url = String(control.get('url')?.value ?? '').trim();
    if (!name && !url) return null;

    const errors: ValidationErrors = {};
    if (!name) errors['nameRequired'] = true;
    if (!url) {
      errors['urlRequired'] = true;
    } else if (!/^https?:\/\/.+/i.test(url)) {
      errors['urlPattern'] = true;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }
}
