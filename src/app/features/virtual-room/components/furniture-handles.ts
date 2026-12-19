import {
  afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input,
  signal, viewChild,
} from '@angular/core';
import { Vector3 } from 'three';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { RoomFrameSnapshot } from '../engine/room-viewport';
import { FurnitureEditor } from '../services/furniture-editor';

@Component({
  selector: 'app-furniture-handles',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './furniture-handles.html',
  host: {
    class: 'absolute inset-0 overflow-hidden pointer-events-none',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'finish($event)',
    '(pointercancel)': 'finish($event, true)',
    '(lostpointercapture)': 'finish($event, true)',
  },
})
export class FurnitureHandles {
  readonly frame = input.required<RoomFrameSnapshot>();
  private readonly editor = inject(FurnitureEditor);
  private readonly arrow = viewChild<ElementRef<HTMLElement>>('arrow');
  private readonly handleSize = signal(0);

  constructor() {
    afterRenderEffect(() => {
      const arrow = this.arrow();
      if (arrow) this.handleSize.set(arrow.nativeElement.offsetHeight);
    });
  }

  private drag?: {
    id: string;
    pointer: number;
    value: number;
    startY: number;
    pixelsPerMeter: number;
  };

  protected readonly handles = computed(() => {
    const item = this.editor.selected();
    if (!item) return null;
    const { camera, width, height, mode } = this.frame();
    const [w, h, d] = item.footprint;
    const base = new Vector3(...item.position);
    const center = base.clone().project(camera);
    if (center.z < -1 || center.z > 1) return null;
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const pixelsPerMeter = Math.abs(base.clone().add(right).project(camera).x - center.x) * width / 2;
    const top = base.clone();
    top.y += h * item.scale;
    top.project(camera);
    const size = this.handleSize();
    const clearance = mode === 'top' ? Math.hypot(w, d) * item.scale * pixelsPerMeter / 2 : 0;
    return {
      pixelsPerMeter,
      arrowX: (top.x + 1) * width / 2,
      arrowY: Math.max(size, Math.min(
        (1 - center.y) * height / 2 - size / 2,
        (1 - top.y) * height / 2 - clearance,
      )),
    };
  });

  protected start(event: PointerEvent): void {
    const item = this.editor.selected();
    const view = this.handles();
    const target = event.currentTarget;
    if (!item || !view || this.drag || event.button !== 0 || !(target instanceof Element)) return;
    target.setPointerCapture(event.pointerId);
    this.editor.begin();
    this.drag = {
      id: item.instanceId,
      pointer: event.pointerId,
      value: item.position[1] * 100,
      startY: event.clientY,
      pixelsPerMeter: view.pixelsPerMeter,
    };
  }

  protected move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId || this.editor.selected()?.instanceId !== drag.id) return;
    const delta = (drag.startY - event.clientY) * 100 / drag.pixelsPerMeter;
    this.editor.adjust('elevation', Math.round(drag.value + delta));
  }

  protected finish(event: PointerEvent, cancel = false): void {
    if (this.drag?.pointer !== event.pointerId) return;
    this.drag = undefined;
    this.editor.finish(cancel);
  }
}
