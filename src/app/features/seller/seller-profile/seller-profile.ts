import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { SellerInventoryStore } from '@core/services/product/seller-inventory.store';
import { UserService } from '@core/services/user/user';
import { LoggerService } from '@core/services/logger/logger';
import { AuthService } from '@core/auth/services/auth';
import { STORE_CONFIG } from '@core/store/store.config';
import { Skeleton } from '@shared/components/loaders/skeleton/skeleton';
import { Pagination } from '@shared/components/pagination/pagination';
import { StoreCoverBanner } from '@shared/components/store-profile/store-cover-banner/store-cover-banner';
import { StoreProductGrid } from '@shared/components/store-profile/store-product-grid/store-product-grid';
import { StoreProfileHeader } from '@shared/components/store-profile/store-profile-header/store-profile-header';
import { StoreSidebar } from '@shared/components/store-profile/store-sidebar/store-sidebar';
import { ImageEditorModal } from '../components/modals/image-editor-modal/image-editor-modal';
import {
  ProfileMetadataEditModal,
  ProfileMetadataFormData,
} from '../components/modals/profile-metadata-edit-modal/profile-metadata-edit-modal';
import { SidebarEditModal, SidebarFormData } from '../components/modals/sidebar-edit-modal/sidebar-edit-modal';
import { firstValueFrom } from 'rxjs';
import { getErrorMessage } from '@core/models/errors/api-error.model';
import type { SocialLink } from '@core/models/user/vendor-profile';
import { SellerProfileImageService, type ProfileImageField } from './seller-profile-image';

@Component({
  selector: 'app-seller-profile',
  imports: [
    TranslatePipe,
    StoreCoverBanner,
    StoreProfileHeader,
    StoreSidebar,
    StoreProductGrid,
    ImageEditorModal,
    ProfileMetadataEditModal,
    SidebarEditModal,
    Skeleton,
    Pagination
  ],
  templateUrl: './seller-profile.html',
  styleUrl: '../../../shared/components/store-profile/store-profile-layout.css',
  providers: [SellerInventoryStore]
})
export class SellerProfile implements OnInit {
  private readonly logger = inject(LoggerService);
  private readonly inventoryStore = inject(SellerInventoryStore);
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly profileImages = inject(SellerProfileImageService);
  private readonly legacySocialLinkIds = new WeakMap<SocialLink, string>();
  readonly vendorProfile = this.userService.vendorProfile;

  coverImageUrl = computed(() => this.userService.vendorProfile()?.coverImage || '');
  avatarUrl = computed(() => this.userService.vendorProfile()?.logoUrl || '');
  sellerName = computed(() => this.userService.vendorProfile()?.businessName || '');
  sellerDescription = computed(() => this.userService.vendorProfile()?.description || '');
  aboutText = computed(() => this.userService.vendorProfile()?.aboutMe || '');
  socialLinks = computed(() => (this.vendorProfile()?.socialLinks ?? []).map(link => {
    if (link.id) return link;

    const id = this.legacySocialLinkIds.get(link) ?? crypto.randomUUID();
    this.legacySocialLinkIds.set(link, id);
    return { ...link, id };
  }));
  businessHours = computed(() => this.userService.vendorProfile()?.businessHours || {});

  products = this.inventoryStore.products;
  currentProductPage = signal(STORE_CONFIG.PAGINATION.DEFAULT_PAGE);
  totalProductPages = computed(() =>
    Math.ceil(this.products().length / STORE_CONFIG.PAGINATION.DEFAULT_LIMIT)
  );
  visibleProducts = computed(() => {
    const start = (this.currentProductPage() - 1) * STORE_CONFIG.PAGINATION.DEFAULT_LIMIT;
    return this.products().slice(start, start + STORE_CONFIG.PAGINATION.DEFAULT_LIMIT);
  });

  isProfileLoading = computed(() =>
    this.userService.isVendorProfileLoading() && !this.userService.vendorProfile()
  );
  isProfileError = computed(() =>
    !!this.userService.vendorProfileError() && !this.userService.vendorProfile()
  );
  profileError = this.userService.vendorProfileError;
  isProductsLoading = this.inventoryStore.isLoading;
  isProductsError = this.inventoryStore.isError;
  productsError = computed(() => this.inventoryStore.error()?.message ?? null);
  canRetryProducts = computed(() => this.inventoryStore.error()?.retryable ?? false);

