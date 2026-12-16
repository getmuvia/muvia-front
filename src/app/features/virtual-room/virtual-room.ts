import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { I18nService } from '@core/services/i18n/i18n';
import { formatDimensionCm } from '@core/models/product/product-dimension-filter';
import { RoomSettings } from './components/room-settings';
import { attachRoomViewport } from './engine/room-viewport';
import { EMPTY_ROOM, type Room } from './models/room';

@Component({
  selector: 'app-virtual-room',
  imports: [RoomSettings, TranslatePipe],
  templateUrl: './virtual-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VirtualRoom {
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('viewport');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly viewport = signal<ReturnType<typeof attachRoomViewport> | null>(null);
  private readonly i18n = inject(I18nService);
  protected readonly room = signal<Room>(EMPTY_ROOM);
  protected readonly opposite = signal(false);
  protected readonly area = computed(() => {
    const { width, depth } = this.room();
    return new Intl.NumberFormat(this.i18n.language(), { maximumFractionDigits: 2 }).format(width * depth);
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

  constructor() {
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;

      try {
        const viewport = attachRoomViewport(canvas, (state) => this.state.set(state));
        this.viewport.set(viewport);
        onCleanup(() => {
          this.viewport.set(null);
          viewport.dispose();
        });
      } catch {
        this.state.set('error');
      }
    });
    afterRenderEffect(() => this.viewport()?.update(this.room(), this.opposite()));
  }
}
