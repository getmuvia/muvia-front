import { Box3, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EMPTY_ROOM } from '../models/room';
import {
  clampFurniturePosition,
  type RoomProductItem,
} from '../models/room-furniture';
import { FurnitureEditor } from '../services/furniture-editor';
import { FurnitureModels } from './furniture-models';
import { createContactShadows } from './contact-shadows';
import { bindFurniturePointer } from './furniture-pointer';
import { createFurnitureLayer } from './room-furniture-layer';

const chairItem: RoomProductItem = {
  id: 'chair-1',
  title: 'Silla Nórdica',
  price: 450,
  currencyCode: 'BOB',
  primaryImage: { url: 'https://example.test/chair.jpg', alt: null },
  modelUrl: 'https://example.test/chair.glb',
};

describe('Room furniture placement and GLB caching', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('positions furniture on the floor and spreads multiple clicked instances without overlap', () => {
    const footprint = [0.6, 0.85, 0.6] as const;
    const editor = new FurnitureEditor();
    editor.add(chairItem, footprint);
    const firstPos = editor.selected()!.position;
    expect(firstPos).toEqual([0, 0, 0]);
    editor.add(chairItem, footprint);
    const secondPos = editor.selected()!.position;
    expect(secondPos[1]).toBe(0);
    expect(Math.hypot(secondPos[0] - firstPos[0], secondPos[2] - firstPos[2])).toBeGreaterThan(0.6);

    editor.add(chairItem, footprint, { x: 9, z: -9 });
    const clampedDrop = editor.selected()!.position;
    expect(clampedDrop).toEqual([
      EMPTY_ROOM.width / 2 - footprint[0] / 2,
      0,
      -(EMPTY_ROOM.depth / 2 - footprint[2] / 2),
    ]);
    expect(clampFurniturePosition({ width: 1, depth: 1, height: 2 }, [1.4, 0.8, 1.2], 3, -3)).toEqual([
      0, 0, 0,
    ]);
  });

  it('aligns GLB geometry to the floor at original 1:1 scale, reuses cached models, and disposes cleanly', async () => {
    const disposeGeo = vi.spyOn(BoxGeometry.prototype, 'dispose');
    const disposeMat = vi.spyOn(MeshStandardMaterial.prototype, 'dispose');

    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async () => {
      // Simulate an authored GLB whose legs start at y = 0.35 instead of 0.
      const mesh = new Mesh(new BoxGeometry(0.6, 0.8, 0.5), new MeshStandardMaterial());
      mesh.position.set(0.2, 0.75, -0.1);
      mesh.scale.set(1, 1, 1);
      const scene = new Group();
      scene.add(mesh);
      return { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const models = new FurnitureModels();
    const editor = new FurnitureEditor();
    const layer = createFurnitureLayer(models, new Color());
    const { footprint } = await models.load(chairItem.modelUrl);
    editor.add(chairItem, footprint);
    editor.add(chairItem, footprint, { x: 0.8, z: 0.4 });
    layer.sync(editor.items());

    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledWith(chairItem.modelUrl);
    expect(layer.group.children).toHaveLength(2);

    const firstWorldBounds = new Box3().setFromObject(layer.group.children[0]);
    expect(firstWorldBounds.min.y).toBeCloseTo(0);
    expect(firstWorldBounds.max.y).toBeCloseTo(0.8);
    expect(firstWorldBounds.getSize(new Vector3()).x).toBeCloseTo(0.6);

    // Removing one instance keeps the second and retains the cached template for instant reuse.
    editor.remove(editor.items()[0].instanceId);
    layer.sync(editor.items());
    expect(layer.group.children).toHaveLength(1);
    editor.add(chairItem, (await models.load(chairItem.modelUrl)).footprint);
    layer.sync(editor.items());
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();

    // Shrinking the room clamps placed furniture inside the new walls.
    editor.resize({ width: 1.2, depth: 1.2, height: 2.4 });
    const clamped = editor.items();
    expect(Math.abs(clamped[0].position[0])).toBeLessThanOrEqual(0.3 + 1e-6);

    const camera = new PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 3, 4);
    camera.lookAt(0, 0, 0);
    const dropPoint = layer.projectFloorPoint(0, 0, camera);
    expect(dropPoint.x).toBeCloseTo(0);
    expect(dropPoint.z).toBeCloseTo(0);

    layer.dispose();
    expect(layer.group.children).toHaveLength(0);
    models.dispose();
    expect(disposeGeo).toHaveBeenCalledOnce();
    expect(disposeMat).toHaveBeenCalledOnce();
  });

  it('picks the closest editable mesh and ignores the marker and locked pieces', async () => {
    const scene = new Group().add(new Mesh(new BoxGeometry(0.5, 1, 0.5)));
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(
      { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>,
    );
    const models = new FurnitureModels();
    const { footprint } = await models.load(chairItem.modelUrl);
    const layer = createFurnitureLayer(models, new Color());
    const editor = new FurnitureEditor();
    const camera = new PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0.5, 4);

    editor.add(chairItem, footprint, { x: 0, z: -1 });
    editor.add(chairItem, footprint, { x: 0, z: 1 });
    const [back, front] = editor.items();
    layer.sync(editor.items(), front.instanceId);
    expect(layer.pick(0, 0, camera)?.id).toBe(front.instanceId);
    expect(layer.pick(0.9, 0.9, camera)).toBeNull();
    expect(layer.group.children[1].children).toHaveLength(2);

    editor.toggleLock(front.instanceId);
    layer.sync(editor.items());
    expect(layer.group.children[1].children).toHaveLength(1);
    expect(layer.pick(0, 0, camera)?.id).toBe(back.instanceId);
    editor.select(back.instanceId);
    editor.adjust('rotation', 90);
    editor.adjust('scale', 125);
    editor.move(0.5, -1);
    layer.sync(editor.items(), back.instanceId);
    const [edited, locked] = layer.group.children;
    expect(edited.position.toArray()).toEqual([0.5, 0, -1]);
    expect(edited.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(edited.scale.toArray()).toEqual([1.25, 1.25, 1.25]);
    expect(locked.position.toArray()).toEqual(front.position);
    expect(locked.scale.toArray()).toEqual([1, 1, 1]);
    layer.dispose();
    models.dispose();
  });

  it('reserves model drags for editing, rolls back cancellation and releases camera input', async () => {
    const scene = new Group().add(new Mesh(new BoxGeometry(1, 1, 1)));
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(
      { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>,
    );
    const models = new FurnitureModels();
    const { footprint } = await models.load(chairItem.modelUrl);
    const layer = createFurnitureLayer(models, new Color());
    const editor = new FurnitureEditor();
    editor.add(chairItem, footprint);
    editor.adjust('scale', 125);
    editor.select(null);
    layer.sync(editor.items());
    const camera = new PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 4, 2);
    camera.lookAt(0, 0, 0);
    const canvas = document.createElement('canvas');
    canvas.setPointerCapture = vi.fn();
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 400));
    const orbit = vi.fn();
    canvas.addEventListener('pointerdown', orbit);
    const stop = bindFurniturePointer(canvas, () => camera, layer, editor);
    const point = (type: string, x = 200) => canvas.dispatchEvent(
      new PointerEvent(type, { isPrimary: true, pointerId: 1, clientX: x, clientY: 200 }),
    );
    point('pointerdown');
    point('pointermove', 255);
    expect(editor.selected()!.position[0]).toBeGreaterThan(0);
    point('pointercancel');
    expect(editor.selected()!.position).toEqual([0, 0, 0]);
    point('pointerdown');
    point('pointerup');
    point('pointerdown');
    point('pointerup');
    expect(editor.selected()?.scale).toBe(1);
    expect(orbit).not.toHaveBeenCalled();
    point('pointerdown', 2);
    expect(orbit).toHaveBeenCalledOnce();
    point('pointermove', 30);
    point('pointerup', 2);
    expect(editor.selected()).toBeDefined();
    point('pointerdown', 2);
    point('pointercancel', 2);
    expect(editor.selected()).toBeDefined();
    point('pointerdown', 2);
    point('pointerup', 2);
    expect(editor.focused()).toBeUndefined();
    stop();
    point('pointerdown');
    expect(orbit).toHaveBeenCalledTimes(4);
    layer.dispose();
    models.dispose();
  });

  it('routes scrolling to the selected piece and restores camera zoom on deselection', () => {
    const canvas = document.createElement('canvas');
    const surface = document.createElement('div');
    surface.append(canvas);
    const zoom = vi.fn();
    canvas.addEventListener('wheel', zoom);
    const models = new FurnitureModels();
    const layer = createFurnitureLayer(models, new Color());
    const editor = new FurnitureEditor();
    const stop = bindFurniturePointer(canvas, () => new PerspectiveCamera(), layer, editor);
    const scroll = (deltaY: number) => canvas.dispatchEvent(
      new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }),
    );
    expect(scroll(100)).toBe(true);
    editor.add(chairItem, [1, 1, 1]);
    editor.duplicate();
    expect(scroll(100)).toBe(false);
    expect(editor.items().map((item) => item.rotation)).toEqual([0, 355]);
    expect(scroll(-100)).toBe(false);
    expect(editor.selected()?.rotation).toBe(0);
    editor.select(null);
    expect(scroll(100)).toBe(true);
    editor.select(editor.items()[0].instanceId);
    editor.toggleLock(editor.items()[0].instanceId);
    expect(scroll(-100)).toBe(true);
    expect(zoom).toHaveBeenCalledTimes(3);
    stop();
    layer.dispose();
    models.dispose();
  });

  it('keeps contact shadows on the floor and fades them with elevation', () => {
    const shadows = createContactShadows(new Color());
    const editor = new FurnitureEditor();
    editor.add(chairItem, [1, 1, 0.5]);
    shadows.sync(editor.items());
    const plane = shadows.group.children[0];
    if (!(plane instanceof Mesh)) throw new Error('Missing shadow');
    const original = plane.material.opacity;
    editor.adjust('elevation', 50);
    editor.adjust('rotation', 90);
    editor.adjust('scale', 125);
    shadows.sync(editor.items());
    expect(plane.position.y).toBeLessThan(0.01);
    expect(plane.material.opacity).toBeLessThan(original);
    expect(plane.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(plane.scale.x).toBeCloseTo(1.37);
    expect(plane.scale.z).toBeCloseTo(0.745);
    shadows.dispose();
    expect(shadows.group.children).toHaveLength(0);
  });

  it('evicts a failed GLB request from cache so retrying succeeds', async () => {
    const loadSpy = vi
      .spyOn(GLTFLoader.prototype, 'loadAsync')
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockImplementationOnce(async () => {
        const scene = new Group().add(new Mesh(new BoxGeometry(0.5, 0.5, 0.5)));
        return { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      });

    const models = new FurnitureModels();
    await expect(models.load(chairItem.modelUrl)).rejects.toThrow();
    const placed = await models.load(chairItem.modelUrl);
    expect(placed.footprint).toEqual([0.5, 0.5, 0.5]);
    expect(loadSpy).toHaveBeenCalledTimes(2);
    models.dispose();
  });
});
