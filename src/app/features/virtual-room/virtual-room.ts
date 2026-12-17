import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { formatDimensionCm } from '@core/models/product/product-dimension-filter';
import { I18nService } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { RoomDimensionOverlay } from './components/room-dimension-overlay';
import { RoomSettings } from './components/room-settings';
import { RoomViewerControls, type HoldMoveEvent } from './components/room-viewer-controls';
import type { MoveDirection } from './engine/room-first-person';
import { projectRoomMeasurements, type ProjectedMeasurement } from './engine/room-measurements';
import { attachRoomViewport, type RoomFrameSnapshot } from './engine/room-viewport';
import { EMPTY_ROOM, type DragMode, type Room, type ViewMode, type Wall } from './models/room';

const STEP_DISTANCE = 0.45;

@Component({
  selector: 'app-virtual-room',
  imports: [RoomDimensionOverlay, RoomSettings, RoomViewerControls, TranslatePipe],
  templateUrl: './virtual-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:fullscreenchange)': 'syncFullscreen()',
    '(document:keydown.escape)': 'exitFallbackFullscreen()',
  },
})
export class VirtualRoom {
  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(I18nService);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('viewport');
  private readonly viewport = signal<ReturnType<typeof attachRoomViewport> | null>(null);
  private readonly lastFrame = signal<RoomFrameSnapshot | null>(null);
  private readonly nativeFullscreen = signal(false);
  private readonly fallbackFullscreen = signal(false);
  private resetCameraOnNextUpdate = false;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly room = signal<Room>(EMPTY_ROOM);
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
      const resetCamera = this.resetCameraOnNextUpdate;
      this.resetCameraOnNextUpdate = false;
      this.viewport()?.update(this.room(), resetCamera);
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
}
