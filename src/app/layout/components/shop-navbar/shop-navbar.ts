import { Location, NgClass, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  isDevMode,
  OnInit,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink, Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '@core/auth/services/auth';
import { CountryNamePipe, TranslatePipe } from '@core/services/i18n/translation-pipes';
import { PRODUCT_SHARE_ACTION } from '@core/services/product/product-share-action';
import { ShopSearch } from '@features/shop/components/search/shop-search';
import { trials } from '@features/quick-look-lab/trials';
import { MarketService } from '@core/services/market/market';
import { StoreAvatar } from '@shared/components/store-avatar/store-avatar';
import { LanguageSelector } from '@shared/components/language-selector/language-selector';
import { I18nService } from '@core/services/i18n/i18n';


@Component({
  selector: 'app-shop-navbar',
  imports: [CountryNamePipe, TranslatePipe, RouterLink, NgClass, NgTemplateOutlet, ShopSearch, StoreAvatar, LanguageSelector],
  templateUrl: './shop-navbar.html',
  styleUrl: './shop-navbar.css',
  host: {
    '[class.product-detail-navbar]': 'isProductDetail()',
  },
})
export class ShopNavbar implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly shopSearch = viewChild(ShopSearch);
  readonly marketService = inject(MarketService);
  private readonly i18n = inject(I18nService);
  readonly languageCode = computed(() => this.i18n.language().toUpperCase());

  isAuthenticated = this.authService.isAuthenticated;
  currentUser = this.authService.currentUser;
  accountRoute = computed(() => this.authService.getPostAuthRoute());
  vendorLogoUrl = computed(() =>
    this.currentUser()?.vendorProfile?.logoUrl || ''
  );
  vendorDisplayName = computed(() =>
    this.currentUser()?.vendorProfile?.businessName
      || this.currentUser()?.email
      || this.i18n.t('common.myAccount')
  );

  readonly isProductDetail = signal(false);
  readonly productShare = inject(PRODUCT_SHARE_ACTION).asReadonly();
  isTransparent = signal(false);
  isOverlay = signal<boolean>(false);
  isSearchOpen = signal<boolean>(false);
  isMobileMenuOpen = signal<boolean>(false);
  isUserMenuOpen = signal<boolean>(false);
  isPreferencesOpen = signal(false);
  readonly arTrials = isDevMode() ? trials : [];
  readonly trialsOpen = signal(false);
  private readonly hasDismissiblePanel = computed(() =>
    this.isUserMenuOpen() || this.isPreferencesOpen() || this.isSearchOpen() || this.trialsOpen(),
  );

  constructor() {
    afterRenderEffect({
      write: onCleanup => {
        if (!this.hasDismissiblePanel()) return;

        const dismissOutside = (event: Event) => this.handleOutsideInteraction(event);
        const stopClick = this.renderer.listen('document', 'click', dismissOutside);
        const stopFocus = this.renderer.listen('document', 'focusin', dismissOutside);
        onCleanup(() => {
          stopClick();
          stopFocus();
        });
      },
    });
  }

  /** Keep search shortcuts and dismissible navigation available from the keyboard. */
  @HostListener('document:keydown', ['$event'])
  handleKeyboardShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
      event.preventDefault();
      this.openSearch();
    } else if (event.key === 'Escape') {
      if (this.trialsOpen()) {
        this.trialsOpen.set(false);
        this.elementRef.nativeElement.querySelector<HTMLButtonElement>('#ar-trials-trigger')?.focus();
      }
      if (this.isSearchOpen()) this.closeSearch();
      if (this.isPreferencesOpen()) {
        this.closePreferences();
        this.elementRef.nativeElement.querySelector<HTMLButtonElement>('#storefront-preferences-trigger')?.focus();
      }
      if (this.isUserMenuOpen()) {
        this.elementRef.nativeElement.querySelector<HTMLButtonElement>('#navbar-user-trigger')?.focus();
      }
      if (this.isMobileMenuOpen()) {
        this.elementRef.nativeElement.querySelector<HTMLButtonElement>('#navbar-mobile-trigger')?.focus();
      }
      this.closeUserMenu();
      this.closeMobileMenu();
    }
  }

  private handleOutsideInteraction(event: Event): void {
    const target = event.target;
    if (!(target instanceof Node)) return;

    const navbar = this.elementRef.nativeElement;
    if (this.trialsOpen() && !navbar.querySelector('#ar-trials')?.contains(target)) {
      this.trialsOpen.set(false);
    }
    if (this.isSearchOpen() && !navbar.contains(target)) this.closeSearch(false);
    if (this.isUserMenuOpen()) {
      const menu = navbar.querySelector('.user-menu');
      if (menu && !menu.contains(target)) this.closeUserMenu();
    }
    if (this.isPreferencesOpen()) {
      const preferences = navbar.querySelector('.storefront-preferences');
      if (preferences && !preferences.contains(target)) this.closePreferences();
    }
  }

  ngOnInit(): void {
    this.checkRoute();

    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.trialsOpen.set(false);
      this.closeUserMenu();
      this.closePreferences();
      this.closeMobileMenu();
      this.closeSearch(false);
      this.checkRoute();
    });
  }

  goBack(): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
    } else {
      void this.router.navigate(['/products']);
    }
  }

  openSearch(): void {
    this.closeUserMenu();
    this.closePreferences();
    this.closeMobileMenu();
    this.isSearchOpen.set(true);
    this.shopSearch()?.focusInput();
  }

  toggleSearch(): void {
    if (this.isSearchOpen()) this.closeSearch();
    else this.openSearch();
  }

  closeSearch(restoreFocus = true): void {
    this.isSearchOpen.set(false);
    if (restoreFocus) {
      this.elementRef.nativeElement.querySelector<HTMLButtonElement>('#navbar-search-trigger')?.focus();
    }
  }

  toggleMobileMenu(): void {
    this.closeSearch(false);
    this.closeUserMenu();
    this.closePreferences();
    this.isMobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen.set(false);
  }

  toggleUserMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.closeSearch(false);
    this.closePreferences();
    this.isUserMenuOpen.update(v => !v);
  }

  togglePreferences(): void {
    this.closeSearch(false);
    this.closeUserMenu();
    this.isPreferencesOpen.update(open => !open);
  }

  closePreferences(): void {
    this.isPreferencesOpen.set(false);
  }

  closeUserMenu(): void {
    this.isUserMenuOpen.set(false);
  }

  logout(): void {
    this.closeUserMenu();
    this.authService.logout();
  }

  private checkRoute(): void {
    let route = this.activatedRoute;
    while (route.firstChild) {
      route = route.firstChild;
    }

    const path = this.router.url.split(/[?#]/, 1)[0];
    const fallbackStyle = path === '/home'
      ? 'transparent'
      : path.startsWith('/auth/') ? 'overlay' : undefined;
    const style = route.snapshot.data['headerStyle'] ?? fallbackStyle;
    this.isTransparent.set(style === 'transparent');
    this.isOverlay.set(style === 'overlay');
    this.isProductDetail.set(style === 'product-detail');
  }
}
