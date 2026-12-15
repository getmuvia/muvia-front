import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, PLATFORM_ID, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, Meta } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import type { ProductSummary } from '@core/models/product/product-summary';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { ArItem } from '@features/ar-space/ar-item';
import { ArCatalog } from '@features/ar-space/catalog/ar-catalog';
import { LabModels } from '@features/quick-look-lab/lab-models';
import type { Trial } from '@features/quick-look-lab/trials';
import {
  type AppClipModelEntry,
  buildAppClipInvocationUrl,
  buildNativeViewerUrl,
  buildSmartAppBannerContent,
  MAX_APP_CLIP_ITEMS,
} from './app-clip-url';

type ClipItem = ArItem & AppClipModelEntry;

const SMART_BANNER_META = 'apple-itunes-app';

@Component({
  selector: 'app-ar-app-clip',
  imports: [ArCatalog, TranslatePipe],
  templateUrl: './ar-app-clip.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArAppClip {
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly models = inject(LabModels);

  readonly trial = input.required<Trial>();
  readonly maxItems = MAX_APP_CLIP_ITEMS;
  readonly catalog = signal(false);
  readonly items = signal<readonly ClipItem[]>([]);
  readonly pendingId = signal<string | null>(null);
  readonly message = signal<TranslationKey | null>(null);
  readonly copied = signal(false);

  private readonly payload = computed(() => ({
    catalog: this.catalog(),
    items: this.items(),
    returnUrl: isPlatformBrowser(this.platformId) ? this.document.location?.href ?? null : null,
  }));

  readonly nativeUrl = computed(() => buildNativeViewerUrl(this.payload()));
  readonly trustedNativeHref = computed(() => {
    const url = this.nativeUrl();
    return url ? this.sanitizer.bypassSecurityTrustUrl(url) : null;
  });
  readonly invocationUrl = computed(() => buildAppClipInvocationUrl(
    this.payload(),
    isPlatformBrowser(this.platformId) ? this.document.location : null,
  ));

  constructor() {
    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const url = this.invocationUrl();
      if (!url) {
        this.meta.removeTag(`name="${SMART_BANNER_META}"`);
        return;
      }
      this.meta.updateTag({ name: SMART_BANNER_META, content: buildSmartAppBannerContent(url) });
    });

    this.destroyRef.onDestroy(() => {
      if (isPlatformBrowser(this.platformId)) {
        this.meta.removeTag(`name="${SMART_BANNER_META}"`);
      }
    });
  }

  setCatalog(enabled: boolean): void {
    this.message.set(null);
    this.copied.set(false);
    this.catalog.set(enabled);
  }

  async add(product: ProductSummary): Promise<void> {
    const current = this.items();
    if (
      this.pendingId() ||
      current.length >= this.maxItems ||
      current.some(item => item.id === product.id)
    ) {
      return;
    }
    this.message.set(null);
    this.copied.set(false);
    this.pendingId.set(product.id);
    try {
      const resolved = await firstValueFrom(
        this.models.resolve(product).pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (this.destroyRef.destroyed) return;
      if (resolved) this.items.update(list => [...list, resolved]);
      else this.message.set('arLab.missing');
    } catch {
      this.message.set('arSpace.productError');
    } finally {
      this.pendingId.set(null);
    }
  }

  remove(id: string): void {
    this.message.set(null);
    this.copied.set(false);
    this.items.update(list => list.filter(item => item.id !== id));
  }

  async copyInvocationUrl(): Promise<void> {
    const url = this.invocationUrl();
    if (!url || !isPlatformBrowser(this.platformId)) return;
    try {
      await navigator.clipboard?.writeText(url);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
