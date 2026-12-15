import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input,
  linkedSignal, resource, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import type { ProductSummary } from '@core/models/product/product-summary';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { anchorsLayer } from '@features/ar-anchors/anchors';
import { componentsLayer } from '@features/ar-components/components';
import { configLayer } from '@features/ar-config/config';
import { directLayer } from '@features/ar-direct/direct';
import { focusLayer } from '@features/ar-focus/focus';
import { defaultLayout, layoutLayer } from '@features/ar-layout/layout';
import { LayoutEditor } from '@features/ar-layout/layout-editor';
import { libraryLayer } from '@features/ar-library/library';
import { positionsLayer } from '@features/ar-positions/positions';
import { ringsLayer } from '@features/ar-rings/rings';
import { selectLayer } from '@features/ar-select/select';
import { tapLayer } from '@features/ar-tap/tap';
import { detectArPlatform } from '@features/ar-space/ar-platform';
import { ArCatalog } from '@features/ar-space/catalog/ar-catalog';
import { demoModels } from './demo-models';
import { LabModels } from './lab-models';
import type { UsdTrial } from './trials';
import { packUsdz } from './usdz-package';

@Component({
  selector: 'app-quick-look-lab',
  imports: [ArCatalog, LayoutEditor, TranslatePipe],
  templateUrl: './quick-look-lab.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickLookLab {
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  readonly trial = input.required<UsdTrial>();
  readonly models = inject(LabModels);
  readonly quickLook = signal(false);
  readonly pendingId = signal<string | null>(null);
  readonly message = signal<TranslationKey | null>(null);
  readonly href = signal<string | null>(null);

  readonly separation = computed(() => this.models.catalog() ? 1.6 : 1);
  private readonly selectedPair = computed(() => {
    if (!this.models.catalog()) return null;
    const items = this.models.items();
    return items.length === 2 ? items : undefined;
  });
  readonly layout = linkedSignal({
    source: this.selectedPair,
    computation: () => defaultLayout(this.separation()),
  });

  // Fetch each pair once. Moving a marker only changes the USD layer.
  readonly pair = resource({
    params: this.selectedPair,
    loader: async ({ params, abortSignal }) => params ? this.models.load(params, abortSignal) : demoModels(),
  });
  readonly scene = resource({
    params: () => this.pair.hasValue()
      ? { models: this.pair.value(), layer: this.layer(this.separation()) }
      : undefined,
    loader: async ({ params }) => new Blob([packUsdz(params.layer, params.models)], {
      type: 'model/vnd.usdz+zip',
    }),
  });

  constructor() {
    afterNextRender(async () => this.quickLook.set(await detectArPlatform() === 'quick-look'));
    effect(onCleanup => {
      const blob = this.scene.hasValue() ? this.scene.value() : null;
      const url = blob ? URL.createObjectURL(blob) : null;
      this.href.set(url);
      if (url) onCleanup(() => URL.revokeObjectURL(url));
    });
  }

  retry(): void {
    if (this.pair.error()) this.pair.reload();
    else this.scene.reload();
  }

  setCatalog(enabled: boolean): void {
    this.message.set(null);
    this.models.catalog.set(enabled);
  }

  async add(product: ProductSummary): Promise<void> {
    const items = this.models.items();
    if (this.pendingId() || items.length >= 2 || items.some(item => item.id === product.id)) return;
    this.message.set(null);
    this.pendingId.set(product.id);
    try {
      const item = await firstValueFrom(
        this.models.resolve(product).pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (this.destroyRef.destroyed) return;
      if (item) this.models.items.update(current => [...current, item]);
      else this.message.set('arLab.missing');
    } catch {
      this.message.set('arSpace.productError');
    } finally {
      this.pendingId.set(null);
    }
  }

  remove(id: string): void {
    this.message.set(null);
    this.models.items.update(items => items.filter(item => item.id !== id));
  }

  private directionLabels() {
    return {
      direction: this.i18n.t('arLab.focusDirection'),
      left: this.i18n.t('arLab.focusLeft'),
      right: this.i18n.t('arLab.focusRight'),
      forward: this.i18n.t('arLab.forward'),
      back: this.i18n.t('arLab.back'),
    };
  }

  private layer(separation: number): string {
    const demo = !this.models.catalog();
    switch (this.trial().path) {
      case 'library': return libraryLayer();
      case 'anchors': return anchorsLayer(separation);
      case 'positions': return positionsLayer(separation, {
        center: this.i18n.t('arLab.center'),
        forward: this.i18n.t('arLab.forward'),
        back: this.i18n.t('arLab.back'),
      });
      case 'tap': return tapLayer(separation);
      case 'config': return configLayer(separation, {
        lateral: this.i18n.t('arLab.lateral'),
        depth: this.i18n.t('arLab.depth'),
        rotation: this.i18n.t('arLab.rotation'),
        visible: this.i18n.t('arLab.visible'),
        show: this.i18n.t('arLab.show'),
        hide: this.i18n.t('arLab.hide'),
        left: this.i18n.t('arLab.left'),
        right: this.i18n.t('arLab.right'),
        center: this.i18n.t('arLab.center'),
        forward: this.i18n.t('arLab.forward'),
        back: this.i18n.t('arLab.back'),
      });
      case 'layout': return layoutLayer(this.layout());
      case 'select': return selectLayer(separation, demo);
      case 'focus': return focusLayer(separation, demo, {
        ...this.directionLabels(),
        piece: this.i18n.t('arLab.focusPiece'),
      });
      case 'direct': return directLayer(separation, demo, {
        ...this.directionLabels(),
        turn: this.i18n.t('arLab.turn'),
      });
      case 'components': return componentsLayer(separation);
      case 'rings': return ringsLayer(demo);
    }
  }
}
