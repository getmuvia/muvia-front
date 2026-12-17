import type { Camera } from 'three';
import type { FurnitureEditor } from '../services/furniture-editor';
import type { createFurnitureLayer } from './room-furniture-layer';

type Layer = ReturnType<typeof createFurnitureLayer>;
type Pick = NonNullable<ReturnType<Layer['pick']>>;

export function bindFurniturePointer(
  canvas: HTMLCanvasElement,
  camera: () => Camera,
  layer: Layer,
  editor: FurnitureEditor,
) {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let drag: { pointer: number; hit: Pick; start: PointerEvent; moved: boolean } | undefined;
  let tap: { id: string; time: number } | undefined;
  let background: PointerEvent | undefined;

  function exceedsTapDistance(start: PointerEvent, event: PointerEvent): boolean {
    return Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= 4;
  }

  function coordinates(event: MouseEvent): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [
      2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height,
    ];
  }

  function start(event: PointerEvent): void {
    background = undefined;
    if (drag) {
      event.stopImmediatePropagation();
      return;
    }
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey) return;
    const hit = layer.pick(...coordinates(event), camera());
    if (!hit) {
      tap = undefined;
      background = event;
      return;
    }
    // Capture before OrbitControls so only the model responds to this gesture.
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    editor.select(hit.id);
    editor.begin();
    drag = { pointer: event.pointerId, hit, start: event, moved: false };
  }

  function move(event: PointerEvent): void {
    if (background && exceedsTapDistance(background, event)) background = undefined;
    if (!drag || drag.pointer !== event.pointerId) return;
    event.stopImmediatePropagation();
    const { hit, start } = drag;
    if (editor.selected()?.instanceId !== hit.id) return;
    if (!drag.moved && !exceedsTapDistance(start, event)) return;
    drag.moved = true;
    const point = layer.project(...coordinates(event), camera(), hit.point.y);
    if (!point) return;
    editor.move(hit.origin.x + point.x - hit.point.x, hit.origin.z + point.z - hit.point.z);
  }

  function end(event: PointerEvent): void {
    if (background?.pointerId === event.pointerId) {
      if (event.type === 'pointerup' && !exceedsTapDistance(background, event)) editor.select(null);
      background = undefined;
      return;
    }
    if (!drag || drag.pointer !== event.pointerId) return;
    event.stopImmediatePropagation();
    const { hit, moved } = drag;
    drag = undefined;
    const cancelled = event.type !== 'pointerup';
    editor.finish(cancelled);
    if (cancelled || moved || editor.selected()?.instanceId !== hit.id) {
      tap = undefined;
    } else if (tap?.id === hit.id && event.timeStamp - tap.time < 350) {
      editor.adjust('scale', 100);
      tap = undefined;
    } else {
      tap = { id: hit.id, time: event.timeStamp };
    }
  }

  function wheel(event: WheelEvent): void {
    if (!editor.selected() || event.ctrlKey || event.metaKey) return;
    const mode = event.deltaMode;
    if (!event.deltaY) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // A typical wheel notch reports 100 pixels or three lines.
    const notches = mode === WheelEvent.DOM_DELTA_PIXEL
      ? event.deltaY / 100
      : mode === WheelEvent.DOM_DELTA_LINE ? event.deltaY / 3 : Math.sign(event.deltaY);
    editor.rotateByWheel(-notches * 5, event.timeStamp);
  }

  const surface = canvas.parentElement ?? canvas;
  surface.addEventListener('wheel', wheel, { ...options, passive: false });
  canvas.addEventListener('pointerdown', start, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointerup', end, options);
  canvas.addEventListener('pointercancel', end, options);
  canvas.addEventListener('lostpointercapture', end, options);

  return () => {
    listeners.abort();
    if (drag) editor.finish(true);
  };
}
