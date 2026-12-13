import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import type { ArItem } from '../ar-item';
import { floorAligned, type loadFurniture } from '../furniture';
import { CameraFurniture } from './camera-furniture';

const chair: ArItem = { id: 'chair', title: 'Chair', primaryImage: null, modelUrl: 'chair.glb' };
const desk: ArItem = { id: 'desk', title: 'Desk', primaryImage: null, modelUrl: 'desk.glb' };

describe('CameraFurniture', () => {
  const load = vi.fn<typeof loadFurniture>();
  let canvas: HTMLCanvasElement;
  let camera: PerspectiveCamera;
  let scene: Scene;
  let room: CameraFurniture;
  let models: Group[];

  beforeEach(() => {
    models = [];
    load.mockReset().mockImplementation(async () => {
      const model = new Group().add(new Mesh(new BoxGeometry(0.7, 1, 0.6)));
      models.push(model);
      return floorAligned(model);
    });
    canvas = document.createElement('canvas');
    canvas.setPointerCapture = vi.fn();
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    camera = new PerspectiveCamera(60, 1, 0.01, 100);
    camera.position.set(0, 1.5, 3);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    scene = new Scene();
    room = new CameraFurniture(canvas, scene, camera, load);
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
    room.update(true);
    await room.toggle(desk);
    room.update(true);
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

  it('keeps a wide second piece in view on a narrow screen without moving or scaling either', async () => {
    camera.aspect = 390 / 844;
    camera.updateProjectionMatrix();
    await room.toggle(chair);
    room.update(true);
    const first = models[0].parent!;
    const initial = first.position.clone();
    const wide = new Group().add(new Mesh(new BoxGeometry(1.6, 0.74, 0.75)));
    load.mockResolvedValueOnce(floorAligned(wide));
    await room.toggle(desk);
    room.update(true);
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
    room.update(true);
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
    expect(room.selected().size).toBe(0);
    const geometry = new BoxGeometry();
    const dispose = vi.spyOn(geometry, 'dispose');
    load.mockResolvedValueOnce(floorAligned(new Mesh(geometry)));
    const pending = room.toggle(desk);
    room.dispose();
    await pending;
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });

  it('can retry a failed item while leaving the first one in place', async () => {
    await room.toggle(chair);
    room.update(true);
    load.mockRejectedValueOnce(new Error('Unavailable'));
    await room.toggle(desk);
    expect(room.selected()).toEqual(new Set([chair.id]));
    expect(room.failed()).toBe(true);
    await room.toggle(desk);
    room.update(true);
    expect(room.failed()).toBe(false);
    expect(room.selected().size).toBe(2);
    expect(room.loading()).toBe(0);
  });
});
