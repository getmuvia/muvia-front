import {
  ChangeDetectionStrategy, Component, computed, inject, input, output,
} from '@angular/core';
import { I18nService } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { ArItem } from '../ar-item';

@Component({
  selector: 'app-quick-look',
  imports: [TranslatePipe],
  templateUrl: './quick-look.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickLook {
  private readonly i18n = inject(I18nService);
  readonly item = input.required<ArItem>();
  readonly addProduct = output<void>();

  readonly href = computed(() => {
    const url = this.item().quickLookUrl;
    if (!url) return null;
    const title = encodeURIComponent(this.i18n.t('arSpace.title'));
    const action = encodeURIComponent(this.i18n.t('arSpace.add'));
    const subtitle = encodeURIComponent(this.i18n.t('arSpace.returnToCatalog'));
    return `${url.split('#')[0]}#callToAction=${action}`
      + `&checkoutTitle=${title}&checkoutSubtitle=${subtitle}`;
  });

  handleAction(event: Event): void {
    if (event instanceof MessageEvent && event.data === '_apple_ar_quicklook_button_tapped') {
      this.addProduct.emit();
    }
  }
}
