import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { findProductModel } from '@core/models/product/product-model';
import { resolveProductPrice } from '@core/models/product/product-price';
import { productPreviewImage } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import type { RoomProductItem } from '../models/room-furniture';
import type { ProductSummary } from '@core/models/product/product-summary';
import { ProductService } from '@core/services/product/product';
import type { CatalogModelStatus } from '../models/room-furniture';

@Injectable()
export class RoomCatalogModels {
  private readonly products = inject(ProductService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resolved = new Map<string, string | null>();
  private readonly sellers = new Map<string, string>();
  private readonly market = inject(MarketService);
  private readonly productsById = new Map<string, RoomProductItem>();

  async projectProduct(id: string): Promise<RoomProductItem> {
    await this.resolve(id);
    const product = this.productsById.get(id);
    if (!product) throw new Error('Product model unavailable');
    return product;
  }

  sellerId(productId: string): string | undefined {
    return this.sellers.get(productId);
  }
  private readonly inFlight = new Map<string, Promise<string | null>>();
  private readonly statusMap = signal<Readonly<Record<string, CatalogModelStatus>>>({});

  status(productId: string): CatalogModelStatus {
    return this.statusMap()[productId] ?? 'checking';
  }

  inspect(products: readonly ProductSummary[]): void {
    for (const product of products) {
      if (this.resolved.has(product.id) || this.inFlight.has(product.id)) continue;
      void this.fetchModelUrl(product.id).catch(() => {
        // Leave unresolved on transient network errors so explicit selection can retry.
      });
    }
  }

  resolve(productId: string): Promise<string | null> {
    if (this.resolved.has(productId)) {
      return Promise.resolve(this.resolved.get(productId) ?? null);
    }
    return this.fetchModelUrl(productId);
  }

  private fetchModelUrl(productId: string): Promise<string | null> {
    const existing = this.inFlight.get(productId);
    if (existing) return existing;

    this.setStatus(productId, 'checking');
    const request = firstValueFrom(
      this.products
        .getProductById(productId, { errorFeedback: 'none' })
        .pipe(takeUntilDestroyed(this.destroyRef)),
    )
      .then((detail) => {
        const rawUrl = findProductModel(detail.assets, 'gltf')?.url;
        const glbUrl = rawUrl && /^https?:\/\//.test(rawUrl) ? rawUrl : null;
        if (glbUrl) {
          const price = resolveProductPrice(detail, this.market.selectedMarket().code);
          this.productsById.set(productId, {
            id: productId, title: detail.title, price: price.amount, currencyCode: price.currencyCode,
            primaryImage: productPreviewImage(detail), modelUrl: glbUrl,
          });
        }
        this.resolved.set(productId, glbUrl);
        this.sellers.set(productId, detail.sellerId);
        this.inFlight.delete(productId);
        this.setStatus(productId, glbUrl ? 'available' : 'unavailable');
        return glbUrl;
      })
      .catch((error) => {
        this.inFlight.delete(productId);
        this.clearStatus(productId);
        throw error;
      });

    this.inFlight.set(productId, request);
    return request;
  }

  private setStatus(productId: string, status: CatalogModelStatus): void {
    if (this.destroyRef.destroyed) return;
    this.statusMap.update((current) =>
      current[productId] === status ? current : { ...current, [productId]: status },
    );
  }

  private clearStatus(productId: string): void {
    if (this.destroyRef.destroyed) return;
    this.statusMap.update((current) => {
      if (!(productId in current)) return current;
      const next = { ...current };
      delete next[productId];
      return next;
    });
  }
}
