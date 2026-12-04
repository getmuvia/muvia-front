import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div
      class="flex flex-col items-center justify-center rounded-panel border border-line bg-canvas px-6 py-20 text-center"
    >
      <span
        class="material-symbols-outlined mb-5 flex size-16 items-center justify-center rounded-full bg-canvas icon-lg text-ink"
        >{{ icon() }}</span
      >
      <h3 class="text-ink mb-2 type-card-title">{{ title() | translate }}</h3>
      <p class="text-ink font-body text-center max-w-md type-body">
        {{ description() | translate }}
      </p>
      <ng-content select="button"></ng-content>
    </div>
  `,
})
export class EmptyState {
  readonly icon = input<string>('inventory_2');
  readonly title = input<TranslationKey>('common.noData');
  readonly description = input<TranslationKey>('common.noResultsToDisplay');
}
