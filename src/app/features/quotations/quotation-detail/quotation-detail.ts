import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  inject,
  input,
  signal,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/services/auth';
import {
  Quotation,
  QUOTATION_STATUS_LABELS,
  isUnreadQuotation,
} from '@core/models/quotation/quotation';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import { QuotationService } from '@core/services/quotation/quotation.service';
import { QuotationStore } from '@core/services/quotation/quotation.store';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { DimensionComparison } from '@shared/components/dimension-comparison/dimension-comparison';
import { QuotationDatePipe } from '../quotation-date.pipe';
import { QuotationResponse } from '../components/quotation-response/quotation-response';

@Component({
  selector: 'app-quotation-detail',
  imports: [RouterLink, TranslatePipe, QuotationDatePipe, ProductPrice, DimensionComparison, QuotationResponse],
  providers: [QuotationStore],
  templateUrl: './quotation-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuotationDetail {
  private readonly auth = inject(AuthService);
  private readonly api = inject(QuotationService);
  private readonly market = inject(MarketService);
  readonly dateFormatter = computed(() =>
    new Intl.DateTimeFormat(this.market.locale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  );
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly answerHeading = viewChild<ElementRef<HTMLElement>>('answerHeading');
  private readonly reads = new Set<string>();
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  readonly store = inject(QuotationStore);
  readonly id = input.required<string>();
  readonly confirmed = computed(() => this.query().get('created') === '1');
  readonly responseSaved = signal(false);
  readonly statuses = QUOTATION_STATUS_LABELS;
  private readonly sessionUserId = computed(() => this.auth.currentUser()?.id ?? null);
  readonly referencePrice = computed(() => Number(this.store.selected()?.publishedPrice ?? 0));
  readonly quotedPrice = computed(() => Number(this.store.selected()?.quotedPrice ?? 0));
  readonly isSeller = computed(() => {
    const quotation = this.store.selected();
    return !!quotation && quotation.sellerId === this.sessionUserId();
  });
  readonly backRoute = computed(() =>
    this.route.snapshot.data['view'] === 'received' || this.isSeller()
      ? '/seller/quotations'
      : '/quotations',
  );

  constructor() {
    effect(() => {
      this.responseSaved.set(false);
      if (this.sessionUserId()) {
        this.store.loadOne(this.id());
      } else {
        this.store.clear();
        void this.router.navigate(['/auth/login'], {
          queryParams: { returnUrl: this.router.url },
          replaceUrl: true,
        });
      }
    });
    effect(() => {
      const quotation = this.store.selected();
      const userId = this.sessionUserId();
      if (userId && quotation?.id === this.id()) this.markUnreadQuotation(quotation, userId);
    });
  }
  private markUnreadQuotation(quotation: Quotation, userId: string): void {
    const asSeller = quotation.sellerId === userId;
    if (!asSeller && quotation.customerId !== userId) return;
    if (!isUnreadQuotation(quotation, asSeller ? 'received' : 'sent')) return;

    const version = asSeller ? null : quotation.respondedAt;
    const key = JSON.stringify([userId, quotation.id, version]);
    if (this.reads.has(key)) return;

    this.reads.add(key);
    this.api
      .markRead(quotation.id, version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => this.reads.delete(key) });
  }
  @HostListener('window:focus') onWindowFocus(): void {
    if (!this.isSeller() || this.store.selected()?.status !== 'PENDING') this.refresh();
  }
  refresh(): void {
    this.store.retry();
  }
  responded(quotation: Quotation): void {
    if (quotation.id !== this.id() || quotation.sellerId !== this.sessionUserId()) return;
    this.store.updateSelected(quotation);
    this.responseSaved.set(true);
    afterNextRender(() => this.answerHeading()?.nativeElement.focus(), { injector: this.injector });
  }
}
