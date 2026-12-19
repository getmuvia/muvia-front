import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Vector3 } from 'three';
import { formatDimensionCm } from '@core/models/product/product-dimension-filter';
import type { ProductSummary } from '@core/models/product/product-summary';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { RoomDesigner } from './components/room-designer';
import { RoomBudget } from './components/room-budget';
import type { PlacedFurniture } from './models/room-furniture';
import { FurnitureControls } from './components/furniture-controls';
import { FurnitureHandles } from './components/furniture-handles';
import { RoomCatalog, VIRTUAL_ROOM_PRODUCT_MIME } from './components/room-catalog';
import { RoomDimensionOverlay } from './components/room-dimension-overlay';
import { RoomSettings } from './components/room-settings';
import { outlineArea } from './models/room-outline';
import { RoomProjects, type LoadedProject } from './components/room-projects';
import { RoomViewerControls, type HoldMoveEvent } from './components/room-viewer-controls';
import { FurnitureModels } from './engine/furniture-models';
import type { MoveDirection } from './engine/room-first-person';
import { projectRoomMeasurements, type ProjectedMeasurement } from './engine/room-measurements';
import {
  attachRoomViewport,
  type NormalizedDropPoint,
  type RoomFrameSnapshot,
} from './engine/room-viewport';
import { EMPTY_ROOM, type DragMode, type Room, type ViewMode, type Wall } from './models/room';
import type { RoomProductItem } from './models/room-furniture';
import { FurnitureEditor } from './services/furniture-editor';
import { RoomCatalogModels } from './services/room-catalog-models';

const STEP_DISTANCE = 0.45;

