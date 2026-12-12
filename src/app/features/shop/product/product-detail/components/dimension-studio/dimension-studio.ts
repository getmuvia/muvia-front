import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@core/auth/services/auth';
import type { Product } from '@core/models/product/product';
import { DIMENSION_STEP_CM, hasMillimeterPrecision } from '@core/models/product/product-dimensions';
import { resolveProductPrice } from '@core/models/product/product-price';
import { QUOTATION_AXES, QUOTATION_LIMITS } from '@core/models/quotation/quotation';
import {
  quotationDimensions,
  validQuotationMeasurement,
} from '@core/models/quotation/quotation-dimensions';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { QuotationSubmissionService } from '@core/services/quotation/quotation-submission';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { DimensionComparison } from '@shared/components/dimension-comparison/dimension-comparison';

interface DimensionDraft {
  width: number;
  depth: number;
  height: number;
  notes: string;
}

@Component({
  selector: 'app-dimension-studio',
  imports: [FormField, TranslatePipe, ProductPrice, DimensionComparison],
  providers: [QuotationSubmissionService],
  templateUrl: './dimension-studio.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block scroll-mt-6', id: 'dimension-studio' },
})
export class DimensionStudio {
  private readonly submission = inject(QuotationSubmissionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly market = inject(MarketService);
  readonly product = input.required<Product>();
  readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  readonly user = this.auth.currentUser;
  readonly axes = QUOTATION_AXES;
  readonly limits = QUOTATION_LIMITS;
  readonly base = computed(() => quotationDimensions(this.product().specifications?.dimensions)!);
  readonly measurementStep = DIMENSION_STEP_CM;
  readonly referencePrice = computed(() =>
    resolveProductPrice(this.product(), this.market.selectedMarket().code),
  );
  readonly ownProduct = computed(() => this.user()?.id === this.product().sellerId);
  readonly notesPlaceholder = computed<TranslationKey>(() =>
    this.product().category?.code === 'DESK'
      ? 'quotations.deskNotesPlaceholder'
      : 'quotations.notesPlaceholder',
  );
  readonly draft = linkedSignal(() => this.initialDraft());
  readonly canContinue = computed(
    () =>
      !this.ownProduct() &&
      (!this.user() || this.axes.some(({ key }) => this.draft()[key] !== this.base()[key])),
  );
  readonly reviewOpen = signal(false);
  readonly sending = signal(false);
  readonly error = signal<TranslationKey | null>(null);

  readonly fields = form(this.draft, (path) => {
    for (const { key } of QUOTATION_AXES) {
      validate(path[key], ({ value }) => {
        const measurement = value();
        if (!validQuotationMeasurement(measurement)) {
          return { kind: 'dimension', message: this.i18n.t('quotations.invalidDimension') };
        }
        return hasMillimeterPrecision(measurement)
          ? null
          : { kind: 'precision', message: this.i18n.t('quotations.singleDecimal') };
      });
    }
    maxLength(path.notes, QUOTATION_LIMITS.notesLength, {
      message: this.i18n.t('quotations.notesTooLong'),
    });
  });
  readonly requested = computed(() => ({
    width: this.draft().width,
    depth: this.draft().depth,
    height: this.draft().height,
    unit: this.base().unit,
  }));
  readonly comparisonDimensions = computed(() =>
    this.axes.some(({ key }) => this.fields[key]().invalid()) ? this.base() : this.requested(),
  );

  constructor() {
    this.focusHeading();
    effect(() => {
      if (!this.user()) {
        untracked(() => {
          this.draft.update((draft) => ({ ...draft, notes: '' }));
          this.reviewOpen.set(false);
          this.submission.clearRequest();
        });
      }
    });
  }

  reset(): void {
    const { width, depth, height } = this.base();
    this.fields().reset({ width, depth, height, notes: this.draft().notes });
    this.error.set(null);
  }
  edit(): void {
    this.reviewOpen.set(false);
    this.error.set(null);
    this.focusHeading();
  }

  async review(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.canContinue()) return;
    const valid = await submit(this.fields, {
      action: async () => {
        if (!this.user()) {
          const returnUrl = this.router.serializeUrl(
            this.router.createUrlTree(['/products', this.product().id], {
              queryParams: { quote: '1', ...this.requested() },
            }),
          );
          await this.router.navigate(['/auth/login'], { queryParams: { returnUrl } });
          return;
        }
        this.reviewOpen.set(true);
        this.error.set(null);
        this.focusHeading();
      },
    });
    if (!valid) {
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        { injector: this.injector },
      );
    }
  }

  async send(): Promise<void> {
    const customerId = this.user()?.id;
    if (
      this.sending() ||
      !this.reviewOpen() ||
      !customerId ||
      this.fields().invalid() ||
      !this.canContinue()
    )
      return;
    this.sending.set(true);
    this.error.set(null);
    try {
      const result = await this.submission.create(customerId, {
        productId: this.product().id,
        marketCode: this.market.selectedMarket().code,
        dimensions: this.requested(),
        notes: this.draft().notes,
      });
      if (this.user()?.id !== customerId) return;
      if (result.status === 'saved') {
        await this.router.navigate(['/quotations', result.quotation.id], { queryParams: { created: '1' } });
      } else if (result.status === 'failed') {
        this.error.set(result.message);
      }
    } catch {
      this.error.set('quotations.sendFailed');
    } finally {
      this.sending.set(false);
    }
  }

  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  private initialDraft(): DimensionDraft {
    const base = this.base();
    const params = this.route.snapshot.queryParamMap;
    const restored = params.get('quote') === '1'
      ? quotationDimensions({
          width: Number(params.get('width')),
          depth: Number(params.get('depth')),
          height: Number(params.get('height')),
          unit: params.get('unit') ?? base.unit,
        })
      : null;
    const initial = restored ?? base;
    return { width: initial.width, depth: initial.depth, height: initial.height, notes: '' };
  }
}
