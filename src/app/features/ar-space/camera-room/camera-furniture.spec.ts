import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import type { ArItem } from '../ar-item';
import { floorAligned, type loadFurniture } from '../furniture';
import { CameraFurniture } from './camera-furniture';
import { GroundTracker } from './ground-tracker';

const chair: ArItem = { id: 'chair', title: 'Chair', primaryImage: null, modelUrl: 'chair.glb' };
const desk: ArItem = { id: 'desk', title: 'Desk', primaryImage: null, modelUrl: 'desk.glb' };

describe('CameraFurniture', () => {
  const load = vi.fn<typeof loadFurniture>();
  let canvas: HTMLCanvasElement;
  let camera: PerspectiveCamera;
  let scene: Scene;
  let room: CameraFurniture;
  let models: Group[];
  let time: number;

  function scan() {
    for (let i = 0; i < 4; i++) room.update(true, time += 100);
  }

  beforeEach(() => {
    models = [];
    time = 0;
    load.mockReset().mockImplementation(async (item) => {
      const model = new Group().add(new Mesh(new BoxGeometry(0.7, 1, 0.6)));
      models.push(model);
      return floorAligned(model, item);
    });
    canvas = document.createElement('canvas');
    canvas.setPointerCapture = vi.fn();
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    camera = new PerspectiveCamera(60, 1, 0.01, 100);
    camera.position.set(0, 1.5, 3);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    scene = new Scene();
    const ground = new GroundTracker({
      hitTest: () => [{
        type: 'DETECTED_SURFACE', position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      }],
    });
    room = new CameraFurniture(canvas, scene, camera, ground, load);
  });

  afterEach(() => room.dispose());

  function screenPoint(model: Object3D) {
    const point = model.position.clone().add(new Vector3(0, 0.5, 0)).project(camera);
    return { x: (1 + point.x) * 200, y: (1 - point.y) * 200 };
  }

  function pointer(type: string, x: number, y: number, pointerId = 1) {
    const event = new MouseEvent(type, { clientX: x, clientY: y });
    canvas.dispatchEvent(Object.assign(event, { pointerId }));
  }

  async function placeBoth() {
    await room.toggle(chair);
    scan();
    await room.toggle(desk);
    scan();
    return models.map((model) => model.parent!);
  }

  it('consumes native gestures only on the active canvas', () => {
    const touch = () => new Event('touchstart', { cancelable: true });
    expect(canvas.dispatchEvent(touch())).toBe(false);
    expect(document.body.dispatchEvent(touch())).toBe(true);
    room.dispose();
    expect(canvas.dispatchEvent(touch())).toBe(true);
  });

  it('drags each piece independently even when crossing the other mesh', async () => {
    const [first, second] = await placeBoth();
    const group = first.parent!;
    const a = screenPoint(first);
    const b = screenPoint(second);
    expect(a.x).not.toBeCloseTo(b.x);
    const initial = second.position.clone();
    pointer('pointerdown', a.x, a.y);
    pointer('pointermove', b.x, b.y);
    pointer('pointermove', a.x - 36, a.y);
    pointer('pointerup', a.x - 36, a.y);
    expect(first.position.x).toBeLessThan(0);
    expect(second.position).toEqual(initial);
    const moved = first.position.clone();
    pointer('pointerdown', b.x, b.y);
    pointer('pointermove', b.x - 24, b.y + 10);
    pointer('pointerup', b.x - 24, b.y + 10);
    expect(first.position).toEqual(moved);
    expect(second.position.x).toBeLessThan(initial.x);
    expect(second.position.y).toBe(0);
    expect(group.position.toArray()).toEqual([0, 0, 0]);
  });

  it('moves a single marker between visible items without hiding the inactive one', async () => {
    const [first, second] = await placeBoth();
    const marker = second.children[1];
    expect(room.editor.active()).toBe(second);
    expect(marker).toBeDefined();
    await room.toggle(chair);
    expect(room.included().size).toBe(2);
    expect(room.editor.active()).toBe(first);
    expect(marker.parent).toBe(first);
    expect(second.children).toHaveLength(1);
    const { x, y } = screenPoint(second);
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
    expect(room.editor.active()).toBe(second);
    expect(marker.parent).toBe(second);
    await room.toggle(desk);
    expect(marker.parent).toBe(first);
    await room.toggle(chair);
    expect(marker.parent).toBeNull();
    expect(room.editor.active()).toBeNull();
  });

  it('pinches, twists and changes elevation only on the picked piece, keeping its base fixed', async () => {
    const [first, second] = await placeBoth();
    const { x, y } = screenPoint(first);
    const untouched = second.position.clone();
    pointer('pointerdown', x, y);
    pointer('pointerdown', x + 40, y, 2);
    pointer('pointermove', x, y + 80, 2);
    expect(first.scale.toArray()).toEqual([2, 2, 2]);
    expect(room.editor.scalePercent()).toBe(200);
    expect(first.rotation.y).toBeCloseTo(-Math.PI / 2);
    pointer('pointermove', x, y + 20, 2);
    pointer('pointerup', x, y + 20, 2);
    const before = first.position.clone();
    pointer('pointermove', x, y);
    pointer('pointerup', x, y);
    expect(first.position.distanceTo(before)).toBeCloseTo(0);
    expect(room.editor.scalePercent()).toBe(50);
    room.editor.setHeight(-12);
    expect(first.position.y).toBeCloseTo(-0.12);
    room.editor.setHeight(34);
    expect(first.position.y).toBeCloseTo(0.34);
    expect(second.position).toEqual(untouched);
    expect(second.scale.toArray()).toEqual([1, 1, 1]);
    expect(second.rotation.y).toBe(0);
    await room.toggle(desk);
    expect(room.editor.heightCm()).toBe(0);
    expect(room.editor.scalePercent()).toBe(100);
    await room.toggle(chair);
    expect(room.editor.heightCm()).toBe(34);
    expect(room.editor.scalePercent()).toBe(50);
    room.editor.setHeight(0);
    room.editor.setScale(1);
    expect(first.position.y).toBeCloseTo(0);
    expect(first.scale.x).toBe(1);
  });

  it('allows pinching around a small selection and stops the whole gesture on cancellation', async () => {
    const [first, second] = await placeBoth();
    const before = second.position.clone();
    pointer('pointerdown', 20, 20);
    pointer('pointermove', 40, 20);
    expect(second.position).toEqual(before);
    pointer('pointerdown', 60, 20, 2);
    pointer('pointermove', 160, 20, 2);
    expect(second.scale.x).toBe(3);
    pointer('pointermove', 41, 20, 2);
    expect(second.scale.x).toBe(0.1);
    pointer('pointercancel', 41, 20, 2);
    pointer('pointermove', 200, 200);
    expect(second.position).toEqual(before);
    expect(first.scale.x).toBe(1);
    room.update(false);
    pointer('pointerdown', 20, 20);
    pointer('pointerdown', 60, 20, 2);
    pointer('pointermove', 160, 20, 2);
    expect(second.scale.x).toBe(0.1);
  });

  it('does not steal focus when an earlier requested item loads last', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof loadFurniture>>) => void;
    load.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const late = room.toggle(chair);
    await room.toggle(desk);
    scan();
    const active = room.editor.active();
    resolve(floorAligned(new Mesh(new BoxGeometry()), chair));
    await late;
    scan();
    expect(room.editor.active()).toBe(active);
    expect(active?.item.id).toBe(desk.id);
    expect(room.included().size).toBe(2);
  });

  it('keeps a wide second piece in view on a narrow screen without moving or scaling either', async () => {
    camera.aspect = 390 / 844;
    camera.updateProjectionMatrix();
    await room.toggle(chair);
    scan();
    const first = models[0].parent!;
    const initial = first.position.clone();
    const wide = new Group().add(new Mesh(new BoxGeometry(1.6, 0.74, 0.75)));
    load.mockResolvedValueOnce(floorAligned(wide, desk));
    await room.toggle(desk);
    scan();
    const second = wide.parent!;
    const screen = screenPoint(second);
    expect(screen.x).toBeGreaterThan(0);
    expect(screen.x).toBeLessThan(400);
    expect(screen.y).toBeGreaterThan(0);
    expect(screen.y).toBeLessThan(400);
    expect(first.position).toEqual(initial);
    expect(second.position.distanceTo(initial)).toBeGreaterThan(0.67);
    expect(second.scale.toArray()).toEqual([1, 1, 1]);
  });

  it('rotates only the picked piece and restores it where it was hidden', async () => {
    const [first, second] = await placeBoth();
    const { x, y } = screenPoint(second);
    const before = second.position.clone();
    pointer('pointerdown', x, y);
    pointer('pointerdown', x + 40, y, 2);
    pointer('pointermove', x, y + 40, 2);
    pointer('pointerup', x, y + 40, 2);
    pointer('pointerup', x, y);
    expect(second.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(first.rotation.y).toBe(0);
    expect(second.position).toEqual(before);
    await room.toggle(desk);
    expect(second.parent).toBeNull();
    expect(first.parent).not.toBeNull();
    camera.position.x += 1;
    room.update(true);
    await room.toggle(desk);
    room.update(true);
    expect(second.parent).toBe(first.parent);
    expect(second.position).toEqual(before);
    expect(second.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('waits for tracking, ignores empty space and cancels a drag when tracking is lost', async () => {
    await room.toggle(chair);
    room.update(false);
    const first = models[0].parent!;
    expect(first.parent).toBeNull();
    scan();
    const { x, y } = screenPoint(first);
    const initial = first.position.clone();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', x, y);
    pointer('pointerup', x, y);
    pointer('pointerdown', x, y);
    room.update(false);
    pointer('pointermove', x + 40, y);
    room.update(true);
    expect(first.position).toEqual(initial);
    expect(room.scanning()).toBe(false);
  });

  it('never attaches a late model after a second tap or closing the camera', async () => {
    const adding = room.toggle(chair);
    await room.toggle(chair);
    await adding;
    room.update(true);
    expect(models[0].parent?.parent).toBeNull();
    expect(room.included().size).toBe(0);
    const geometry = new BoxGeometry();
    const dispose = vi.spyOn(geometry, 'dispose');
    load.mockResolvedValueOnce(floorAligned(new Mesh(geometry), desk));
    const pending = room.toggle(desk);
    room.dispose();
    await pending;
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });

  it('can retry a failed item while leaving the first one in place', async () => {
    await room.toggle(chair);
    scan();
    load.mockRejectedValueOnce(new Error('Unavailable'));
    await room.toggle(desk);
    expect(room.included()).toEqual(new Set([chair.id]));
    expect(room.failed()).toBe(true);
    await room.toggle(desk);
    scan();
    expect(room.failed()).toBe(false);
    expect(room.included().size).toBe(2);
    expect(room.loading()).toBe(0);
  });
});
