import { TranslatePipe, CategoryNamePipe } from '@core/services/i18n/translation-pipes';
import { Component, input } from '@angular/core';
import { FormField, FieldTree } from '@angular/forms/signals';
import { Category } from '@core/models/category/category';
import { ProductCondition } from '@core/models/product/product-condition';
import { injectFieldErrorMessages, isFieldInvalid } from '../../product-field-errors';

@Component({
  selector: 'app-basic-info-section',
  imports: [CategoryNamePipe, TranslatePipe, FormField],
  templateUrl: './basic-info-section.html',
  styleUrl: './basic-info-section.css',
})
export class BasicInfoSection {
  readonly titleField = input.required<FieldTree<string>>();
  readonly conditionField = input.required<FieldTree<ProductCondition>>();
  readonly productCondition = ProductCondition;
  readonly descriptionField = input.required<FieldTree<string>>();
  readonly priceField = input.required<FieldTree<number>>();
  readonly categoryIdField = input.required<FieldTree<string>>();

  readonly categories = input<Category[]>([]);
  readonly isLoadingCategories = input(false);
  readonly hasCategoryLoadError = input(false);

  readonly isFieldInvalid = isFieldInvalid;
  readonly getFieldErrors = injectFieldErrorMessages();
}