@Component({
  selector: 'app-virtual-room',
  imports: [
    RoomBudget,
    RoomDesigner,
    FurnitureControls,
    FurnitureHandles,
    RoomCatalog,
    RoomDimensionOverlay,
    RoomSettings,
    RoomProjects,
    RoomViewerControls,
    TranslatePipe,
  ],
  providers: [RoomCatalogModels, FurnitureEditor],
  templateUrl: './virtual-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:fullscreenchange)': 'syncFullscreen()',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class VirtualRoom {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly catalogModels = inject(RoomCatalogModels);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly projects = viewChild.required(RoomProjects);
  private readonly roomSettings = viewChild(RoomSettings);
  protected readonly captureRoom = (): string => {
    const viewport = this.viewport();
    if (!viewport || this.state() !== 'ready') throw new Error('Room unavailable');
    return viewport.capture();
  };
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('viewport');
  private readonly viewport = signal<ReturnType<typeof attachRoomViewport> | null>(null);
  protected readonly lastFrame = signal<RoomFrameSnapshot | null>(null);
  private readonly nativeFullscreen = signal(false);
  private readonly fallbackFullscreen = signal(false);
  private readonly draggedProduct = signal<ProductSummary | null>(null);
  private resetCameraOnNextUpdate = false;
  protected readonly models = new FurnitureModels();
  protected readonly preview = signal<readonly PlacedFurniture[] | null>(null);
  private roomRevision = 0;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly activeTab = signal<'room' | 'catalog' | 'design'>('room');
  protected readonly collapsed = signal(false);
  protected readonly tabs = [
    { id: 'room', icon: 'view_in_ar', label: 'virtualRoom.roomTab', short: 'virtualRoom.shortRoom' },
    { id: 'catalog', icon: 'chair', label: 'virtualRoom.catalogTab', short: 'virtualRoom.catalogTab' },
    { id: 'design', icon: 'auto_awesome', label: 'virtualRoom.aiTab', short: 'virtualRoom.shortAI' },
  ] as const;
  protected readonly room = signal<Room>(EMPTY_ROOM);
  protected readonly editor = inject(FurnitureEditor);
  protected readonly suggesting = linkedSignal({
    source: () => this.editor.selected()?.instanceId,
    computation: () => false,
  });
  private readonly candidates = computed(() => this.suggesting() ? this.editor.suggestions() : []);
  protected readonly markers = computed(() => {
    const frame = this.lastFrame();
    if (!frame || frame.mode !== 'top') return [];
    return this.candidates().map(({ x, z }) => {
      const point = new Vector3(x, 0, z).project(frame.camera);
      return { x, z, left: (point.x + 1) * frame.width / 2, top: (1 - point.y) * frame.height / 2 };
    });
  });
  protected readonly loadingProductId = signal<string | null>(null);
  protected readonly catalogError = signal<TranslationKey | null>(null);
  protected readonly dropActive = signal(false);
  protected readonly viewMode = signal<ViewMode>('perspective');
  protected readonly dragMode = signal<DragMode>('orbit');
  protected readonly showDimensions = signal(false);
  private readonly initialGuides = signal(true);
  protected readonly showGuides = computed(() => {
    const room = this.room();
    return this.initialGuides() && this.viewMode() === 'perspective' && !room.scanned &&
      !room.measuredWalls && !room.outline && !room.openings.length &&
      !this.editor.items().length && !this.preview();
  });
  protected readonly isFullscreen = computed(
    () => this.nativeFullscreen() || this.fallbackFullscreen(),
  );

  protected readonly area = computed(() => {
    const { width, depth, outline } = this.room();
    return new Intl.NumberFormat(this.i18n.language(), { maximumFractionDigits: 2 }).format(
      outline ? outlineArea(outline) : width * depth,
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
    if ((!this.showDimensions() && !this.showGuides()) || this.state() !== 'ready') return [];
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
        depth: this.i18n.t(this.showGuides() ? 'virtualRoom.shortDepth' : 'catalog.depth'),
        height: this.i18n.t('common.height'),
        door: this.i18n.t('virtualRoom.door'),
        window: this.i18n.t('virtualRoom.window'),
        formatCm: (cm) => formatDimensionCm(cm, language),
      },
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.models.dispose());
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;

      try {
        const viewport = attachRoomViewport(canvas, this.models, this.editor, {
          onState: (nextState) => this.state.set(nextState),
          onFrame: (snapshot) => this.lastFrame.set(snapshot),
        });
        viewport.setMode(untracked(() => this.viewMode()));
        viewport.setDragMode(untracked(() => this.dragMode()));
        this.viewport.set(viewport);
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
      untracked(() => this.editor.resize(nextRoom));
    });

    afterRenderEffect(() => {
      const preview = this.preview();
      this.viewport()?.syncFurniture(preview ?? this.editor.items(), preview ? undefined : this.editor.selected()?.instanceId);
    });
  }

  protected setViewMode(mode: ViewMode): void {
    this.suggesting.set(false);
    this.viewMode.set(mode);
    this.viewport()?.setMode(mode);
  }

  protected toggleSuggestions(): void {
    const active = !this.suggesting();
    if (active) {
      this.setViewMode('top');
      this.resetView();
    }
    this.suggesting.set(active);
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
    this.projects().startRoom(this.room());
    this.prepareRoomChange();
    this.editor.clear();
  }

  protected loadProject(project: LoadedProject): void {
    this.prepareRoomChange();
    this.room.set(project.room);
    this.editor.openProject(project.room, project.items, project.budget);
    this.roomSettings()?.resetDraft(project.room);
    this.activeTab.set('room');
    this.collapsed.set(false);
  }

  private prepareRoomChange(): void {
    this.preview.set(null);
    this.suggesting.set(false);
    this.resetCameraOnNextUpdate = true;
    this.roomRevision++;
    this.loadingProductId.set(null);
    this.catalogError.set(null);
  }

  protected toggleDimensions(): void {
    this.initialGuides.set(false);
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
    summary: ProductSummary | RoomProductItem,
    drop?: NormalizedDropPoint,
  ): Promise<void> {
    const viewport = this.viewport();
    if (this.loadingProductId() || !viewport) return;
    const revision = this.roomRevision;
    const isCurrent = () => !this.destroyRef.destroyed && revision === this.roomRevision;
    const target = drop ? viewport.projectDrop(drop) : undefined;
    this.loadingProductId.set(summary.id);
    this.catalogError.set(null);
    try {
      const modelUrl = await this.catalogModels.resolve(summary.id);
      if (!isCurrent()) return;
      if (!modelUrl) {
        this.catalogError.set('arSpace.noModel');
        return;
      }
      const { footprint } = await this.models.load(modelUrl);
      if (!isCurrent()) return;
      const { id, title, price, currencyCode, primaryImage } = summary;
      this.editor.add({ id, title, price, currencyCode, primaryImage, modelUrl }, footprint, target);
    } catch {
      if (isCurrent()) this.catalogError.set('virtualRoom.modelLoadError');
    } finally {
      if (isCurrent()) this.loadingProductId.set(null);
    }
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

  protected onKeydown(event: KeyboardEvent): void {
    if (this.preview()) return;
    if (event.defaultPrevented || event.altKey || event.isComposing) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('textarea, input:not([type=range])') ||
        (target.matches('select') && !target.closest('app-furniture-controls')))
    ) {
      return;
    }

    const selection = this.editor.selected();
    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    if (key === 'escape') {
      this.editor.finish(true);
      if (this.editor.focused()) this.editor.select(null);
      else this.fallbackFullscreen.set(false);
    } else if (modifier && key === 'z' && (this.editor.canUndo() || this.editor.canRedo())) {
      if (event.shiftKey) this.editor.redo();
      else this.editor.undo();
    } else if (modifier && !event.shiftKey && key === 'd' && selection) {
      if (!event.repeat) this.editor.duplicate();
    } else if (key === 'delete' && selection) {
      this.editor.remove(selection.instanceId);
    } else {
      return;
    }
    event.preventDefault();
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
