import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { attachRoomViewport } from './engine/room-viewport';
import { EXAMPLE_ROOM } from './models/room';

@Component({
  selector: 'app-virtual-room',
  imports: [TranslatePipe],
  templateUrl: './virtual-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VirtualRoom {
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('viewport');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly area = EXAMPLE_ROOM.width * EXAMPLE_ROOM.depth;
  protected readonly measurements = [
    { label: 'common.width', cm: EXAMPLE_ROOM.width * 100 },
    { label: 'catalog.depth', cm: EXAMPLE_ROOM.depth * 100 },
    { label: 'common.height', cm: EXAMPLE_ROOM.height * 100 },
  ] as const;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;

      try {
        const dispose = attachRoomViewport(canvas, EXAMPLE_ROOM, (state) => this.state.set(state));
        onCleanup(dispose);
      } catch {
        this.state.set('error');
      }
    });
  }
}
