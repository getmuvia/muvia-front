import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import type { Product } from '@core/models/product/product';
import { I18nService } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { UserService } from '@core/services/user/user';

@Component({
  selector: 'app-product-contact',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './product-contact.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents min-w-0 flex-1 flex-col gap-4 lg:flex' },
})
export class ProductContact {
  private readonly users = inject(UserService);
  private readonly i18n = inject(I18nService);
  readonly product = input.required<Product>();
  readonly canCustomize = input.required<boolean>();
  readonly customize = output<void>();
  private readonly sellerId = computed(() => this.product().sellerId);
  readonly profile = toSignal(
    toObservable(this.sellerId).pipe(
      switchMap(id =>
        this.users.getPublicVendorProfile(id).pipe(
          map(({ vendorProfile }) => vendorProfile),
          startWith(null),
          catchError(() => of(null)),
        ),
      ),
    ),
  );
  readonly inquiryHref = computed(() => {
    const { id, title } = this.product();
    const subject = encodeURIComponent(this.i18n.t('catalog.contactSubject', { title }));
    const body = encodeURIComponent(this.i18n.t('catalog.contactBody', { title, id }));
    return `mailto:paul@getmuvia.com?subject=${subject}&body=${body}`;
  });
}
