import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  output,
  PLATFORM_ID,
  signal,
  viewChild,
  OnDestroy,
} from '@angular/core';
import type { ProductAsset, ProductDimensions } from '@core/models/product/product';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { LoggerService } from '@core/services/logger/logger';
import { MarketService } from '@core/services/market/market';
import { normalizePublishedDimensions } from '@core/models/product/product-dimensions';
import { modelDimensionHotspots, type ModelViewerElement } from './model-dimension-hotspots';

// The viewer library caches failures by URL even after the dialog closes.
const MODEL_RETRY_VERSIONS = new InjectionToken('Product model retry versions', {
  factory: () => new Map<string, number>(),
});

@Component({
  selector: 'app-product-model-viewer',
  imports: [TranslatePipe],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './product-model-viewer.html',
  styleUrl: './product-model-viewer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:visibilitychange)': 'onDocumentVisibilityChange()',
  },
})
export class ProductModelViewer implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly logger = inject(LoggerService);
  private readonly retryVersions = inject(MODEL_RETRY_VERSIONS);
  private readonly market = inject(MarketService);
  private readonly dimensionNumberFormat = computed(
    () => new Intl.NumberFormat(this.market.locale(), { maximumFractionDigits: 6 }),
  );
  private modelViewerImport: Promise<unknown> | null = null;
  private dimensionFrame: number | null = null;

  readonly glbAsset = input.required<ProductAsset>();
  private readonly retryVersion = linkedSignal(() => this.retryVersions.get(this.glbAsset().url) ?? 0);
  readonly modelSource = computed(() => {
    const url = this.glbAsset().url;
    const version = this.retryVersion();
    // Fragments distinguish viewer cache entries without changing the signed HTTP request.
    return version ? `${url}${url.includes('#') ? '&' : '#'}retry=${version}` : url;
  });
  readonly usdzAsset = input<ProductAsset | null>(null);
  readonly dimensions = input<ProductDimensions | null>(null);
  readonly title = input.required<string>();
  readonly startInAr = input(false);
  readonly close = output<void>();
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly modelViewer = viewChild<ElementRef<ModelViewerElement>>('modelViewer');
  readonly dimensionLines = viewChild<ElementRef<SVGSVGElement>>('dimensionLines');
  readonly modelViewerLoaded = signal(false);
  readonly modelReady = signal(false);
  readonly viewerError = signal(false);
  readonly showDimensions = signal(false);
  readonly isArPresenting = signal(false);
  readonly hasProductDimensions = computed(
    () => normalizePublishedDimensions(this.dimensions()) !== null,
  );
  private arRequested = false;

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      void this.loadModelViewer();
    });
    afterRenderEffect({
      read: onCleanup => {
        const viewer = this.modelViewer()?.nativeElement;
        if (!viewer || !this.showDimensions() || typeof ResizeObserver === 'undefined') return;

        const observer = new ResizeObserver(() => this.scheduleDimensionLines());
        observer.observe(viewer);
        onCleanup(() => observer.disconnect());
      },
    });
  }

  closeModel3dViewer(event?: Event): void {
    event?.preventDefault();
    this.cancelDimensionFrame();
    this.dialog().nativeElement.close();
    this.close.emit();
  }

  retryViewer(): void {
    this.arRequested = false;
    void this.loadModelViewer();
  }

  onModelError(): void {
    const url = this.glbAsset().url;
    const nextVersion = this.retryVersion() + 1;
    this.retryVersions.set(url, nextVersion);
    this.retryVersion.set(nextVersion);
    this.modelReady.set(false);
    this.showDimensions.set(false);
    this.isArPresenting.set(false);
    this.viewerError.set(true);
    this.cancelDimensionFrame();
  }

  async activateAr(): Promise<void> {
    try {
      await this.modelViewer()?.nativeElement.activateAR?.();
    } catch (error) {
      this.logger.error('Could not activate product AR', error, 'ProductModelViewer');
    }
  }

  onModelLoaded(): void {
    this.modelReady.set(true);
    if (this.startInAr() && !this.arRequested) {
      this.arRequested = true;
      void this.activateAr();
    }
    if (!this.hasProductDimensions()) return;

    this.positionDimensionHotspots();
    this.scheduleDimensionLines();
  }

  toggleDimensions(): void {
    const shouldShow = !this.showDimensions();
    this.showDimensions.set(shouldShow);

    if (!shouldShow) {
      this.cancelDimensionFrame();
      return;
    }

    this.positionDimensionHotspots();
    this.scheduleDimensionLines();
  }

  onCameraChange(): void {
    this.scheduleDimensionLines();
  }

  onArStatus(event: Event): void {
    const status = (event as CustomEvent<{ status?: string }>).detail?.status;
    const isPresenting = status === 'session-started';
    this.isArPresenting.set(isPresenting);

    if (isPresenting) {
      this.cancelDimensionFrame();
    } else {
      this.scheduleDimensionLines();
    }
  }

  onDocumentVisibilityChange(): void {
    if (this.document.hidden) {
      this.cancelDimensionFrame();
    } else {
      this.scheduleDimensionLines();
    }
  }

  ngOnDestroy(): void {
    this.cancelDimensionFrame();
    const dialog = this.dialog().nativeElement;
    if (dialog.open) dialog.close();
  }

  formatDimension(value: number): string {
    const unit = this.dimensions()?.unit ?? '';
    return `${this.dimensionNumberFormat().format(Number(value))} ${unit}`.trim();
  }

  private loadModelViewer(): Promise<unknown> {
    if (!isPlatformBrowser(this.platformId)) return Promise.resolve();

    this.viewerError.set(false);
    this.modelViewerImport ??= import('@google/model-viewer')
      .then((module) => {
        if (!this.destroyRef.destroyed) this.modelViewerLoaded.set(true);
        return module;
      })
      .catch((error) => {
        this.modelViewerImport = null;
        if (!this.destroyRef.destroyed) this.viewerError.set(true);
        this.logger.error('Could not load product model viewer', error, 'ProductModelViewer');
        return null;
      });

    return this.modelViewerImport;
  }

  private positionDimensionHotspots(): void {
    const viewer = this.modelViewer()?.nativeElement;
    const size = viewer?.getDimensions?.();
    const center = viewer?.getBoundingBoxCenter?.();
    const dimensions = this.dimensions();
    if (!viewer?.updateHotspot || !size || !center || !dimensions) return;
    for (const hotspot of modelDimensionHotspots(size, center, dimensions)) {
      viewer.updateHotspot(hotspot);
    }
  }

  private scheduleDimensionLines(): void {
    if (this.dimensionFrame !== null || !this.canRenderDimensionLines()) return;

    this.dimensionFrame = requestAnimationFrame(() => {
      this.dimensionFrame = null;
      if (this.canRenderDimensionLines()) this.renderDimensionLines();
    });
  }

  private cancelDimensionFrame(): void {
    if (this.dimensionFrame === null) return;

    cancelAnimationFrame(this.dimensionFrame);
    this.dimensionFrame = null;
  }

  private canRenderDimensionLines(): boolean {
    return (
      isPlatformBrowser(this.platformId) &&
      this.hasProductDimensions() &&
      this.showDimensions() &&
      !this.isArPresenting() &&
      !this.viewerError() &&
      !this.document.hidden &&
      this.dialog().nativeElement.open
    );
  }

  private renderDimensionLines(): void {
    const viewer = this.modelViewer()?.nativeElement;
    const svg = this.dimensionLines()?.nativeElement;
    if (!viewer?.queryHotspot || !svg) return;

    const lineDefinitions = [
      ['width', 'hotspot-width-start', 'hotspot-width-end'],
      ['height', 'hotspot-height-start', 'hotspot-height-end'],
      ['depth', 'hotspot-depth-start', 'hotspot-depth-end'],
    ] as const;

    for (const [lineName, startName, endName] of lineDefinitions) {
      const line = svg.querySelector<SVGLineElement>(`[data-dimension-line="${lineName}"]`);
      const start = viewer.queryHotspot(startName)?.canvasPosition;
      const end = viewer.queryHotspot(endName)?.canvasPosition;
      if (!line || !start || !end) continue;

      line.setAttribute('x1', `${start.x}`);
      line.setAttribute('y1', `${start.y}`);
      line.setAttribute('x2', `${end.x}`);
      line.setAttribute('y2', `${end.y}`);
    }
  }
}
