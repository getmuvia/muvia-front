import { TranslatePipe, CategoryNamePipe } from '@core/services/i18n/translation-pipes';
import { Component, computed, inject, input } from '@angular/core';
import { FormField, FieldTree } from '@angular/forms/signals';
import { Category } from '@core/models/category/category';
import { ProductCondition } from '@core/models/product/product-condition';
import { MarketService } from '@core/services/market/market';
import { injectFieldErrorMessages, isFieldInvalid } from '../../product-field-errors';

@Component({
  selector: 'app-basic-info-section',
  imports: [CategoryNamePipe, TranslatePipe, FormField],
  templateUrl: './basic-info-section.html',
  styleUrl: './basic-info-section.css',
})
export class BasicInfoSection {
  private readonly market = inject(MarketService);
  readonly titleField = input.required<FieldTree<string>>();
  readonly conditionField = input.required<FieldTree<ProductCondition>>();
  readonly productCondition = ProductCondition;
  readonly descriptionField = input.required<FieldTree<string>>();
  readonly priceField = input.required<FieldTree<number>>();
  readonly currencyCode = input.required<string>();
  readonly currencySymbol = computed(() => new Intl.NumberFormat(this.market.locale(), {
    style: 'currency',
    currency: this.currencyCode(),
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(0).find(({ type }) => type === 'currency')?.value ?? this.currencyCode());
  readonly categoryIdField = input.required<FieldTree<string>>();

  readonly categories = input<Category[]>([]);
  readonly isLoadingCategories = input(false);
  readonly hasCategoryLoadError = input(false);

  readonly isFieldInvalid = isFieldInvalid;
  readonly getFieldErrors = injectFieldErrorMessages();
}
