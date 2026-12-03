import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Category } from '@core/models/category/category';
import { ProductForm } from './product-form';
import { I18nService } from '@core/services/i18n/i18n';
import { ProductCondition } from '@core/models/product/product-condition';
import { INITIAL_PRODUCT_FORM } from '@core/models/product/product-form.model';
import { ProductAvailabilityMode as Mode } from '@core/models/product/product-availability';
import { buildCreateDto, buildUpdateDto, mapProductToFormData } from '../../utils/product-mapper';
import { productFixture } from '@features/shop/product/product-detail/testing/product-fixture';

describe('ProductForm validation recovery', () => {
  afterEach(() => localStorage.removeItem('muvia.language'));
  let component: ProductForm;
  let fixture: ComponentFixture<ProductForm>;

  const category: Category = {
    id: 'category-id',
    code: 'chairs',
    parentId: null,
    name: 'Sillas',
    description: '',
    imageUrl: '',
    level: 0,
    isSelectable: true,
  };
  const madeToOrderForm = {
    ...INITIAL_PRODUCT_FORM,
    title: 'Mi escritorio',
    description: 'Descripción completa del escritorio',
    price: 900,
    stock: 0,
    categoryId: category.id,
    weight: '40',
    material: 'Madera',
    color: 'Natural',
    dimensionWidth: 140,
    dimensionDepth: 60,
    dimensionHeight: 75,
    availabilityMode: Mode.MADE_TO_ORDER,
    leadTimeMinDays: 10,
    leadTimeMaxDays: 180,
    acceptsCustomDimensions: true,
  };
  const coverImage = {
    url: 'https://example.com/desk.webp',
    type: 'image' as const,
    isPrimary: true,
    metadata: {},
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductForm],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductForm);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('categories', [category]);
    fixture.componentRef.setInput('currencyCode', 'BOB');
    fixture.componentRef.setInput('isLoadingCategories', false);
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    fixture.detectChanges();
  });

  it('summarizes invalid sections and navigates to the first one', async () => {
    const submitSpy = vi.spyOn(component.formSubmit, 'emit');

    await component.onSubmit(new Event('submit'));
    await Promise.resolve();
    fixture.detectChanges();

    expect(submitSpy).not.toHaveBeenCalled();
    expect(component.productForm.title().touched()).toBe(true);
    expect(component.validationSummary().map((item) => item.section)).toEqual([
      'basic',
      'specifications',
      'keywords',
      'media',
    ]);
    expect(component.openSection()).toBe('basic');
    expect(document.activeElement?.id).toBe('product-title');
    expect(fixture.nativeElement.textContent).toContain('Revisa 4 secciones');
  });

  it.each([
    { section: 'basic', field: 'product-title', message: 'El título es requerido' },
    { section: 'specifications', field: 'product-material', message: 'El material es requerido' },
  ] as const)('shows $section errors when an invalid field loses focus', ({ section, field, message }) => {
    component.openSection.set(section);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const input = page.querySelector<HTMLInputElement>(`#${field}`)!;
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(page.querySelector(`#${field}-error`)).toBeNull();

    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(`${field}-error`);
    expect(page.querySelector(`#${field}-error`)?.textContent).toContain(message);
  });

  it('labels the keyword removal control in both languages and removes the selected keyword', () => {
    fixture.componentRef.setInput('keywords', ['madera', 'roble']);
    component.openSection.set('keywords');
    const i18n = TestBed.inject(I18nService);
    i18n.selectLanguage('es');
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const remove = page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar palabra clave madera"]')!;
    expect(remove).not.toBeNull();

    i18n.selectLanguage('en');
    fixture.detectChanges();
    expect(remove.getAttribute('aria-label')).toBe('Remove keyword madera');

    const change = vi.fn();
    component.keywordsChange.subscribe(change);
    remove.click();
    expect(change).toHaveBeenCalledExactlyOnceWith(['roble']);
  });

  it('preselects NEW and updates the form when the seller chooses USED', () => {
    const select = fixture.nativeElement.querySelector('#product-condition') as HTMLSelectElement;
    expect(select.value).toBe(ProductCondition.NEW);
    expect(component.productModel().condition).toBe(ProductCondition.NEW);
    select.value = ProductCondition.USED;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(component.productModel().condition).toBe(ProductCondition.USED);
    expect(fixture.nativeElement.textContent).toContain('Describe su conservación');
  });

  it('loads a used product for editing and preserves its condition when price changes', () => {
    fixture.componentRef.setInput('initialData', {
      ...INITIAL_PRODUCT_FORM,
      condition: ProductCondition.USED,
    });
    fixture.detectChanges();
    component.productModel.update((value) => ({ ...value, price: 150 }));
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('#product-condition') as HTMLSelectElement).value,
    ).toBe(ProductCondition.USED);
    expect(component.productModel().condition).toBe(ProductCondition.USED);
  });

  it('requires a valid condition and translates its retained validation errors', () => {
    component.productModel.update((value) => ({ ...value, condition: '' as ProductCondition }));
    component.productForm.condition().markAsTouched();
    fixture.detectChanges();
    expect(component.productForm.condition().errors().length).toBeGreaterThan(0);
    TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#product-condition-error').textContent).toContain(
      'Select the product condition',
    );
  });

  it('switches labels and retained validation errors without resetting a draft', () => {
    component.productModel.update((value) => ({
      ...value,
      title: 'Mi escritorio',
      description: 'Mi descripción original',
    }));
    component.productForm.price().markAsTouched();
    fixture.detectChanges();
    const draft = structuredClone(component.productModel());
    const i18n = TestBed.inject(I18nService);
    i18n.selectLanguage('en');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Product title');
    expect(fixture.nativeElement.textContent).toContain('Price must be greater than 0');
    expect((fixture.nativeElement.querySelector('#product-title') as HTMLInputElement).value).toBe(
      'Mi escritorio',
    );
    expect(component.productModel()).toEqual(draft);
    expect(component.productForm.price().touched()).toBe(true);

    i18n.selectLanguage('es');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('El precio debe ser mayor a 0');
  });

  it('disables editable controls and ignores repeated submission while saving', async () => {
    fixture.componentRef.setInput('isSubmitting', true);
    fixture.detectChanges();
    const submitSpy = vi.spyOn(component.formSubmit, 'emit');

    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('#product-title').matches(':disabled')).toBe(true);
    await component.onSubmit(new Event('submit'));

    expect(submitSpy).not.toHaveBeenCalled();
    expect(component.showValidationSummary()).toBe(false);
  });

  it('submits a 180-day range, restores it for editing and clears days in stock mode', async () => {
    const form = madeToOrderForm;
    component.productModel.set(form);
    fixture.componentRef.setInput('keywords', ['escritorio']);
    fixture.componentRef.setInput('imageAssets', [coverImage]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#product-stock')).toBeNull();
    const emitted = vi.spyOn(component.formSubmit, 'emit');
    await component.onSubmit(new Event('submit'));
    expect(emitted).toHaveBeenCalledWith(form);
    const dto = buildCreateDto(form, ['escritorio'], []);
    expect(dto).toMatchObject({
      availabilityMode: Mode.MADE_TO_ORDER,
      leadTimeMinDays: 10,
      leadTimeMaxDays: 180,
      acceptsCustomDimensions: true,
    });
    const restored = mapProductToFormData(
      productFixture({
        ...dto,
        specifications: { ...dto.specifications },
        id: 'saved',
        price: '900',
        assets: [],
      }),
    );
    expect(restored).toMatchObject(form);
    const stockDto = buildUpdateDto({ ...form, availabilityMode: Mode.IN_STOCK }, []);
    expect(stockDto).toMatchObject({
      leadTimeMinDays: null,
      leadTimeMaxDays: null,
      acceptsCustomDimensions: true,
    });
  });

  it('blocks invalid production ranges and allows a valid stock draft without production days', () => {
    component.productModel.update((value) => ({
      ...value,
      availabilityMode: Mode.MADE_TO_ORDER,
      leadTimeMinDays: 20,
      leadTimeMaxDays: 10,
    }));
    component.productForm.leadTimeMaxDays().markAsTouched();
    fixture.detectChanges();
    expect(component.productForm.leadTimeMaxDays().invalid()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('un máximo igual o mayor');
    component.productModel.update((value) => ({ ...value, availabilityMode: Mode.IN_STOCK }));
    fixture.detectChanges();
    expect(component.productForm.leadTimeMinDays().disabled()).toBe(true);
    expect(component.productForm.leadTimeMaxDays().disabled()).toBe(true);
    expect(fixture.nativeElement.querySelector('#product-stock')).not.toBeNull();
  });

  it('blocks 181 days for a new product and explains the limit in both languages', async () => {
    component.productModel.set({ ...madeToOrderForm, leadTimeMaxDays: 181 });
    fixture.componentRef.setInput('keywords', ['escritorio']);
    fixture.componentRef.setInput('imageAssets', [coverImage]);
    const submitted = vi.spyOn(component.formSubmit, 'emit');
    fixture.detectChanges();

    await component.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(submitted).not.toHaveBeenCalled();
    expect(component.basicInfoComplete()).toBe(false);
    expect(fixture.nativeElement.querySelector('#product-lead-time-help').textContent)
      .toContain('El plazo de fabricación no puede superar los 180 días.');

    TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#product-lead-time-help').textContent)
      .toContain('Production lead time cannot exceed 180 days.');
  });

  it('preserves a saved long range on a price edit and validates the range when it changes', async () => {
    const saved = { ...madeToOrderForm, leadTimeMinDays: 200, leadTimeMaxDays: 240 };
    fixture.componentRef.setInput('initialData', saved);
    fixture.componentRef.setInput('isEditMode', true);
    fixture.componentRef.setInput('keywords', ['escritorio']);
    fixture.componentRef.setInput('imageAssets', [coverImage]);
    fixture.detectChanges();
    const submitted = vi.spyOn(component.formSubmit, 'emit');

    component.productModel.update((value) => ({ ...value, price: 950 }));
    await component.onSubmit(new Event('submit'));
    expect(submitted).toHaveBeenCalledWith({ ...saved, price: 950 });

    component.productModel.update((value) => ({ ...value, leadTimeMinDays: 150 }));
    expect(component.productForm.leadTimeMaxDays().invalid()).toBe(true);

    component.productModel.update((value) => ({ ...value, leadTimeMaxDays: 180 }));
    expect(component.productForm.leadTimeMaxDays().valid()).toBe(true);
  });
});
