import { computed, inject, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';

import { AuthService } from '@core/auth/services/auth';
import type { AppError } from '@core/models/errors/api-error.model';
import type { Product } from '@core/models/product/product';
import { ProductFormData, INITIAL_PRODUCT_FORM } from '@core/models/product/product-form.model';
import { ProductCondition } from '@core/models/product/product-condition';
import { CategoryService } from '@core/services/category/category';
import { ImageOptimizerService } from '@core/services/image-optimizer/image-optimizer.service';
import { LoggerService } from '@core/services/logger/logger';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { ProductDetailStore } from '@core/services/product/product-detail.store';
import { ProductService } from '@core/services/product/product';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { ProductCreate } from './product-create';
import { ProductDraftFiles } from './product-draft-files';

describe('ProductCreate', () => {
  let component: ProductCreate;
  let fixture: ComponentFixture<ProductCreate>;
  let uploadFile: ReturnType<typeof vi.fn>;
  let deleteFile: ReturnType<typeof vi.fn>;
  let createProduct: ReturnType<typeof vi.fn>;
  let updateProduct: ReturnType<typeof vi.fn>;
  let getPublicationMarket: ReturnType<typeof vi.fn>;
  let marketCode: WritableSignal<string>;
  let compressImage: ReturnType<typeof vi.fn>;
  let createObjectURL: Mock<typeof URL.createObjectURL>;
  let revokeObjectURL: Mock<typeof URL.revokeObjectURL>;
  let draftFiles: ProductDraftFiles;
  let loadProduct: ReturnType<typeof vi.fn>;
  let selectedProduct: WritableSignal<Product | null>;
  let isStoreLoading: WritableSignal<boolean>;
  let isStoreError: WritableSignal<boolean>;
  let productError: WritableSignal<AppError | null>;

  const category = {
    id: 'category-id',
    code: 'CHAIR',
    name: 'Sillas',
    parentId: null,
    description: '',
    imageUrl: '',
    level: 1,
    isSelectable: true,
  };

  const validForm: ProductFormData = {
    ...INITIAL_PRODUCT_FORM,
    condition: ProductCondition.NEW,
    title: 'Silla Nórdica',
    description: 'Silla de madera para comedor contemporáneo.',
    price: 850,
    stock: 2,
    categoryId: category.id,
    weight: '8 kg',
    material: 'Madera',
    color: 'Natural',
    dimensionWidth: 48,
    dimensionHeight: 82,
    dimensionDepth: 52,
    dimensionUnit: 'cm',
  };

  const existingProduct: Product = {
    id: 'product-id',
    condition: validForm.condition,
    sellerId: 'seller-id',
    categoryId: category.id,
    title: validForm.title,
    description: validForm.description,
    price: '850.00',
    stock: validForm.stock,
    listings: [{ id: 'bolivian-offer', marketCode: 'BO', currencyCode: 'BOB', price: '850.00', stock: 2, isActive: true }],
    specifications: {
      weight: validForm.weight,
      material: validForm.material,
      color: validForm.color,
      dimensions: {
        width: validForm.dimensionWidth,
        height: validForm.dimensionHeight,
        depth: validForm.dimensionDepth,
        unit: validForm.dimensionUnit,
      },
    },
    keywords: ['silla'],
    createdAt: '2026-09-23T00:00:00.000Z',
    assets: [{
      id: 'saved-image',
      productId: 'product-id',
      type: 'image',
      url: 'https://storage.example/silla.webp',
      isPrimary: true,
      metadata: null,
    }],
    category,
  };

  beforeEach(async () => {
    uploadFile = vi.fn().mockReturnValue(
      of({
        key: 'products/seller-id/silla.webp',
        url: 'https://storage.example/silla.webp',
      }),
    );
    deleteFile = vi.fn().mockReturnValue(of(void 0));
    createProduct = vi.fn().mockReturnValue(
      throwError(() => ({
        kind: 'unknown',
        message: 'No pudimos crear el producto.',
        status: null,
        code: null,
        retryable: false,
        correlationId: null,
      })),
    );
    updateProduct = vi.fn().mockReturnValue(of({}));
    getPublicationMarket = vi.fn().mockReturnValue(of({ code: 'PE', currencyCode: 'PEN' }));
    marketCode = signal('BO');
    compressImage = vi.fn((file: File) => Promise.resolve(file));
    selectedProduct = signal<Product | null>(null);
    isStoreLoading = signal(false);
    isStoreError = signal(false);
    productError = signal<AppError | null>(null);
    loadProduct = vi.fn((id: string | null) => {
      selectedProduct.set(null);
      isStoreLoading.set(Boolean(id));
      isStoreError.set(false);
      productError.set(null);
    });

    let nextUrl = 0;
    createObjectURL = vi.fn<typeof URL.createObjectURL>(() => `blob:preview-${++nextUrl}`);
    revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = createObjectURL;
      static override revokeObjectURL = revokeObjectURL;
    });

    await TestBed.configureTestingModule({
      imports: [ProductCreate],
      providers: [
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 'seller-id' }).asReadonly() },
        },
        {
          provide: CategoryService,
          useValue: { getCategories: vi.fn().mockReturnValue(of([category])) },
        },
        {
          provide: UploadFileService,
          useValue: { uploadFile, deleteFile },
        },
        {
          provide: ImageOptimizerService,
          useValue: { compressImage },
        },
        {
          provide: ProductService,
          useValue: { createProduct, updateProduct, getPublicationMarket },
        },
        {
          provide: MarketService,
          useFactory: () => {
            const i18n = inject(I18nService);
            return {
              selectedMarket: computed(() => ({ code: marketCode() })),
              locale: computed(() => `${i18n.language()}-${marketCode()}`),
            };
          },
        },
        {
          provide: Router,
          useValue: { navigate: vi.fn().mockResolvedValue(true) },
        },
        {
          provide: LoggerService,
          useValue: { error: vi.fn(), warn: vi.fn() },
        },
      ],
    })
      .overrideComponent(ProductCreate, {
        set: {
          providers: [
            ProductDraftFiles,
            {
              provide: ProductDetailStore,
              useValue: {
                product: selectedProduct.asReadonly(),
                isLoading: isStoreLoading.asReadonly(),
                isError: isStoreError.asReadonly(),
                error: productError.asReadonly(),
                loadProduct,
              },
            },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProductCreate);
    component = fixture.componentInstance;
    draftFiles = fixture.debugElement.injector.get(ProductDraftFiles);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    localStorage.removeItem('muvia.language');
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('displays and submits the publication currency supplied by the API', async () => {
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('label[for="product-price"]')?.textContent).toContain('PEN');

    await component.onFormSubmit(validForm);

    expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({ price: validForm.price, currencyCode: 'PEN' }),
      expect.objectContaining({ errorFeedback: 'local' }),
    );
  });

  it('retries categories in place while preserving the draft description and photos', async () => {
    const first = new Subject<(typeof category)[]>();
    const recovered = new Subject<(typeof category)[]>();
    const getCategories = vi.mocked(TestBed.inject(CategoryService).getCategories);
    getCategories.mockClear().mockReturnValueOnce(first).mockReturnValueOnce(recovered);
    fixture.destroy();
    fixture = TestBed.createComponent(ProductCreate);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    const page: HTMLElement = fixture.nativeElement;
    const description = page.querySelector<HTMLTextAreaElement>('#product-description')!;
    description.value = 'A chair prepared for the living room.';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    component.onImageFilesSelected([new File(['draft'], 'draft.png', { type: 'image/png' })]);
    const assets = component.imageAssets();
    expect(assets).toHaveLength(1);

    first.error(new HttpErrorResponse({ status: 503 }));
    fixture.detectChanges();
    const retry = page.querySelector('#product-categories-load-error')?.parentElement
      ?.querySelector<HTMLButtonElement>('button');
    expect(retry?.textContent).toContain('Reintentar');
    retry!.click();
    retry!.click();
    expect(getCategories).toHaveBeenCalledTimes(2);

    recovered.next([category]);
    recovered.complete();
    fixture.detectChanges();

    expect(page.querySelector('#product-categories-load-error')).toBeNull();
    expect(page.querySelector('#product-description')).toBe(description);
    expect(description.value).toBe('A chair prepared for the living room.');
    expect(component.imageAssets()).toEqual(assets);
    const select = page.querySelector<HTMLSelectElement>('#product-category')!;
    expect(select.disabled).toBe(false);
    expect(Array.from(select.options).some((option) => option.value === category.id)).toBe(true);
  });

  it('retains the selected offer when the interface language changes and submits its ID and currency', async () => {
    const offer = { id: 'peruvian-offer', marketCode: 'PE', currencyCode: 'PEN', price: '120.00', stock: 0, isActive: true };
    marketCode.set('PE');
    fixture.componentRef.setInput('id', existingProduct.id);
    fixture.detectChanges();
    selectedProduct.set({ ...existingProduct, listings: [...existingProduct.listings!, offer] });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const price = page.querySelector<HTMLInputElement>('#product-price')!;
    expect(price.value).toBe('120');
    price.value = '125';
    price.dispatchEvent(new Event('input', { bubbles: true }));
    TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();

    expect(price.value).toBe('125');
    expect(page.querySelector('label[for="product-price"]')?.textContent).toContain('PEN');
    page.querySelector<HTMLButtonElement>('app-product-form button[type="submit"]')!.click();

    await vi.waitFor(() => expect(updateProduct).toHaveBeenCalledWith(
      existingProduct.id,
      expect.objectContaining({ listingId: offer.id, currencyCode: 'PEN', price: 125, stock: 0 }),
      expect.objectContaining({ errorFeedback: 'local' }),
    ));
  });

  it('shows a loading state instead of an empty edit form', () => {
    fixture.componentRef.setInput('id', 'product-id');
    fixture.detectChanges();

    expect(loadProduct).toHaveBeenLastCalledWith('product-id');
    expect(fixture.nativeElement.textContent).toContain('Cargando producto');
    expect(fixture.nativeElement.querySelector('app-product-form')).toBeNull();
  });

  it('shows the load error and retries without exposing the form', () => {
    loadProduct.mockClear();
    fixture.componentRef.setInput('id', 'product-id');
    fixture.detectChanges();

    isStoreLoading.set(false);
    isStoreError.set(true);
    productError.set({
      kind: 'network',
      message: 'errors.weCouldNotConnectToTheServerCheckYour',
      status: 0,
      code: null,
      retryable: true,
      correlationId: null,
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar el producto');
    expect(fixture.nativeElement.textContent).toContain('No pudimos conectarnos al servidor.');
    expect(fixture.nativeElement.querySelector('app-product-form')).toBeNull();

    const retryButton = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((button) => button.textContent?.includes('Reintentar'));
    retryButton?.click();
    fixture.detectChanges();

    expect(loadProduct).toHaveBeenCalledTimes(2);
    expect(loadProduct).toHaveBeenLastCalledWith('product-id');
    expect(fixture.nativeElement.textContent).toContain('Cargando producto');
  });

  it('does not offer retry for a non-retryable load error', () => {
    fixture.componentRef.setInput('id', 'product-id');
    fixture.detectChanges();

    isStoreLoading.set(false);
    isStoreError.set(true);
    productError.set({
      kind: 'not-found',
      message: 'errors.productNotFound',
      status: 404,
      code: null,
      retryable: false,
      correlationId: null,
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Producto no encontrado.');
    expect(fixture.nativeElement.textContent).not.toContain('Reintentar');
  });

  it('renders creation when route input binding supplies no product ID', () => {
    fixture.componentRef.setInput('id', undefined);
    fixture.detectChanges();
    expect(component.isEditMode()).toBe(false);
    expect(loadProduct).toHaveBeenLastCalledWith(null);
    expect(component.formData()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-product-form')).not.toBeNull();
  });

  it('shows the populated form only after the requested product loads', () => {
    fixture.componentRef.setInput('id', existingProduct.id);
    fixture.detectChanges();

    selectedProduct.set(existingProduct);
    isStoreLoading.set(false);
    fixture.detectChanges();

    expect(component.formData()?.title).toBe(existingProduct.title);
    expect(fixture.nativeElement.querySelector('app-product-form')).not.toBeNull();
  });

  it('removes uploaded files and preserves the local form assets after persistence fails', async () => {
    const file = image('silla.webp');
    component.onImageFilesSelected([file]);
    const localUrl = component.imageAssets()[0].url;

    await component.onFormSubmit(validForm);

    expect(uploadFile).toHaveBeenCalledWith(file, 'product_image', 'local');
    expect(deleteFile).toHaveBeenCalledWith('products/seller-id/silla.webp');
    expect(component.imageAssets()[0]?.url).toBe(localUrl);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(draftFiles.pendingCount()).toBe(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Tus datos siguen guardados en el formulario.');
    expect(component.isSubmitting()).toBe(false);
  });

  it('waits for image compression before an immediate submission uploads the file', async () => {
    let finishCompression!: (file: File) => void;
    compressImage.mockReturnValue(
      new Promise<File>((resolve) => {
        finishCompression = resolve;
      }),
    );
    const file = new File(['original'], 'silla.png', { type: 'image/png' });
    const optimized = new File(['optimized'], 'silla.webp', { type: 'image/webp' });
    component.onImageFilesSelected([file]);

    const submission = component.onFormSubmit(validForm);
    component.onImageFilesSelected([image('discarded.webp')]);
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(uploadFile).not.toHaveBeenCalled();
    expect(createProduct).not.toHaveBeenCalled();
    finishCompression(optimized);
    await submission;

    expect(uploadFile).toHaveBeenCalledWith(optimized, 'product_image', 'local');
  });

  it('translates a failed upload with the original file name and preserves the draft', async () => {
    const file = image('Silla {count} [1].webp');
    uploadFile.mockReturnValueOnce(throwError(() => new Error('upload failed')));
    component.onImageFilesSelected([file]);
    await component.onFormSubmit(validForm);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const alert = page.querySelector('app-product-form [role="alert"]');
    expect(alert?.textContent).toContain(`No pudimos subir “${file.name}”.`);
    expect(alert?.textContent).toContain('Tus datos siguen guardados en el formulario.');

    TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(alert?.textContent).toContain(`We could not upload “${file.name}”.`);
    expect(alert?.textContent).toContain('Your information is still saved in the form.');
    expect(draftFiles.pendingCount()).toBe(1);
  });

  it('captures form data and keywords before asynchronous file preparation', async () => {
    let finishCompression!: (file: File) => void;
    compressImage.mockReturnValue(
      new Promise<File>((resolve) => {
        finishCompression = resolve;
      }),
    );
    const file = new File(['image'], 'silla.webp', { type: 'image/webp' });
    const form = { ...validForm };
    const keywords = ['silla'];
    const metadata = { alt: 'Side view of the chair', width: 800, height: 600 };
    component.keywords.set(keywords);
    component.onImageFilesSelected([file]);
    component.imageAssets.update(([asset]) => [{ ...asset, metadata }]);

    const submission = component.onFormSubmit(form);
    form.title = 'Changed during preparation';
    keywords.push('changed');
    component.onKeywordsChange(['ignored during submission']);
    finishCompression(file);
    await submission;

    expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        title: validForm.title,
        keywords: ['silla'],
        assets: [expect.objectContaining({ metadata })],
      }),
      expect.objectContaining({ errorFeedback: 'local' }),
    );
  });

  it('resets pending files and change detection when the route changes to another product', async () => {
    fixture.componentRef.setInput('id', 'first-id');
    fixture.detectChanges();
    const file = new File(['image'], 'draft.webp', { type: 'image/webp' });
    component.onImageFilesSelected([file]);
    const firstUrl = component.imageAssets()[0].url;
    expect(component.hasAssetsChanged()).toBe(true);

    fixture.componentRef.setInput('id', 'second-id');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(draftFiles.pendingCount()).toBe(0);
    expect(component.hasAssetsChanged()).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith(firstUrl);
  });

  it('does not redirect or delete committed files after the route changes during persistence', async () => {
    const persistence = new Subject<Product>();
    createProduct.mockReturnValue(persistence);
    const navigate = TestBed.inject(Router).navigate;
    component.onImageFilesSelected([image('silla.webp')]);
    const submission = component.onFormSubmit(validForm);
    await vi.waitFor(() => expect(createProduct).toHaveBeenCalledOnce());

    fixture.componentRef.setInput('id', 'next-product');
    fixture.detectChanges();
    expect(deleteFile).not.toHaveBeenCalled();
    persistence.next({ id: 'saved-product' } as Product);
    persistence.complete();
    await submission;

    expect(navigate).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
    expect(component.isSubmitting()).toBe(false);
  });

  it('updates the captured product while retaining existing asset IDs', async () => {
    fixture.componentRef.setInput('id', 'edited-product');
    fixture.detectChanges();
    const existing = {
      id: 'existing-image',
      productId: 'edited-product',
      url: 'https://storage.example/existing.webp',
      type: 'image',
      isPrimary: true,
      metadata: { alt: 'Existing image', width: 800, height: 600 },
    };
    selectedProduct.set({ ...existingProduct, id: 'edited-product', assets: [existing] });
    fixture.detectChanges();
    component.imageAssets.set([
      { ...existing, type: 'image', isPrimary: false },
    ]);
    component.onImageFilesSelected([image('silla.webp')]);

    await component.onFormSubmit(validForm);
    fixture.destroy();

    expect(updateProduct).toHaveBeenCalledWith(
      'edited-product',
      expect.objectContaining({
        assets: [
          expect.objectContaining({
            id: 'existing-image',
            url: existing.url,
            isPrimary: false,
            metadata: existing.metadata,
          }),
          expect.objectContaining({ url: 'https://storage.example/silla.webp', isPrimary: true }),
        ],
      }),
      expect.objectContaining({ errorFeedback: 'local' }),
    );
    expect(createProduct).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('shows a localized update conflict and keeps the edited values for the next save', async () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'PRODUCT_LIMIT_REACHED',
        message: 'Internal limit details',
        correlationId: 'edit-request-id',
      },
    });
    updateProduct.mockReturnValueOnce(throwError(() => conflict));
    const navigate = TestBed.inject(Router).navigate;
    const logger = TestBed.inject(LoggerService);

    fixture.componentRef.setInput('id', existingProduct.id);
    fixture.detectChanges();
    selectedProduct.set(existingProduct);
    isStoreLoading.set(false);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const title = page.querySelector<HTMLInputElement>('#product-title')!;
    const save = page.querySelector<HTMLButtonElement>('app-product-form button[type="submit"]')!;
    const editedTitle = 'Silla Nórdica restaurada';
    title.value = editedTitle;
    title.dispatchEvent(new Event('input', { bubbles: true }));
    save.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      const alert = page.querySelector('app-product-form [role="alert"]');
      expect(alert?.textContent).toContain('Alcanzaste el límite de productos permitidos.');
      expect(alert?.textContent).not.toContain('Internal limit details');
      expect(save.disabled).toBe(false);
    });

    const dto = expect.objectContaining({ title: editedTitle });
    const feedback = expect.objectContaining({ errorFeedback: 'local' });
    expect(updateProduct).toHaveBeenCalledExactlyOnceWith(existingProduct.id, dto, feedback);
    expect(logger.error).toHaveBeenCalledWith('Failed to save product', conflict, 'ProductCreate');
    expect(navigate).not.toHaveBeenCalled();
    expect(title.value).toBe(editedTitle);

    save.click();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith(['/seller/profile']));
    expect(updateProduct).toHaveBeenCalledTimes(2);
    expect(updateProduct).toHaveBeenLastCalledWith(existingProduct.id, dto, feedback);
  });

  it('keeps gallery previews across panel changes and releases removed and discarded images', () => {
    const page: HTMLElement = fixture.nativeElement;
    const mediaToggle = page.querySelector<HTMLButtonElement>('button[aria-controls="product-media-panel"]')!;
    mediaToggle.click();
    fixture.detectChanges();

    const front = image('front.webp');
    const side = image('side.webp');
    selectFiles(page, 'app-image-gallery-upload input', front, side);
    fixture.detectChanges();
    const [first, second] = component.imageAssets();
    expect(first).toMatchObject({ isPrimary: true, metadata: { alt: 'front' } });
    expect(second).toMatchObject({ isPrimary: false, metadata: { alt: 'side' } });
    expect(createObjectURL.mock.calls).toEqual([[front], [side]]);

    mediaToggle.click();
    fixture.detectChanges();
    mediaToggle.click();
    fixture.detectChanges();
    expect(page.querySelector('app-image-gallery-upload img')?.getAttribute('src')).toBe(first.url);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar imagen principal"]')!.click();
    fixture.detectChanges();
    expect(component.imageAssets()).toEqual([{ ...second, isPrimary: true }]);
    expect(page.querySelector('app-image-gallery-upload img')?.getAttribute('src')).toBe(second.url);
    expect(revokeObjectURL.mock.calls).toEqual([[first.url]]);

    fixture.destroy();
    expect(revokeObjectURL.mock.calls).toEqual([[first.url], [second.url]]);
  });

  it('releases the replaced or removed model preview independently per format', () => {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelector<HTMLButtonElement>('button[aria-controls="product-media-panel"]')!.click();
    fixture.detectChanges();

    const webPicker = 'input[accept=".glb,.gltf"]';
    const iosPicker = 'input[accept=".usdz"]';
    selectFiles(page, webPicker, new File(['model'], 'chair.GLB'));
    selectFiles(page, iosPicker, new File(['model'], 'chair.usdz'));
    fixture.detectChanges();
    const glb = component.model3dGlbAsset()!;
    const usdz = component.model3dUsdzAsset()!;
    expect(revokeObjectURL).not.toHaveBeenCalled();

    selectFiles(page, webPicker, new File(['model'], 'chair.gltf'));
    fixture.detectChanges();
    const replacement = component.model3dGlbAsset()!;
    expect(replacement.metadata['format']).toBe('gltf');
    expect(component.model3dUsdzAsset()).toBe(usdz);
    expect(revokeObjectURL.mock.calls).toEqual([[glb.url]]);

    page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar modelo USDZ"]')!.click();
    fixture.detectChanges();
    expect(component.model3dUsdzAsset()).toBeNull();
    expect(revokeObjectURL.mock.calls).toEqual([[glb.url], [usdz.url]]);

    fixture.destroy();
    expect(revokeObjectURL.mock.calls).toEqual([[glb.url], [usdz.url], [replacement.url]]);
  });

  it('keeps previews when leaving the editor is cancelled', async () => {
    vi.mocked(TestBed.inject(Router).navigate).mockResolvedValueOnce(false);
    component.onImageFilesSelected([image('silla.webp')]);
    const url = component.imageAssets()[0].url;

    await component.onCancel();

    expect(component.imageAssets()[0].url).toBe(url);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    fixture.destroy();
    expect(revokeObjectURL.mock.calls).toEqual([[url]]);
  });

  it('shows the stored image after a successful save if the editor stays open', async () => {
    createProduct.mockReturnValue(of({}));
    vi.mocked(TestBed.inject(Router).navigate).mockResolvedValueOnce(false);
    component.onImageFilesSelected([image('silla.webp')]);
    const preview = component.imageAssets()[0].url;

    await component.onFormSubmit(validForm);

    expect(component.imageAssets()[0].url).toBe('https://storage.example/silla.webp');
    expect(revokeObjectURL.mock.calls).toEqual([[preview]]);
    expect(draftFiles.pendingCount()).toBe(0);
  });

  it('preserves the localized product limit error after the persistence refactor', async () => {
    createProduct.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'PRODUCT_LIMIT_REACHED', message: 'Internal limit details' },
          }),
      ),
    );

    await component.onFormSubmit(validForm);

    expect(component.submissionError()).toBe('errors.youHaveReachedTheProductLimit');
    expect(component.submissionError()).not.toContain('Internal limit details');
  });
});

function image(name: string): File {
  return new File(['image'], name, { type: 'image/webp' });
}

function selectFiles(page: HTMLElement, selector: string, ...files: File[]): void {
  const input = page.querySelector<HTMLInputElement>(selector)!;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
