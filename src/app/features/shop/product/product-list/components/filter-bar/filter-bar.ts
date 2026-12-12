import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SEARCH_INPUT_CONFIG } from '@core/constants/search-input';
import { ProductCondition, isProductCondition } from '@core/models/product/product-condition';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';

@Component({
  selector: 'app-filter-bar',
  imports: [TranslatePipe],
  templateUrl: './filter-bar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterBar {
  readonly activeSearch = input('');
  readonly activeCategory = input('');
  readonly activeMeasurement = input('');
  readonly selectedCondition = input<ProductCondition | ''>('');

  readonly searchSubmit = output<string>();
  readonly clearSearch = output<void>();
  readonly clearCategory = output<void>();
  readonly clearMeasurement = output<void>();
  readonly measureRequested = output<void>();
  readonly conditionChange = output<ProductCondition | ''>();

  readonly productCondition = ProductCondition;
  readonly maxQueryLength = SEARCH_INPUT_CONFIG.MAX_QUERY_LENGTH;
  readonly searchPlaceholder = computed(() =>
    this.activeSearch() ? 'common.addAnotherDetail' : 'common.eGAWoodenDesk',
  );

  onConditionChange(value: string): void {
    this.conditionChange.emit(isProductCondition(value) ? value : '');
  }

  onSearchSubmit(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    const query = input.value.trim().replace(/\s+/g, ' ');
    if (query.length < SEARCH_INPUT_CONFIG.MIN_QUERY_LENGTH) return;

    input.value = '';
    this.searchSubmit.emit(query);
  }
}
