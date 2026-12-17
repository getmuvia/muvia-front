import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EMPTY_ROOM } from '../models/room';
import {
  clampFurniturePosition,
  findFloorPlacement,
  type PlacedFurniture,
  type RoomProductItem,
} from '../models/room-furniture';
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
    const firstPos = findFloorPlacement(EMPTY_ROOM, footprint, []);
    expect(firstPos).toEqual([0, 0, 0]);

    const firstPlaced: PlacedFurniture = {
      instanceId: 'chair-1-1',
      product: chairItem,
      position: firstPos,
      footprint,
    };
    const secondPos = findFloorPlacement(EMPTY_ROOM, footprint, [firstPlaced]);
    expect(secondPos[1]).toBe(0);
    expect(Math.hypot(secondPos[0] - firstPos[0], secondPos[2] - firstPos[2])).toBeGreaterThan(0.6);

    const clampedDrop = findFloorPlacement(EMPTY_ROOM, footprint, [firstPlaced], { x: 9, z: -9 });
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

    const onChange = vi.fn();
    const layer = createFurnitureLayer(onChange);

    const first = await layer.place('inst-1', chairItem, EMPTY_ROOM, []);
    const second = await layer.place('inst-2', chairItem, EMPTY_ROOM, [first], { x: 0.8, z: 0.4 });

    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledWith(chairItem.modelUrl);
    expect(layer.group.children).toHaveLength(2);

    const firstWorldBounds = new Box3().setFromObject(layer.group.children[0]);
    expect(firstWorldBounds.min.y).toBeCloseTo(0);
    expect(firstWorldBounds.max.y).toBeCloseTo(0.8);
    expect(firstWorldBounds.getSize(new Vector3()).x).toBeCloseTo(0.6);

    // Removing one instance keeps the second and retains the cached template for instant reuse.
    layer.remove('inst-1');
    expect(layer.group.children).toHaveLength(1);
    await layer.place('inst-3', chairItem, EMPTY_ROOM, [second]);
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();

    // Shrinking the room clamps placed furniture inside the new walls.
    const clamped = layer.clampAll({ width: 1.2, depth: 1.2, height: 2.4 }, [second]);
    expect(Math.abs(clamped[0].position[0])).toBeLessThanOrEqual(0.3 + 1e-6);

    const camera = new PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 3, 4);
    camera.lookAt(0, 0, 0);
    const dropPoint = layer.projectFloorPoint(0, 0, camera);
    expect(dropPoint.x).toBeCloseTo(0);
    expect(dropPoint.z).toBeCloseTo(0);

    layer.dispose();
    expect(layer.group.children).toHaveLength(0);
    expect(disposeGeo).toHaveBeenCalledOnce();
    expect(disposeMat).toHaveBeenCalledOnce();
  });

  it('evicts a failed GLB request from cache so retrying succeeds', async () => {
    const loadSpy = vi
      .spyOn(GLTFLoader.prototype, 'loadAsync')
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockImplementationOnce(async () => {
        const scene = new Group().add(new Mesh(new BoxGeometry(0.5, 0.5, 0.5)));
        return { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      });

    const layer = createFurnitureLayer(vi.fn());
    await expect(layer.place('inst-1', chairItem, EMPTY_ROOM, [])).rejects.toThrow();
    const placed = await layer.place('inst-1', chairItem, EMPTY_ROOM, []);
    expect(placed.instanceId).toBe('inst-1');
    expect(loadSpy).toHaveBeenCalledTimes(2);
    layer.dispose();
  });
});
