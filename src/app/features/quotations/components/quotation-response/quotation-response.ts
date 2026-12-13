import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { disabled, form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { QUOTATION_LIMITS, type Quotation } from '@core/models/quotation/quotation';
import {
  QuotationSubmissionService,
  type QuotationResponseDraft,
} from '@core/services/quotation/quotation-submission';
import { I18nService, TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';

@Component({
  selector: 'app-quotation-response',
  imports: [FormField, TranslatePipe],
  providers: [QuotationSubmissionService],
  templateUrl: './quotation-response.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuotationResponse {
  private readonly submission = inject(QuotationSubmissionService);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly quotation = input.required<Quotation>();
  readonly responded = output<Quotation>();
  readonly refresh = output<void>();
  readonly saving = signal(false);
  readonly error = signal<TranslationKey | null>(null);
  readonly draft = signal<QuotationResponseDraft>({
    status: 'QUOTED',
    price: 0,
    minDays: 0,
    maxDays: 0,
    message: '',
  });
  readonly fields = form(this.draft, (path) => {
    for (const field of [path.price, path.minDays, path.maxDays])
      disabled(field, { when: ({ valueOf }) => valueOf(path.status) !== 'QUOTED' });
    validate(path.price, ({ value }) =>
      value() > 0 &&
      value() <= QUOTATION_LIMITS.maximumPrice &&
      Math.abs(value() * 100 - Math.round(value() * 100)) < 0.000001
        ? null
        : { kind: 'price', message: this.i18n.t('quotations.invalidPrice') },
    );
    for (const field of [path.minDays, path.maxDays])
      validate(field, ({ value }) =>
        Number.isInteger(value()) &&
        value() > 0 &&
        value() <= QUOTATION_LIMITS.maximumProductionDays
          ? null
          : { kind: 'days', message: this.i18n.t('quotations.invalidDays') },
      );
    validate(path.maxDays, ({ value, valueOf }) =>
      value() >= valueOf(path.minDays)
        ? null
        : { kind: 'range', message: this.i18n.t('quotations.invalidDays') },
    );
    validate(path.message, ({ value }) =>
      value().trim()
        ? null
        : { kind: 'required', message: this.i18n.t('quotations.messageRequired') },
    );
    maxLength(path.message, QUOTATION_LIMITS.notesLength, {
      message: this.i18n.t('quotations.notesTooLong'),
    });
  });

  async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    const valid = await submit(this.fields, {
      action: async () => {
        this.saving.set(true);
        this.error.set(null);
        try {
          const result = await this.submission.respond(this.quotation().id, this.draft());
          if (result.status === 'saved') {
            this.responded.emit(result.quotation);
          } else if (result.status === 'failed') {
            this.error.set(result.message);
          }
        } finally {
          this.saving.set(false);
        }
      },
    });
    if (!valid) {
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        { injector: this.injector },
      );
    }
  }
}
