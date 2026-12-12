import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import {
  ChangeDetectionStrategy,
  afterNextRender,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  FieldTree,
  disabled,
  form,
  min,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { Category } from '@core/models/category/category';
import { ProductFormData, INITIAL_PRODUCT_FORM } from '@core/models/product/product-form.model';
import { isProductCondition } from '@core/models/product/product-condition';
import { DIMENSION_STEP_CM, hasMillimeterPrecision } from '@core/models/product/product-dimensions';
import { CreateProductAsset } from '@core/models/product/create-product.dto';
import {
  MAX_PRODUCT_LEAD_TIME_DAYS,
  ProductAvailabilityMode,
} from '@core/models/product/product-availability';
import { I18nService, type TranslationKey, type TranslationMessage } from '@core/services/i18n/i18n';
import { BasicInfoSection } from '../basic-info-section/basic-info-section';
import { SpecificationsSection } from '../specifications-section/specifications-section';
import { KeywordsSection } from '../keywords-section/keywords-section';
import { ImageGalleryUpload } from '../image-gallery-upload/image-gallery-upload';
import {
  Model3dUpload,
  type Model3dFileSelection,
  type Model3dSlot,
} from '../model-3d-upload/model-3d-upload';
import { AvailabilitySection } from '../availability-section/availability-section';
import {
  configureAvailability,
  isAvailabilityComplete,
} from '../availability-section/availability-schema';

type ProductFormSection = 'basic' | 'specifications' | 'keywords' | 'media';

const MIN_TITLE_LENGTH = 3;
const MIN_DESCRIPTION_LENGTH = 10;

interface ProductValidationSummaryItem {
  section: ProductFormSection;
  label: TranslationKey;
  message: string;
}

/**
 * Standalone form component for product creation/editing.
 * Uses signal-based inputs and outputs for modern Angular patterns.
 */
@Component({
  selector: 'app-product-form',
  imports: [
    TranslatePipe,
    BasicInfoSection,
    AvailabilitySection,
    SpecificationsSection,
    KeywordsSection,
    ImageGalleryUpload,
    Model3dUpload,
  ],
  templateUrl: './product-form.html',
  styleUrl: './product-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductForm {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly i18n = inject(I18nService);

  // Signal Inputs
  readonly initialData = input<ProductFormData | null>(null);
  readonly currencyCode = input.required<string>();
  readonly categories = input<Category[]>([]);
  readonly isLoadingCategories = input(true);
  readonly hasCategoryLoadError = input(false);
  readonly imageAssets = input<CreateProductAsset[]>([]);
  readonly model3dGlbAsset = input<CreateProductAsset | null>(null);
  readonly model3dUsdzAsset = input<CreateProductAsset | null>(null);
  readonly keywords = input<string[]>([]);
  readonly isSubmitting = input(false);
  readonly isEditMode = input(false);
  readonly submissionError = input<TranslationMessage | null>(null);

  // Signal Outputs
  readonly formSubmit = output<ProductFormData>();
  readonly formCancel = output<void>();
  readonly keywordsChange = output<string[]>();
  readonly imagesChange = output<CreateProductAsset[]>();
  readonly imageFilesSelected = output<readonly File[]>();
  readonly modelFileSelected = output<Model3dFileSelection>();
  readonly modelRemoved = output<Model3dSlot>();
  readonly formChange = output<void>();
  readonly retryCategories = output<void>();

  readonly openSection = signal<ProductFormSection | null>('basic');

  // Local form state
  readonly productModel = linkedSignal<ProductFormData>(
    () => this.initialData() ?? { ...INITIAL_PRODUCT_FORM },
  );
  readonly pendingKeyword = linkedSignal({ source: this.initialData, computation: () => '' });
  readonly categoriesReady = computed(
    () => !this.isLoadingCategories() && !this.hasCategoryLoadError() && this.categories().length > 0,
  );

  private readonly leadTimeLimit = computed(() => {
    const saved = this.isEditMode() ? this.initialData() : null;
    const draft = this.productModel();
    const keepsSavedRange =
      draft.availabilityMode === ProductAvailabilityMode.MADE_TO_ORDER &&
      saved?.availabilityMode === draft.availabilityMode &&
      saved.leadTimeMinDays === draft.leadTimeMinDays &&
      saved.leadTimeMaxDays === draft.leadTimeMaxDays;

    return keepsSavedRange
      ? Math.max(MAX_PRODUCT_LEAD_TIME_DAYS, saved.leadTimeMaxDays)
      : MAX_PRODUCT_LEAD_TIME_DAYS;
  });

  readonly basicInfoComplete = computed(() => {
    const product = this.productModel();
    return (
      product.title.trim().length >= MIN_TITLE_LENGTH &&
      product.description.trim().length >= MIN_DESCRIPTION_LENGTH &&
      product.price > 0 &&
      isAvailabilityComplete(product, this.leadTimeLimit()) &&
      product.categoryId.length > 0 &&
      isProductCondition(product.condition)
    );
  });

  readonly specificationsComplete = computed(() => {
    const product = this.productModel();
    return (
      product.weight.trim().length > 0 &&
      product.material.trim().length > 0 &&
      product.color.trim().length > 0 &&
      [product.dimensionWidth, product.dimensionHeight, product.dimensionDepth].every(
        (value) => value >= DIMENSION_STEP_CM && hasMillimeterPrecision(value),
      )
    );
  });

  readonly keywordsComplete = computed(() => this.keywords().length > 0);
  readonly mediaComplete = computed(() => this.imageAssets().length > 0);
  readonly completedSectionCount = computed(
    () =>
      [
        this.basicInfoComplete(),
        this.specificationsComplete(),
        this.keywordsComplete(),
        this.mediaComplete(),
      ].filter(Boolean).length,
  );
  readonly completionPercentage = computed(() => this.completedSectionCount() * 25);

  productForm = form(this.productModel, (path) => {
    required(path.condition, { message: () => this.i18n.t('seller.conditionRequired') });
    validate(path.condition, ({ value }) =>
      isProductCondition(value())
        ? null
        : { message: this.i18n.t('seller.conditionInvalid'), kind: 'error' },
    );

    required(path.title, { message: () => this.i18n.t('common.titleIsRequired') });
    validate(path.title, ({ value }) =>
      trimmedTextLengthError(value(), MIN_TITLE_LENGTH, {
        blank: this.i18n.t('common.titleCannotContainOnlySpaces'),
        short: this.i18n.t('common.titleMustHaveAtLeast3Characters'),
      }),
    );

    required(path.description, { message: () => this.i18n.t('common.descriptionIsRequired') });
    validate(path.description, ({ value }) =>
      trimmedTextLengthError(value(), MIN_DESCRIPTION_LENGTH, {
        blank: this.i18n.t('common.descriptionCannotContainOnlySpaces'),
        short: this.i18n.t('common.descriptionMustHaveAtLeast10Characters'),
      }),
    );

    required(path.price, { message: () => this.i18n.t('common.priceIsRequired') });
    min(path.price, 0.01, { message: () => this.i18n.t('common.priceMustBeGreaterThan0') });

    configureAvailability(path, this.i18n, this.leadTimeLimit, () =>
      this.i18n.t('seller.productionRangeLimit', { max: MAX_PRODUCT_LEAD_TIME_DAYS }),
    );
    required(path.categoryId, { message: () => this.i18n.t('catalog.selectCategory') });
    disabled(path.categoryId, { when: () => !this.categoriesReady() });

    required(path.weight, { message: () => this.i18n.t('common.weightIsRequired') });
    required(path.material, { message: () => this.i18n.t('common.materialIsRequired') });
    required(path.color, { message: () => this.i18n.t('common.colorIsRequired') });
    validate(path.weight, ({ value }) =>
      value().trim().length > 0
        ? null
        : { message: this.i18n.t('common.weightCannotContainOnlySpaces'), kind: 'error' },
    );
    validate(path.material, ({ value }) =>
      value().trim().length > 0
        ? null
        : { message: this.i18n.t('common.materialCannotContainOnlySpaces'), kind: 'error' },
    );
    validate(path.color, ({ value }) =>
      value().trim().length > 0
        ? null
        : { message: this.i18n.t('common.colorCannotContainOnlySpaces'), kind: 'error' },
    );

    required(path.dimensionWidth, { message: () => this.i18n.t('common.widthIsRequired') });
    required(path.dimensionHeight, { message: () => this.i18n.t('common.heightIsRequired') });
    required(path.dimensionDepth, { message: () => this.i18n.t('common.depthIsRequired') });
    min(path.dimensionWidth, DIMENSION_STEP_CM, {
      message: () => this.i18n.t('common.widthMustBeGreaterThan0'),
    });
    min(path.dimensionHeight, DIMENSION_STEP_CM, {
      message: () => this.i18n.t('common.heightMustBeGreaterThan0'),
    });
    min(path.dimensionDepth, DIMENSION_STEP_CM, {
      message: () => this.i18n.t('common.depthMustBeGreaterThan0'),
    });
    for (const axis of [path.dimensionWidth, path.dimensionHeight, path.dimensionDepth]) {
      validate(axis, ({ value }) =>
        hasMillimeterPrecision(value())
          ? null
          : {
              kind: 'precision',
              message: this.i18n.t('seller.enterDimensionsGreaterThan0ForWidthDepthAnd'),
            },
      );
    }
  });

  // Validation error signals
  keywordsError = signal<TranslationKey | null>(null);
  imagesError = signal<TranslationKey | null>(null);
  readonly showValidationSummary = signal(false);
  readonly validationSummary = computed<ProductValidationSummaryItem[]>(() => {
    if (!this.showValidationSummary()) return [];

    const items: ProductValidationSummaryItem[] = [];
    this.addFieldError(items, 'basic', 'seller.basicInformation', [
      this.productForm.title,
      this.productForm.condition,
      this.productForm.description,
      this.productForm.price,
      this.productForm.stock,
      this.productForm.availabilityMode,
      this.productForm.leadTimeMinDays,
      this.productForm.leadTimeMaxDays,
      this.productForm.categoryId,
    ]);
    this.addFieldError(items, 'specifications', 'seller.specifications', [
      this.productForm.dimensionWidth,
      this.productForm.dimensionDepth,
      this.productForm.dimensionHeight,
      this.productForm.weight,
      this.productForm.material,
      this.productForm.color,
    ]);

    const keywordsError = this.keywordsError();
    if (keywordsError) {
      items.push({
        section: 'keywords',
        label: 'seller.keywords',
        message: this.i18n.t(keywordsError),
      });
    }
    const imagesError = this.imagesError();
    if (imagesError) {
      items.push({
        section: 'media',
        label: 'seller.imagesAnd3dModels',
        message: this.i18n.t(imagesError),
      });
    }

    return items;
  });

  isSectionOpen(section: ProductFormSection): boolean {
    return this.openSection() === section;
  }

  toggleSection(section: ProductFormSection): void {
    this.openSection.update((current) => (current === section ? null : section));
  }

  onKeywordsChange(keywords: string[]): void {
    this.keywordsChange.emit(keywords);
    this.keywordsError.set(null);
  }

  confirmKeyword(): string[] {
    const draft = this.pendingKeyword().trim().toLowerCase();
    const keywords = this.keywords();
    this.pendingKeyword.set('');
    if (!draft || keywords.some((keyword) => keyword.trim().toLowerCase() === draft)) {
      return keywords;
    }

    const confirmed = [...keywords, draft];
    this.onKeywordsChange(confirmed);
    return confirmed;
  }

  onImagesChange(assets: CreateProductAsset[]): void {
    this.imagesChange.emit(assets);
    this.imagesError.set(null);
  }

  onImageFilesSelected(files: readonly File[]): void {
    this.imageFilesSelected.emit(files);
    this.imagesError.set(null);
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.isSubmitting() || !this.categoriesReady()) return;

    const keywords = this.confirmKeyword();
    this.keywordsError.set(
      keywords.length === 0 ? 'common.addAtLeastOneKeyword' : null,
    );
    this.imagesError.set(this.imageAssets().length === 0 ? 'common.addAtLeastOneImage' : null);
    const hasManualErrors = !!this.keywordsError() || !!this.imagesError();

    const formIsValid = await submit(this.productForm, {
      action: async () => {
        if (!hasManualErrors) {
          this.formSubmit.emit(this.productForm().value());
        }
      },
    });

    if (!formIsValid || hasManualErrors) {
      this.showValidationSummary.set(true);
      const firstError = this.validationSummary()[0];
      if (firstError) this.navigateToSection(firstError.section);
      return;
    }

    this.showValidationSummary.set(false);
  }

  onCancel(): void {
    this.formCancel.emit();
  }

  navigateToSection(section: ProductFormSection): void {
    this.openSection.set(section);
    afterNextRender(
      () => {
        const sectionElement = this.host.nativeElement.querySelector<HTMLElement>(
          `[data-form-section="${section}"]`,
        );
        const focusTarget =
          sectionElement?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
          sectionElement?.querySelector<HTMLElement>(
            '[data-error-focus], input:not([type="hidden"]), textarea, select',
          );

        sectionElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        focusTarget?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  hasSectionError(section: ProductFormSection): boolean {
    return this.validationSummary().some((item) => item.section === section);
  }

  private addFieldError(
    items: ProductValidationSummaryItem[],
    section: ProductFormSection,
    label: TranslationKey,
    fields: FieldTree<unknown>[],
  ): void {
    const error = fields
      .flatMap((field) => field().errors())
      .find((fieldError) => !!fieldError.message);
    if (error) {
      items.push({
        section,
        label,
        message: error.message ?? this.i18n.t('common.reviewTheFieldsInThisSection'),
      });
    }
  }
}

function trimmedTextLengthError(
  value: string,
  minimum: number,
  messages: { blank: string; short: string },
) {
  if (!value) return null;

  const length = value.trim().length;
  if (!length) return { kind: 'blank', message: messages.blank };
  return length < minimum ? { kind: 'minLength', message: messages.short } : null;
}
