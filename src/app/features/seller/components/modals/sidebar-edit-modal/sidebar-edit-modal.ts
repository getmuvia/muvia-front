import { Component, effect, inject, input, output } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  type FormControl,
  type FormGroup,
  type ValidationErrors,
} from '@angular/forms';
import type { BusinessHours, BusinessHoursItem, SocialLink } from '@core/models/user/vendor-profile';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { SellerEditDialog } from '../seller-edit-dialog/seller-edit-dialog';

const DEFAULT_BUSINESS_HOURS: Required<BusinessHoursItem> = {
  open: '09:00',
  close: '18:00',
  isClosed: false,
};

const WEEK_DAYS = [
  { key: 'monday', label: 'common.monday' },
  { key: 'tuesday', label: 'common.tuesday' },
  { key: 'wednesday', label: 'common.wednesday' },
  { key: 'thursday', label: 'common.thursday' },
  { key: 'friday', label: 'common.friday' },
  { key: 'saturday', label: 'common.saturday' },
  { key: 'sunday', label: 'common.sunday' },
] as const;

type WeekDay = (typeof WEEK_DAYS)[number]['key'];
type DayControls = {
  [Field in keyof Required<BusinessHoursItem>]: FormControl<Required<BusinessHoursItem>[Field]>;
};
type SocialLinkControls = {
  [Field in keyof Required<SocialLink>]: FormControl<Required<SocialLink>[Field]>;
};

export interface SidebarFormData {
  aboutMe: string;
  businessHours: BusinessHours;
  socialLinks: SocialLink[];
}

@Component({
  selector: 'app-sidebar-edit-modal',
  imports: [TranslatePipe, ReactiveFormsModule, SellerEditDialog],
  templateUrl: './sidebar-edit-modal.html',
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
  readonly weekDays = WEEK_DAYS;
  readonly form = this.fb.group({
    aboutMe: '',
    businessHours: this.fb.group({
      monday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      tuesday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      wednesday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      thursday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      friday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      saturday: this.fb.group(DEFAULT_BUSINESS_HOURS),
      sunday: this.fb.group(DEFAULT_BUSINESS_HOURS),
    } satisfies Record<WeekDay, FormGroup<DayControls>>),
    socialLinks: this.fb.array<FormGroup<SocialLinkControls>>([]),
  });
  readonly socialLinks = this.form.controls.socialLinks;

  constructor() {
    effect(() => {
      const data = this.initialData();
      if (this.isOpen() && data) this.patchForm(data);
    });
  }

  addSocialLink(data: SocialLink = { name: '', url: '', icon: 'language' }): void {
    const controls: SocialLinkControls = {
      id: this.fb.control(data.id ?? crypto.randomUUID()),
      name: this.fb.control(data.name),
      url: this.fb.control(data.url),
      icon: this.fb.control(data.icon),
    };
    this.socialLinks.push(this.fb.group(controls, {
      validators: () => validateSocialLink(controls.name.value, controls.url.value),
    }));
  }

  removeSocialLink(index: number): void {
    this.socialLinks.removeAt(index);
    this.form.markAsDirty();
    this.formChange.emit();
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

    this.socialLinks.clear();
    if (Array.isArray(data.socialLinks)) {
      data.socialLinks.forEach((link) => this.addSocialLink(link));
    } else {
      this.addSocialLink();
    }
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (!this.form.valid || this.isLoading()) return;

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
}

function validateSocialLink(name: string, url: string): ValidationErrors | null {
  const trimmedName = name.trim();
  const trimmedUrl = url.trim();
  if (!trimmedName && !trimmedUrl) return null;

  const errors: ValidationErrors = {};
  if (!trimmedName) errors['nameRequired'] = true;
  if (!trimmedUrl) {
    errors['urlRequired'] = true;
  } else if (!/^https?:\/\/.+/i.test(trimmedUrl)) {
    errors['urlPattern'] = true;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
