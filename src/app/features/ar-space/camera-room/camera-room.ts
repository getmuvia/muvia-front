import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, signal, viewChild,
} from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { ArItem } from '../ar-item';
import { FurnitureControls } from '../furniture-controls';
import type { CameraFurniture } from './camera-furniture';
import type { CameraSession } from './camera-session';
import type { DepthOcclusion } from './depth/depth-occlusion';

@Component({
  selector: 'app-camera-room',
  imports: [TranslatePipe, FurnitureControls],
  templateUrl: './camera-room.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:pagehide)': 'close()' },
})
export class CameraRoom {
  readonly items = input.required<readonly ArItem[]>();
  readonly disabled = input(false);
  readonly secure = globalThis.isSecureContext;
  readonly furniture = signal<CameraFurniture | null>(null);
  readonly depth = signal<DepthOcclusion | null>(null);
  readonly error = signal(false);
  private readonly viewer = viewChild.required<ElementRef<HTMLDialogElement>>('viewer');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private session?: CameraSession;
  private attempt = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
  }

  async open(): Promise<void> {
    const first = this.items()[0];
    if (!first || this.disabled() || !this.secure || this.viewer().nativeElement.open) return;
    const attempt = ++this.attempt;
    this.error.set(false);
    this.viewer().nativeElement.showModal();
    const fail = () => {
      if (attempt !== this.attempt) return;
      this.close();
      this.error.set(true);
    };

    try {
      // Safari requires the motion permission request within the original user gesture.
      const orientation = window.DeviceOrientationEvent;
      if (orientation && 'requestPermission' in orientation &&
          typeof orientation.requestPermission === 'function' &&
          await orientation.requestPermission() !== 'granted') {
        fail();
        return;
      }
      if (attempt !== this.attempt) return;
      const { CameraSession } = await import('./camera-session');
      if (attempt !== this.attempt) return;
      this.session = new CameraSession(this.canvas().nativeElement, {
        ready: (room, depth) => {
          if (attempt !== this.attempt) return;
          this.furniture.set(room);
          this.depth.set(depth);
          void room.toggle(first);
        },
        failed: fail,
      });
      await this.session.start();
    } catch {
      fail();
    }
  }

  close(): void {
    this.attempt++;
    const viewer = this.viewer().nativeElement;
    if (viewer.open) viewer.close();
    this.furniture.set(null);
    this.depth.set(null);
    this.session?.stop();
    this.session = undefined;
  }
}
