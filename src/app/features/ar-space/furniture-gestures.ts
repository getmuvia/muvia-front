import { Plane, Raycaster, Vector2, Vector3, type Camera, type Group } from 'three';
import { FurnitureModel } from './furniture';
import type { FurnitureEditor } from './furniture-editor';

const up = new Vector3(0, 1, 0);

// The first pointer picks a mesh. Resolve its furniture root once and keep the
// same target even if a finger crosses another piece during the gesture.
export class FurnitureGestures {
  private readonly ray = new Raycaster();
  private readonly plane = new Plane(up);
  private readonly offset = new Vector2();
  private readonly touches = new Map<number, Vector2>();
  private readonly listeners = new AbortController();
  private readonly ndc = new Vector2();
  private readonly intersection = new Vector3();
  private target?: FurnitureModel;
  private dragging = false;
  private pinchDistance = 0;
  private pinchScale = 1;
  private enabled = false;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly camera: Camera,
    private readonly furniture: Group,
    private readonly editor: FurnitureEditor,
  ) {
    const options = { signal: this.listeners.signal };
    // Keep a fast drag from starting a browser fling that consumes the next thumbnail tap.
    canvas.addEventListener('touchstart', (event) => event.preventDefault(), {
      ...options, passive: false,
    });
    canvas.addEventListener('pointerdown', this.start, options);
    canvas.addEventListener('pointermove', this.move, options);
    canvas.addEventListener('pointerup', this.end, options);
    canvas.addEventListener('pointercancel', this.end, options);
    canvas.addEventListener('lostpointercapture', this.end, options);
  }

  setEnabled(value: boolean): void {
    if (this.enabled === value) return;
    this.enabled = value;
    if (!value) this.cancel();
  }

  private projectPointer(point: Vector2): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      2 * (point.x - rect.left) / rect.width - 1,
      1 - 2 * (point.y - rect.top) / rect.height,
    );
    this.camera.updateMatrixWorld();
  }

  private readonly start = (event: PointerEvent): void => {
    if (!this.enabled || event.button !== 0 || this.touches.size >= 2) return;
    const point = new Vector2(event.clientX, event.clientY);
    if (!this.target) {
      this.projectPointer(point);
      this.ray.setFromCamera(this.ndc, this.camera);
      this.furniture.updateMatrixWorld(true);
      const hit = this.ray.intersectObjects(this.furniture.children, true)[0];
      // A small piece may fit entirely between the fingertips. A pinch on
      // empty space still scales the selection, but a single finger never drags it.
      let target = hit?.object ?? this.editor.active();
      if (!target) return;
      while (target.parent && target.parent !== this.furniture) target = target.parent;
      if (!(target instanceof FurnitureModel)) return;
      this.editor.select(target);
      this.target = target;
      this.dragging = !!hit;
      if (this.dragging) this.anchorDrag(target);
    } else {
      const [first] = this.touches.values();
      this.pinchDistance = first.distanceTo(point);
      this.pinchScale = this.target.scale.x;
    }
    this.touches.set(event.pointerId, point);
    this.canvas.setPointerCapture(event.pointerId);
  };

  private anchorDrag(target: FurnitureModel): void {
    // Drag the projected footprint, even if the user grabbed a tall model above the horizon.
    const base = this.intersection.copy(target.position).setY(target.groundY);
    this.plane.setFromNormalAndCoplanarPoint(up, base);
    base.project(this.camera);
    this.offset.set(base.x, base.y).sub(this.ndc);
  }

  private readonly move = (event: PointerEvent): void => {
    const point = this.touches.get(event.pointerId);
    if (!point || !this.target) return;
    if (this.target !== this.editor.active()) return this.cancel();
    if (this.touches.size === 2) {
      const [a, b] = this.touches.values();
      const before = Math.atan2(b.y - a.y, b.x - a.x);
      point.set(event.clientX, event.clientY);
      const distance = a.distanceTo(b);
      if (!distance || !this.pinchDistance) return;
      this.target.rotateY(before - Math.atan2(b.y - a.y, b.x - a.x));
      this.editor.setScale(this.pinchScale * distance / this.pinchDistance);
      return;
    }

    point.set(event.clientX, event.clientY);
    if (!this.dragging) return;
    this.projectPointer(point);
    this.ray.setFromCamera(this.ndc.add(this.offset), this.camera);
    if (this.ray.ray.direction.y >= -0.05) return;
    const hit = this.ray.ray.intersectPlane(this.plane, this.intersection);
    if (!hit) return;
    this.target.position.x = hit.x;
    this.target.position.z = hit.z;
  };

  private readonly end = (event: PointerEvent): void => {
    if (!this.touches.delete(event.pointerId) || !this.target) return;
    if (event.type !== 'pointerup') return this.cancel();
    const [remaining] = this.touches.values();
    if (!remaining) {
      this.target = undefined;
      return;
    }
    // Resume the drag from the remaining finger without jumping after a turn.
    this.projectPointer(remaining);
    this.anchorDrag(this.target);
  };

  cancel(): void {
    this.target = undefined;
    this.touches.clear();
  }

  dispose(): void {
    this.cancel();
    this.listeners.abort();
  }
}
