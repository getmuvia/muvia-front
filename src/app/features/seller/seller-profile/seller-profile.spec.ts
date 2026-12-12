import { signal, WritableSignal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { Product } from '@core/models/product/product';
import { ProductCondition } from '@core/models/product/product-condition';
import { vendorProfileFixture } from '@core/models/user/testing/vendor-profile-fixture';
import type { VendorProfile } from '@core/models/user/vendor-profile';
import { AuthService } from '@core/auth/services/auth';
import { SellerInventoryStore } from '@core/services/product/seller-inventory.store';
import { UserService } from '@core/services/user/user';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { ImageOptimizerService } from '@core/services/image-optimizer/image-optimizer.service';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { stubDialogMethods } from '../components/modals/seller-edit-dialog/testing/dialog-fixture';
import { SellerProfile } from './seller-profile';

describe('SellerProfile', () => {
  beforeAll(stubDialogMethods);

  let component: SellerProfile;
  let fixture: ComponentFixture<SellerProfile>;
  let productsState: WritableSignal<Product[]>;
  let loadUserProducts: ReturnType<typeof vi.fn>;
  let loadVendorProfile: ReturnType<typeof vi.fn>;
  let updateProfile: ReturnType<typeof vi.fn>;
  let vendorProfileState: WritableSignal<VendorProfile | null>;
  let profileLoadingState: WritableSignal<boolean>;
  let profileErrorState: WritableSignal<TranslationKey | null>;
  let uploadFile: ReturnType<typeof vi.fn>;
  let deleteFile: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    productsState = signal<Product[]>([]);
    loadUserProducts = vi.fn();
    loadVendorProfile = vi.fn();
    updateProfile = vi.fn().mockReturnValue(of({}));
    vendorProfileState = signal<VendorProfile | null>(null);
    profileLoadingState = signal(true);
    profileErrorState = signal<TranslationKey | null>(null);
    uploadFile = vi.fn().mockReturnValue(of({
      key: 'users/seller-id/logo.webp',
      url: 'https://storage.example/logo.webp',
    }));
    deleteFile = vi.fn().mockReturnValue(of(void 0));

    await TestBed.configureTestingModule({
      imports: [SellerProfile],
      providers: [
        provideRouter([]),
        {
          provide: MarketService,
          useValue: { selectedMarket: signal({ code: 'BO' }), locale: signal('es-BO') },
        },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'seller-id' }).asReadonly(),
          },
        },
        {
          provide: UserService,
          useValue: {
            vendorProfile: vendorProfileState.asReadonly(),
            isVendorProfileLoading: profileLoadingState.asReadonly(),
            vendorProfileError: profileErrorState.asReadonly(),
            loadVendorProfile,
            updateProfile,
          },
        },
        {
          provide: UploadFileService,
          useValue: { uploadFile, deleteFile },
        },
        {
          provide: ImageOptimizerService,
          useValue: { compressImage: vi.fn((file: File) => Promise.resolve(file)) },
        },
      ],
    })
    .overrideComponent(SellerProfile, {
      set: {
        providers: [{
          provide: SellerInventoryStore,
          useValue: {
            products: productsState.asReadonly(),
            isLoading: signal(false).asReadonly(),
            isError: signal(false).asReadonly(),
            error: signal(null).asReadonly(),
            loadUserProducts,
          },
        }]
      }
    })
    .compileComponents();

    fixture = TestBed.createComponent(SellerProfile);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load the seller profile and products during initialization', () => {
    expect(loadVendorProfile).toHaveBeenCalledWith('seller-id');
    expect(loadUserProducts).toHaveBeenCalledOnce();
  });

  it('keeps the cover and avatar containers when the profile finishes loading', () => {
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const cover = page.querySelector('app-store-cover-banner > div');
    const avatar = page.querySelector('app-store-profile-header .size-20');
    const editProfile = page.querySelector<HTMLButtonElement>('button[aria-label="Editar perfil"]')!;
    expect(cover?.querySelector('.animate-pulse')).not.toBeNull();
    expect(avatar?.querySelector('.animate-pulse')).not.toBeNull();
    expect(editProfile.disabled).toBe(true);
    expect(page.querySelector('app-store-cover-banner button')).toBeNull();

    vendorProfileState.set({
      ...vendorProfileFixture(),
      coverImage: 'https://storage.example/cover.webp',
      logoUrl: 'https://storage.example/logo.webp',
    });
    profileLoadingState.set(false);
    fixture.detectChanges();

    expect(page.querySelector('app-store-cover-banner > div')).toBe(cover);
    expect(page.querySelector('app-store-profile-header .size-20')).toBe(avatar);
    expect(cover?.querySelector('img')?.getAttribute('src')).toBe('https://storage.example/cover.webp');
    expect(avatar?.querySelector('.animate-pulse')).toBeNull();
    expect(editProfile.disabled).toBe(false);
    const repairBadge = page.querySelector('[data-repair-badge]')!;
    expect(
      editProfile.compareDocumentPosition(repairBadge) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('localizes the cover and its preview while the editor is open', async () => {
    vendorProfileState.set({ ...vendorProfileFixture(), coverImage: 'https://storage.example/cover.webp' });
    profileLoadingState.set(false);
    component.openEditModal('cover');
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const cover = page.querySelector('app-store-cover-banner img');
    const input = page.querySelector('app-image-editor-modal input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [new File(['preview'], 'cover.png', { type: 'image/png' })] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.querySelector('app-image-editor-modal img')).not.toBeNull();
    });
    const preview = page.querySelector('app-image-editor-modal img');

    expect(cover?.getAttribute('alt')).toBe('Imagen de portada');
    expect(preview?.getAttribute('alt')).toBe('Vista previa');
    try {
      await TestBed.inject(I18nService).selectLanguage('en');
      fixture.detectChanges();
      expect(cover?.getAttribute('alt')).toBe('Cover image');
      expect(preview?.getAttribute('alt')).toBe('Preview');
    } finally {
      localStorage.removeItem('muvia.language');
    }
  });

  it('shows the store and connects its editing controls in the seller panel', () => {
    vendorProfileState.set(vendorProfileFixture());
    profileLoadingState.set(false);
    productsState.set([{
      id: 'product-one',
      sellerId: 'seller-id',
      categoryId: 'chairs',
      title: 'Chair',
      condition: ProductCondition.NEW,
      description: '',
      price: '100',
      stock: 1,
      specifications: null,
      keywords: [],
      createdAt: '',
      assets: [],
      category: {
        id: 'chairs',
        code: 'CHAIR',
        name: 'Chairs',
        parentId: null,
        description: '',
        imageUrl: '',
        level: 1,
      },
    }]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const sidebar = page.querySelector('app-store-sidebar');
    const openImageEditor = vi.spyOn(component, 'openEditModal');
    const openSidebarEditor = vi.spyOn(component, 'openSidebarModal');
    const openMetadataEditor = vi.spyOn(component, 'openMetadataModal');
    const [coverEdit, avatarEdit, sidebarEdit] =
      page.querySelectorAll<HTMLButtonElement>('app-edit-trigger-button button');

    expect(page.querySelector('h1')?.textContent?.trim()).toBe('Store one');
    expect(page.querySelector('[data-repair-badge]')).not.toBeNull();
    expect(sidebar?.textContent).toContain('A family workshop');
    expect(sidebar?.textContent).toContain('09:00');
    expect(page.querySelector('app-product-card h3')?.textContent?.trim()).toBe('Chair');
    expect(page.querySelector('app-product-card .product-category')?.textContent?.trim()).toBe('Sillas');
    expect(page.querySelector('a[href="/seller/products/product-one/edit"]')).not.toBeNull();

    expect([coverEdit.type, avatarEdit.type, sidebarEdit.type]).toEqual(['button', 'button', 'button']);
    coverEdit.click();
    expect(openImageEditor).toHaveBeenCalledExactlyOnceWith('cover', coverEdit);
    expect(component.isModalOpen()).toBe(true);
    expect(component.activeField()).toBe('coverImage');
    component.isModalOpen.set(false);

    avatarEdit.click();
    expect(openImageEditor).toHaveBeenCalledTimes(2);
    expect(openImageEditor).toHaveBeenLastCalledWith('avatar', avatarEdit);
    expect(component.isModalOpen()).toBe(true);
    expect(component.activeField()).toBe('logoUrl');
    component.isModalOpen.set(false);

    const profileEdit = page.querySelector<HTMLButtonElement>('button[aria-label="Editar perfil"]')!;
    profileEdit.click();
    expect(openMetadataEditor).toHaveBeenCalledExactlyOnceWith(profileEdit);
    expect(component.isMetadataModalOpen()).toBe(true);
    component.isMetadataModalOpen.set(false);

    sidebarEdit.click();
    expect(openSidebarEditor).toHaveBeenCalledExactlyOnceWith(sidebarEdit);
    expect(component.isSidebarModalOpen()).toBe(true);
  });

  it.each([
    ['cover', 'app-store-cover-banner button', 'app-image-editor-modal dialog'],
    ['avatar', 'app-store-profile-header app-edit-trigger-button button', 'app-image-editor-modal dialog'],
    ['profile', 'button[aria-label="Editar perfil"]', 'app-profile-metadata-edit-modal dialog'],
    ['sidebar', 'app-store-sidebar button', 'app-sidebar-edit-modal dialog'],
  ])('keeps the keyboard inside the %s editor and returns focus after Escape', (_, triggerSelector, dialogSelector) => {
    vendorProfileState.set(vendorProfileFixture());
    profileLoadingState.set(false);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const opener = page.querySelector<HTMLButtonElement>(triggerSelector)!;
    const dialog = page.querySelector<HTMLDialogElement>(dialogSelector)!;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    const heading = dialog.querySelector('h3');
    expect(dialog.open).toBe(true);
    expect(dialog.ownerDocument.activeElement).toBe(heading);

    const first = dialog.querySelector<HTMLButtonElement>('header button')!;
    const last = Array.from(dialog.querySelectorAll<HTMLButtonElement>('footer button'))
      .filter(button => !button.disabled).at(-1)!;
    // JSDOM renders no layout. Treat the boundary controls as visible.
    const visibleRects = { length: 1 } as DOMRectList;
    vi.spyOn(first, 'getClientRects').mockReturnValue(visibleRects);
    vi.spyOn(last, 'getClientRects').mockReturnValue(visibleRects);

    const tab = (shiftKey = false) =>
      dialog.ownerDocument.activeElement?.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Tab', shiftKey, bubbles: true, cancelable: true,
      }));
    tab();
    expect(dialog.ownerDocument.activeElement).toBe(first);
    tab(true);
    expect(dialog.ownerDocument.activeElement).toBe(last);
    tab();
    expect(dialog.ownerDocument.activeElement).toBe(first);

    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    fixture.detectChanges();

    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    expect(dialog.ownerDocument.activeElement).toBe(opener);
  });

  it('should expose a recoverable profile error after the initial request fails', () => {
    profileLoadingState.set(false);
    profileErrorState.set('errors.weCouldNotLoadYourBusinessInformation');
    fixture.detectChanges();
    loadVendorProfile.mockClear();

    expect(component.isProfileLoading()).toBe(false);
    expect(component.isProfileError()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar tu perfil');

    component.retryProfile();
    expect(loadVendorProfile).toHaveBeenCalledWith('seller-id');
  });

  it('should paginate products in pages of 10', () => {
    const products = Array.from(
      { length: 21 },
      (_, index) => ({ id: `product-${index}` }) as Product
    );
    productsState.set(products);

    expect(component.visibleProducts()).toHaveLength(10);
    expect(component.visibleProducts()[0]?.id).toBe('product-0');
    expect(component.totalProductPages()).toBe(3);

    component.changeProductPage(2);
    expect(component.visibleProducts()).toHaveLength(10);
    expect(component.visibleProducts()[0]?.id).toBe('product-10');

    component.changeProductPage(3);
    expect(component.visibleProducts()).toHaveLength(1);
    expect(component.visibleProducts()[0]?.id).toBe('product-20');
  });

  it('should update the seller name and description through the current-user endpoint', async () => {
    component.isMetadataModalOpen.set(true);

    await component.onSaveMetadata({
      businessName: 'Muvia Decor',
      description: 'Muebles para espacios contemporáneos.',
      offersRepairs: true,
      repairScope: 'Tapizado',
      repairDetails: '',
      repairsExternalProducts: false,
    });

    expect(updateProfile).toHaveBeenCalledWith({
      vendorProfile: {
        businessName: 'Muvia Decor',
        description: 'Muebles para espacios contemporáneos.',
        offersRepairs: true,
        repairScope: 'Tapizado',
        repairDetails: '',
        repairsExternalProducts: false,
      },
    });
    expect(component.isMetadataModalOpen()).toBe(false);
    expect(component.isSaving()).toBe(false);
  });

  it('blocks dismissal during a save and preserves the sidebar draft for retry', async () => {
    const pendingSave = new Subject<unknown>();
    updateProfile.mockReturnValueOnce(pendingSave);
    vendorProfileState.set(vendorProfileFixture());
    profileLoadingState.set(false);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const opener = page.querySelector<HTMLButtonElement>('app-store-sidebar button')!;
    opener.click();
    fixture.detectChanges();
    const dialog = page.querySelector<HTMLDialogElement>('app-sidebar-edit-modal dialog')!;
    const about = dialog.querySelector<HTMLTextAreaElement>('#seller-about-me')!;
    const submit = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    about.value = 'Updated description';
    about.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    submit.click();
    submit.click();
    fixture.detectChanges();

    const escape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(escape);
    dialog.click();
    dialog.querySelector<HTMLButtonElement>('header button')!.click();
    expect(escape.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    expect(submit.disabled).toBe(true);
    expect(dialog.getAttribute('aria-busy')).toBe('true');
    expect(updateProfile).toHaveBeenCalledOnce();

    pendingSave.error(new Error('backend failure'));
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('No pudimos guardar');
    expect(about.value).toBe('Updated description');
    expect(submit.disabled).toBe(false);

    submit.click();
    await fixture.whenStable();
    expect(updateProfile).toHaveBeenCalledTimes(2);
    expect(updateProfile.mock.calls[1]).toEqual(updateProfile.mock.calls[0]);
    expect(dialog.open).toBe(false);
    expect(dialog.ownerDocument.activeElement).toBe(opener);
  });

  it('should remove a newly uploaded image when saving the profile fails', async () => {
    updateProfile.mockReturnValueOnce(throwError(() => new Error('backend failure')));
    component.openEditModal('avatar');
    const file = new File(['image'], 'logo.webp', { type: 'image/webp' });

    await component.onSaveImage(file);

    expect(uploadFile).toHaveBeenCalledWith(file, 'profile_image', 'local');
    expect(deleteFile).toHaveBeenCalledWith('users/seller-id/logo.webp');
    expect(component.isModalOpen()).toBe(true);
    expect(component.imageSaveError()).toBe('errors.weCouldNotSaveTheImageTryAgain');
    expect(component.isSaving()).toBe(false);
  });

  it.each([
    ['avatar', 'logoUrl'],
    ['cover', 'coverImage'],
  ] as const)('saves the uploaded %s URL to the vendor profile', async (mode, field) => {
    component.openEditModal(mode);
    const file = new File(['image'], 'photo.png', { type: 'image/png' });

    await component.onSaveImage(file);

    expect(updateProfile).toHaveBeenCalledWith({
      vendorProfile: { [field]: 'https://storage.example/logo.webp' },
    });
    expect(component.isModalOpen()).toBe(false);
    expect(component.imageSaveError()).toBeNull();
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('reports a processing failure when saving the image returns FILE_INVALID', async () => {
    updateProfile.mockReturnValueOnce(throwError(() => new HttpErrorResponse({
      status: 400,
      error: { code: 'FILE_INVALID', message: 'Uploaded file does not meet the requirements' },
    })));
    component.openEditModal('avatar');

    await component.onSaveImage(new File(['image'], 'logo.webp', { type: 'image/webp' }));

    expect(component.imageSaveError()).toBe('errors.weCouldNotProcessTheImageTryAgain');
    expect(component.isModalOpen()).toBe(true);
    expect(deleteFile).toHaveBeenCalledWith('users/seller-id/logo.webp');
    expect(component.isSaving()).toBe(false);
  });

  it('reports a connection failure separately and keeps the image editor open', async () => {
    uploadFile.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    component.openEditModal('cover');

    await component.onSaveImage(new File(['image'], 'cover.jpg', { type: 'image/jpeg' }));

    expect(component.imageSaveError()).toBe('errors.weCouldNotConnectToTheServerCheckYour');
    expect(component.isModalOpen()).toBe(true);
    expect(updateProfile).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
    expect(component.isSaving()).toBe(false);
  });
});
