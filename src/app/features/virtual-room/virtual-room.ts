import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { formatDimensionCm } from '@core/models/product/product-dimension-filter';
import type { ProductSummary } from '@core/models/product/product-summary';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { RoomCatalog, VIRTUAL_ROOM_PRODUCT_MIME } from './components/room-catalog';
import { RoomDimensionOverlay } from './components/room-dimension-overlay';
import { RoomSettings } from './components/room-settings';
import { RoomViewerControls, type HoldMoveEvent } from './components/room-viewer-controls';
import type { MoveDirection } from './engine/room-first-person';
import { projectRoomMeasurements, type ProjectedMeasurement } from './engine/room-measurements';
import {
  attachRoomViewport,
  type NormalizedDropPoint,
  type RoomFrameSnapshot,
} from './engine/room-viewport';
import { EMPTY_ROOM, type DragMode, type Room, type ViewMode, type Wall } from './models/room';
import type { PlacedFurniture, RoomProductItem } from './models/room-furniture';
import { RoomCatalogModels } from './services/room-catalog-models';

const STEP_DISTANCE = 0.45;

@Component({
  selector: 'app-virtual-room',
  imports: [
    RoomCatalog,
    RoomDimensionOverlay,
    RoomSettings,
    RoomViewerControls,
    TranslatePipe,
  ],
  providers: [RoomCatalogModels],
  templateUrl: './virtual-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:fullscreenchange)': 'syncFullscreen()',
    '(document:keydown.escape)': 'exitFallbackFullscreen()',
  },
})
export class VirtualRoom {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly catalogModels = inject(RoomCatalogModels);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('viewport');
  private readonly viewport = signal<ReturnType<typeof attachRoomViewport> | null>(null);
  private readonly lastFrame = signal<RoomFrameSnapshot | null>(null);
  private readonly nativeFullscreen = signal(false);
  private readonly fallbackFullscreen = signal(false);
  private readonly draggedProduct = signal<ProductSummary | null>(null);
  private resetCameraOnNextUpdate = false;
  private nextInstanceNumber = 0;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly activeTab = signal<'room' | 'catalog'>('room');
  protected readonly room = signal<Room>(EMPTY_ROOM);
  protected readonly placedFurniture = signal<readonly PlacedFurniture[]>([]);
  protected readonly loadingProductId = signal<string | null>(null);
  protected readonly catalogError = signal<TranslationKey | null>(null);
  protected readonly dropActive = signal(false);
  protected readonly viewMode = signal<ViewMode>('perspective');
  protected readonly dragMode = signal<DragMode>('orbit');
  protected readonly showDimensions = signal(false);
  protected readonly isFullscreen = computed(
    () => this.nativeFullscreen() || this.fallbackFullscreen(),
  );

  protected readonly area = computed(() => {
    const { width, depth } = this.room();
    return new Intl.NumberFormat(this.i18n.language(), { maximumFractionDigits: 2 }).format(
      width * depth,
    );
  });

  protected readonly measurements = computed(() => {
    const { width, depth, height } = this.room();
    const cm = (value: number) => formatDimensionCm(value * 100, this.i18n.language());
    return [
      { label: 'common.width', cm: cm(width) },
      { label: 'catalog.depth', cm: cm(depth) },
      { label: 'common.height', cm: cm(height) },
    ] as const;
  });

  protected readonly projectedMeasurements = computed((): readonly ProjectedMeasurement[] => {
    if (!this.showDimensions() || this.state() !== 'ready') return [];
    const snapshot = this.lastFrame();
    if (!snapshot) return [];
    const language = this.i18n.language();
    return projectRoomMeasurements(
      this.room(),
      snapshot.camera,
      snapshot.mode,
      snapshot.visibleWalls,
      snapshot.width,
      snapshot.height,
      {
        width: this.i18n.t('common.width'),
        depth: this.i18n.t('catalog.depth'),
        height: this.i18n.t('common.height'),
        door: this.i18n.t('virtualRoom.door'),
        window: this.i18n.t('virtualRoom.window'),
        formatCm: (cm) => formatDimensionCm(cm, language),
      },
    );
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;

      try {
        const viewport = attachRoomViewport(canvas, {
          onState: (nextState) => this.state.set(nextState),
          onFrame: (snapshot) => this.lastFrame.set(snapshot),
        });
        viewport.setMode(untracked(() => this.viewMode()));
        viewport.setDragMode(untracked(() => this.dragMode()));
        this.viewport.set(viewport);
        void this.restorePlacedFurniture(viewport);
        onCleanup(() => {
          this.viewport.set(null);
          this.lastFrame.set(null);
          viewport.dispose();
        });
      } catch {
        this.state.set('error');
      }
    });