  readonly editTrigger = signal<HTMLButtonElement | null>(null);
  isModalOpen = signal(false);
  activeField = signal<ProfileImageField | null>(null);
  isSaving = signal(false);
  imageSaveError = signal<TranslationKey | null>(null);
  metadataSaveError = signal<TranslationKey | null>(null);
  sidebarSaveError = signal<TranslationKey | null>(null);

  isSidebarModalOpen = signal(false);
  isMetadataModalOpen = signal(false);

  metadataData = computed(() => ({
    businessName: this.sellerName(),
    description: this.sellerDescription(),
    offersRepairs: this.vendorProfile()?.offersRepairs ?? false,
    repairScope: this.vendorProfile()?.repairScope ?? '',
    repairDetails: this.vendorProfile()?.repairDetails ?? '',
    repairsExternalProducts: this.vendorProfile()?.repairsExternalProducts ?? false,
  }));

  sidebarData = computed(() => ({
    aboutMe: this.aboutText(),
    businessHours: this.businessHours(),
    socialLinks: this.socialLinks()
  }));

  ngOnInit(): void {
    this.loadData();
  }

  private loadData(): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId) return;

    this.userService.loadVendorProfile(userId);
    this.inventoryStore.loadUserProducts();
  }

  changeProductPage(page: number): void {
    if (page < 1 || page > this.totalProductPages() || page === this.currentProductPage()) return;
    this.currentProductPage.set(page);
  }

  retryProducts(): void {
    if (!this.isProductsLoading() && this.canRetryProducts()) {
      this.inventoryStore.loadUserProducts();
    }
  }

  retryProfile(): void {
    const userId = this.auth.currentUser()?.id;
    if (userId && !this.userService.isVendorProfileLoading()) {
      this.userService.loadVendorProfile(userId);
    }
  }

  openEditModal(type: 'cover' | 'avatar', trigger: HTMLButtonElement | null = null): void {
    this.editTrigger.set(trigger);
    this.imageSaveError.set(null);
    this.activeField.set(type === 'cover' ? 'coverImage' : 'logoUrl');
    this.isModalOpen.set(true);
  }

  openMetadataModal(trigger: HTMLButtonElement | null = null): void {
    this.editTrigger.set(trigger);
    this.metadataSaveError.set(null);
    this.isMetadataModalOpen.set(true);
  }

  openSidebarModal(trigger: HTMLButtonElement | null = null): void {
    this.editTrigger.set(trigger);
    this.sidebarSaveError.set(null);
    this.isSidebarModalOpen.set(true);
  }

  async onSaveImage(file: File): Promise<void> {
    const field = this.activeField();
    if (!field || !this.auth.currentUser()?.id || this.isSaving()) return;

    this.isSaving.set(true);
    this.imageSaveError.set(null);
    try {
      const result = await this.profileImages.save(field, file);
      if (result.saved) {
        this.isModalOpen.set(false);
      } else {
        this.imageSaveError.set(result.message);
      }
    } finally {
      this.isSaving.set(false);
    }
  }

  async onSaveSidebarInfo(data: SidebarFormData): Promise<void> {
    if (this.isSaving()) return;

    this.isSaving.set(true);
    this.sidebarSaveError.set(null);
    const payload = { vendorProfile: data };
    try {
      await firstValueFrom(this.userService.updateProfile(payload));
      this.isSidebarModalOpen.set(false);
    } catch (error) {
      this.logger.error('Failed to update sidebar info', error, 'SellerProfile');
      this.sidebarSaveError.set(getErrorMessage(
        error,
        'errors.weCouldNotSaveTheInformationYourChangesAre',
      ));
    } finally {
      this.isSaving.set(false);
    }
  }

  async onSaveMetadata(data: ProfileMetadataFormData): Promise<void> {
    if (this.isSaving()) return;

    this.isSaving.set(true);
    this.metadataSaveError.set(null);
    try {
      await firstValueFrom(this.userService.updateProfile({ vendorProfile: data }));
      this.isMetadataModalOpen.set(false);
    } catch (error) {
      this.logger.error('Failed to update profile metadata', error, 'SellerProfile');
      this.metadataSaveError.set(getErrorMessage(
        error,
        {
          fallbackMessage: 'errors.weCouldNotSaveTheProfileYourChangesAre',
          codeMessages: {
            VENDOR_REPAIR_SCOPE_REQUIRED: 'seller.repairScopeRequired',
            VENDOR_PROFILE_FORBIDDEN: 'seller.repairProfileForbidden',
          },
        },
      ));
    } finally {
      this.isSaving.set(false);
    }
  }

}
