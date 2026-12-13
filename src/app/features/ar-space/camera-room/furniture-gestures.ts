import { Plane, Raycaster, Vector2, Vector3, type Camera, type Group, type Object3D } from 'three';

const up = new Vector3(0, 1, 0);

// The first pointer picks a mesh. Resolve its furniture root once and keep the
// same target even if a finger crosses another piece during the gesture.
export class FurnitureGestures {
  private readonly ray = new Raycaster();
  private readonly plane = new Plane(up);
  private readonly offset = new Vector3();
  private readonly touches = new Map<number, Vector2>();
  private readonly listeners = new AbortController();
  private target?: Object3D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: Camera,
    private readonly furniture: Group,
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

  private aim(point: Vector2): void {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(
      2 * (point.x - rect.left) / rect.width - 1,
      1 - 2 * (point.y - rect.top) / rect.height,
    );
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(ndc, this.camera);
  }

  private readonly start = (event: PointerEvent): void => {
    if (event.button !== 0 || this.touches.size >= 2) return;
    const point = new Vector2(event.clientX, event.clientY);
    if (!this.target) {
      this.aim(point);
      this.furniture.updateMatrixWorld(true);
      const hit = this.ray.intersectObjects(this.furniture.children, true)[0];
      if (!hit) return;
      let target = hit.object;
      while (target.parent && target.parent !== this.furniture) target = target.parent;
      this.target = target;
      this.plane.setFromNormalAndCoplanarPoint(up, hit.point);
      this.offset.subVectors(target.position, hit.point);
    }
    this.touches.set(event.pointerId, point);
    this.canvas.setPointerCapture(event.pointerId);
  };

  private angle(): number {
    const [a, b] = this.touches.values();
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  private readonly move = (event: PointerEvent): void => {
    const point = this.touches.get(event.pointerId);
    if (!point || !this.target) return;
    if (this.touches.size === 2) {
      const before = this.angle();
      point.set(event.clientX, event.clientY);
      this.target.rotateY(before - this.angle());
      return;
    }

    point.set(event.clientX, event.clientY);
    this.aim(point);
    const hit = this.ray.ray.intersectPlane(this.plane, new Vector3());
    if (!hit) return;
    this.target.position.x = hit.x + this.offset.x;
    this.target.position.z = hit.z + this.offset.z;
  };

  private readonly end = (event: PointerEvent): void => {
    if (!this.touches.delete(event.pointerId) || !this.target) return;
    const [remaining] = this.touches.values();
    if (!remaining) {
      this.target = undefined;
      return;
    }
    // Resume the drag from the remaining finger without jumping after a turn.
    this.aim(remaining);
    const hit = this.ray.ray.intersectPlane(this.plane, new Vector3());
    if (hit) this.offset.subVectors(this.target.position, hit);
    else this.cancel();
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