    afterRenderEffect(() => {
      const activeViewport = this.viewport();
      const nextRoom = this.room();
      if (!activeViewport) return;
      const resetCamera = this.resetCameraOnNextUpdate;
      this.resetCameraOnNextUpdate = false;
      activeViewport.update(nextRoom, resetCamera);
      const existing = untracked(() => this.placedFurniture());
      if (existing.length) {
        const clamped = activeViewport.clampFurniture(nextRoom, existing);
        this.placedFurniture.set(clamped);
      }
    });
  }

  protected setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
    this.viewport()?.setMode(mode);
  }

  protected setDragMode(mode: DragMode): void {
    this.dragMode.set(mode);
    this.viewport()?.setDragMode(mode);
  }

  protected zoom(direction: 1 | -1): void {
    this.viewport()?.zoom(direction);
  }

  protected resetView(): void {
    this.viewport()?.resetView();
  }

  protected focusWall(wall: Wall): void {
    this.viewport()?.focusWall(wall);
  }

  protected onTemplateApplied(): void {
    this.resetCameraOnNextUpdate = true;
    this.viewport()?.clearFurniture();
    this.placedFurniture.set([]);
    this.catalogError.set(null);
  }

  protected toggleDimensions(): void {
    const next = !this.showDimensions();
    this.showDimensions.set(next);
    if (next) this.viewport()?.refreshFrame();
  }

  protected stepMove(direction: MoveDirection): void {
    const forward =
      direction === 'forward' ? STEP_DISTANCE : direction === 'backward' ? -STEP_DISTANCE : 0;
    const strafe =
      direction === 'right' ? STEP_DISTANCE : direction === 'left' ? -STEP_DISTANCE : 0;
    this.viewport()?.moveFirstPerson(forward, strafe);
  }

  protected holdMove({ direction, active }: HoldMoveEvent): void {
    this.viewport()?.holdFirstPerson(direction, active);
  }

  protected setDraggedProduct(product: ProductSummary | null): void {
    this.draggedProduct.set(product);
    if (!product) this.dropActive.set(false);
  }

  protected async addCatalogProduct(
    summary: ProductSummary,
    drop?: NormalizedDropPoint,
  ): Promise<void> {
    if (this.loadingProductId() || !this.viewport()) return;
    this.loadingProductId.set(summary.id);
    this.catalogError.set(null);
    try {
      const modelUrl = await this.catalogModels.resolve(summary.id);
      if (this.destroyRef.destroyed) return;
      if (!modelUrl) {
        this.catalogError.set('arSpace.noModel');
        return;
      }
      await this.placeRoomItem(
        {
          id: summary.id,
          title: summary.title,
          price: summary.price,
          currencyCode: summary.currencyCode,
          primaryImage: summary.primaryImage,
          modelUrl,
        },
        drop,
      );
    } catch {
      if (!this.destroyRef.destroyed) this.catalogError.set('virtualRoom.modelLoadError');
    } finally {
      if (!this.destroyRef.destroyed) this.loadingProductId.set(null);
    }
  }

  protected async addExistingProduct(item: RoomProductItem): Promise<void> {
    if (this.loadingProductId() || !this.viewport()) return;
    this.loadingProductId.set(item.id);
    this.catalogError.set(null);
    try {
      await this.placeRoomItem(item);
    } catch {
      if (!this.destroyRef.destroyed) this.catalogError.set('virtualRoom.modelLoadError');
    } finally {
      if (!this.destroyRef.destroyed) this.loadingProductId.set(null);
    }
  }

  protected removeFurnitureInstance(instanceId: string): void {
    this.catalogError.set(null);
    this.viewport()?.removeFurniture(instanceId);
    this.placedFurniture.update((items) =>
      items.filter((item) => item.instanceId !== instanceId),
    );
  }

  protected onViewportDragOver(event: DragEvent): void {
    const hasProduct =
      Boolean(this.draggedProduct()) ||
      Boolean(event.dataTransfer?.types.includes(VIRTUAL_ROOM_PRODUCT_MIME));
    if (!hasProduct || this.state() !== 'ready') return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.dropActive.set(true);
  }

  protected onViewportDragLeave(): void {
    this.dropActive.set(false);
  }

  protected onViewportDrop(event: DragEvent): void {
    event.preventDefault();
    this.dropActive.set(false);
    const product = this.extractDroppedProduct(event);
    this.draggedProduct.set(null);
    if (!product) return;

    const canvas = this.canvas()?.nativeElement;
    const rect = canvas?.getBoundingClientRect();
    const drop =
      rect && rect.width > 0 && rect.height > 0
        ? {
            ndcX: ((event.clientX - rect.left) / rect.width) * 2 - 1,
            ndcY: -((event.clientY - rect.top) / rect.height) * 2 + 1,
          }
        : undefined;
    void this.addCatalogProduct(product, drop);
  }

  protected async toggleFullscreen(): Promise<void> {
    const stage = this.stage()?.nativeElement;
    if (!stage) return;

    if (this.isFullscreen()) {
      if (this.document.fullscreenElement && typeof this.document.exitFullscreen === 'function') {
        try {
          await this.document.exitFullscreen();
        } catch {
          this.nativeFullscreen.set(false);
        }
      }
      this.fallbackFullscreen.set(false);
      return;
    }

    if (typeof stage.requestFullscreen === 'function') {
      try {
        await stage.requestFullscreen();
        this.nativeFullscreen.set(this.document.fullscreenElement === stage);
        if (!this.nativeFullscreen()) this.fallbackFullscreen.set(true);
        return;
      } catch {
        this.fallbackFullscreen.set(true);
        return;
      }
    }
    this.fallbackFullscreen.set(true);
  }

  protected syncFullscreen(): void {
    const stage = this.stage()?.nativeElement;
    this.nativeFullscreen.set(Boolean(stage && this.document.fullscreenElement === stage));
  }

  protected exitFallbackFullscreen(): void {
    if (this.fallbackFullscreen()) this.fallbackFullscreen.set(false);
  }

  private async placeRoomItem(item: RoomProductItem, drop?: NormalizedDropPoint): Promise<void> {
    const activeViewport = this.viewport();
    if (!activeViewport) return;
    const instanceId = `${item.id}-${++this.nextInstanceNumber}`;
    const placed = await activeViewport.placeFurniture(
      instanceId,
      item,
      this.room(),
      this.placedFurniture(),
      drop,
    );
    if (this.destroyRef.destroyed) return;
    this.placedFurniture.update((items) => [...items, placed]);
  }

  private async restorePlacedFurniture(
    activeViewport: ReturnType<typeof attachRoomViewport>,
  ): Promise<void> {
    const existing = untracked(() => this.placedFurniture());
    if (!existing.length) return;
    const currentRoom = untracked(() => this.room());
    const restored: PlacedFurniture[] = [];
    for (const item of existing) {
      try {
        const placed = await activeViewport.placeFurniture(
          item.instanceId,
          item.product,
          currentRoom,
          restored,
        );
        restored.push(placed);
      } catch {
        // Skip models that fail on context recovery.
      }
    }
  }

  private extractDroppedProduct(event: DragEvent): ProductSummary | null {
    const tracked = this.draggedProduct();
    if (tracked) return tracked;
    const payload = event.dataTransfer?.getData(VIRTUAL_ROOM_PRODUCT_MIME);
    if (!payload) return null;
    try {
      return JSON.parse(payload) as ProductSummary;
    } catch {
      return null;
    }
  }
}
