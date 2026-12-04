import { Injectable, effect, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { PRIMARY_OUTLET, TitleStrategy, type RouterStateSnapshot } from '@angular/router';
import type { Product } from '@core/models/product/product';
import { I18nService, type TranslationKey } from './i18n';

interface PageMetadata {
  title: TranslationKey;
  description: TranslationKey;
  product?: true;
}

export function pageMetadata(title: TranslationKey, description: TranslationKey): PageMetadata {
  return { title, description };
}

type ProductMetadata = Pick<Product, 'id' | 'title' | 'description'>;

@Injectable({ providedIn: 'root' })
export class RouteMetadata extends TitleStrategy {
  private readonly i18n = inject(I18nService);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly activePage = signal<{ metadata?: PageMetadata; productId?: string }>({});
  private readonly product = signal<ProductMetadata | null>(null);

  constructor() {
    super();
    effect(() => {
      const { metadata, productId } = this.activePage();
      const candidate = this.product();
      const product = productId && candidate?.id.toLowerCase() === productId ? candidate : null;
      const title = product?.title || (metadata && this.i18n.t(metadata.title));
      const description = product?.description?.trim()
        ? product.description
        : this.i18n.t(metadata?.description ?? 'app.description');

      this.title.setTitle(title
        ? this.i18n.t('app.metadata.pageTitle', { title })
        : this.i18n.t('app.title'));
      this.meta.updateTag({ name: 'description', content: description });
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    let route = snapshot.root.children.find(node => node.outlet === PRIMARY_OUTLET);
    let metadata: PageMetadata | undefined;
    let productId: string | undefined;

    while (route) {
      const page = route.routeConfig?.data?.['metadata'] as PageMetadata | undefined;
      if (page) {
        metadata = page;
        productId = page.product ? route.paramMap.get('id')?.toLowerCase() : undefined;
      }
      route = route.children.find(node => node.outlet === PRIMARY_OUTLET);
    }

    this.activePage.set({ metadata, productId });
  }

  setProduct(product: ProductMetadata | null): void {
    this.product.set(product);
  }
}
