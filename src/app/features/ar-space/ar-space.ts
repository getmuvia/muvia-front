import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { findProductModel } from '@core/models/product/product-model';
import type { ProductSummary } from '@core/models/product/product-summary';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { ProductService } from '@core/services/product/product';
import type { ArItem } from './ar-item';
import { detectArPlatform, type ArPlatform } from './ar-platform';
import { CameraRoom } from './camera-room/camera-room';
import { ArCatalog } from './catalog/ar-catalog';
import { QuickLook } from './quick-look/quick-look';
import { ArRoom } from './webxr/ar-room';
import { RoomControls } from './webxr/room-controls';

@Component({
  selector: 'app-ar-space',
  imports: [ArCatalog, QuickLook, CameraRoom, RoomControls, NgTemplateOutlet, TranslatePipe],
  providers: [ArRoom],
  templateUrl: './ar-space.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArSpace {
  private readonly products = inject(ProductService);
  private readonly destroyRef = inject(DestroyRef);
  readonly room = inject(ArRoom);
  readonly platform = signal<ArPlatform | null>(null);
  readonly items = signal<readonly ArItem[]>([]);
  readonly pendingId = signal<string | null>(null);
  readonly message = signal<TranslationKey | null>(null);
  readonly picking = signal(false);

  constructor() {
    afterNextRender(async () => this.platform.set(await detectArPlatform()));
  }

  async add(product: ProductSummary): Promise<void> {
    if (this.pendingId() || this.items().some((item) => item.id === product.id)) return;
    this.pendingId.set(product.id);
    this.message.set(null);
    try {
      const detail = await firstValueFrom(
        this.products.getProductById(product.id, { errorFeedback: 'local' }).pipe(
          takeUntilDestroyed(this.destroyRef),
        ),
      );
      if (this.destroyRef.destroyed) return;
      const glb = findProductModel(detail.assets, 'gltf')?.url;
      const usdz = this.platform() === 'quick-look' ? findProductModel(detail.assets, 'usdz')?.url : undefined;
      const modelUrl = glb && /^https?:\/\//.test(glb) ? glb : undefined;
      const quickLookUrl = usdz && /^https?:\/\//.test(usdz) ? usdz : undefined;
      if (!modelUrl && !quickLookUrl) {
        this.message.set('arSpace.noModel');
        return;
      }
      if (this.items().length && (!modelUrl || this.items().some((item) => !item.modelUrl))) {
        this.message.set('arSpace.needsGlb');
        return;
      }
      const { id, title, primaryImage } = product;
      const item = { id, title, primaryImage, modelUrl, quickLookUrl };
      this.items.update((items) => [...items, item]);
      this.picking.set(false);
      if (this.room.active()) void this.room.select(item);
    } catch {
      this.message.set('arSpace.productError');
    } finally {
      this.pendingId.set(null);
    }
  }

  remove(id: string): void {
    this.message.set(null);
    this.items.update((items) => items.filter((item) => item.id !== id));
    if (this.room.active()) {
      this.room.remove(id, this.items());
      if (!this.items().length) this.picking.set(true);
    }
  }

  open(overlay: HTMLElement, surface: HTMLElement): void {
    const first = this.items()[0];
    if (!first || this.pendingId()) return;
    this.picking.set(false);
    this.message.set(null);
    void this.room.start(overlay, first, surface);
  }
}
