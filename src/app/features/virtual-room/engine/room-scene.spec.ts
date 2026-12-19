import {
  Box3,
  Color,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Raycaster,
  Vector3,
} from 'three';
import { EMPTY_ROOM, TEMPLATES, WALLS, type Room } from '../models/room';
import { createRoomScene, type RoomPalette } from './room-scene';
import { WALL_THICKNESS } from './wall';
import example from '../models/example-scan.json';
import { parseScan } from '../models/room-scan';

function palette(): RoomPalette {
  return {
    canvas: new Color(0xfafaf8),
    line: new Color(0xd9deda),
    link: new Color(0x1e654f),
    graphite: new Color(0x202c28),
  };
}

function sampleScene(room: Room = EMPTY_ROOM) {
  return createRoomScene(room, palette());
}

it('restores solid wall geometry when leaving the empty perspective drawing', () => {
  const view = sampleScene();
  const camera = new PerspectiveCamera();
  camera.position.set(4, 3, 5);
  const depth = () => new Box3().setFromObject(view.walls.back).getSize(new Vector3()).z;
  const solid = depth();
  view.updateVisibility(camera, 'perspective');
  expect(depth()).toBeLessThan(solid);
  view.updateVisibility(camera, 'perspective', true);
  expect(depth()).toBeCloseTo(solid);
  view.updateVisibility(camera, 'first-person');
  expect(view.ceiling.visible).toBe(true);
  view.dispose();
});

it('renders a floor without inventing perimeter walls and keeps isolated walls visible', () => {
  const floor = sampleScene(parseScan(JSON.stringify({
    format: example.format, floors: [[{x:0,z:0}, {x:4,z:0}, {x:3,z:3}, {x:0,z:2}]],
  })));
  expect(floor.scene.getObjectByName('edge-0')).toBeUndefined();
  expect(floor.walls.back.children).toHaveLength(0);
  floor.dispose();
  const wall = sampleScene(parseScan(JSON.stringify({
    format: example.format, walls: [example.walls[0]],
  })));
  expect(wall.scene.getObjectByName('edge-0')).toBeDefined();
  expect(wall.scene.getObjectByName('edge-1')).toBeUndefined();
  wall.dispose();
});

it('leaves the missing corner of a concave floor empty', () => {
  const view = sampleScene({
    ...EMPTY_ROOM, width: 6, depth: 4,
    outline: [{x:-3,z:-2},{x:3,z:-2},{x:3,z:0},{x:-1,z:0},{x:-1,z:2},{x:-3,z:2}],
  });
  view.scene.updateMatrixWorld(true);
  const hit = (x: number) => new Raycaster(new Vector3(x,1,1), new Vector3(0,-1,0))
    .intersectObject(view.scene, true);
  expect(hit(-2).length).toBeGreaterThan(0);
  expect(hit(2)).toHaveLength(0);
  expect(view.scene.getObjectByName('edge-5')).toBeDefined();
  view.dispose();
});

it('draws only visible scan objects and releases their shared material', () => {
  const room = parseScan(JSON.stringify(example));
  const view = sampleScene({
    ...room,
    scanned: room.scanned?.map(item => ({ ...item, hidden: item.category === 'table' })),
  });
  expect(view.scene.getObjectByName('scan-table')).toBeUndefined();
  const chair = view.scene.getObjectByName('scan-chair');
  expect(chair?.rotation.y).toBeCloseTo(-1.2);
  if (!(chair instanceof Mesh)) throw new Error('Expected a chair mesh');
  const dispose = vi.spyOn(chair.material, 'dispose');
  view.dispose();
  expect(dispose).toHaveBeenCalledOnce();
});

describe('Virtual room geometry and wall occlusion', () => {
  it('places the floor at zero, ceiling at room height, and all four walls outside the usable interior', () => {
    const { scene, walls, ceiling, dispose } = sampleScene();
    const { width, height, depth } = EMPTY_ROOM;

    const directMeshes = scene.children.filter((object): object is Mesh => object instanceof Mesh);
    const floorBox = directMeshes
      .map((mesh) => new Box3().setFromObject(mesh))
      .find((box) => box.min.y < 0)!;
    expect(floorBox.max.y).toBeCloseTo(0);
    expect(floorBox.max.x).toBeCloseTo(width / 2 + WALL_THICKNESS);
    expect(floorBox.max.z).toBeCloseTo(depth / 2 + WALL_THICKNESS);

    const ceilingBox = new Box3().setFromObject(ceiling);
    expect(ceilingBox.min.y).toBeCloseTo(height);
    expect(ceiling.visible).toBe(false);

    for (const wall of WALLS) {
      const box = new Box3().setFromObject(walls[wall]);
      const outsideX = box.max.x <= -width / 2 + 0.02 || box.min.x >= width / 2 - 0.02;
      const outsideZ = box.max.z <= -depth / 2 + 0.02 || box.min.z >= depth / 2 - 0.02;
      expect(outsideX || outsideZ).toBe(true);
    }
    dispose();
  });

  it('automatically hides obstructing walls in perspective and shows enclosure in top and first-person modes', () => {
    const { walls, ceiling, updateVisibility, dispose } = sampleScene();
    const camera = new PerspectiveCamera(45, 1, 0.1, 100);

    camera.position.set(4, 3, 5);
    const frontRightCutaway = updateVisibility(camera, 'perspective');
    expect([...frontRightCutaway].sort()).toEqual(['back', 'left']);
    expect(walls.back.visible).toBe(true);
    expect(walls.left.visible).toBe(true);
    expect(walls.front.visible).toBe(false);
    expect(walls.right.visible).toBe(false);
    expect(ceiling.visible).toBe(false);

    camera.position.set(-4, 3, -5);
    const backLeftCutaway = updateVisibility(camera, 'perspective');
    expect([...backLeftCutaway].sort()).toEqual(['front', 'right']);
    expect(walls.front.visible).toBe(true);
    expect(walls.right.visible).toBe(true);
    expect(walls.back.visible).toBe(false);
    expect(walls.left.visible).toBe(false);

    camera.position.set(0, 2.5, 5);
    const frontStage = updateVisibility(camera, 'perspective');
    expect([...frontStage].sort()).toEqual(['back', 'left', 'right']);
    expect(walls.front.visible).toBe(false);

    const topVisible = updateVisibility(camera, 'top');
    expect(topVisible.size).toBe(4);
    expect(ceiling.visible).toBe(false);

    const firstPersonVisible = updateVisibility(camera, 'first-person');
    expect(firstPersonVisible.size).toBe(4);
    expect(ceiling.visible).toBe(true);
    dispose();
  });

  it('cuts clear openings for doors and windows on every wall', () => {
    const room: Room = {
      ...EMPTY_ROOM,
      wallColor: 'graphite',
      openings: [
        { kind: 'window', wall: 'back', offset: 1.2, width: 1.4, height: 1.1, sill: 0.9 },
        { kind: 'door', wall: 'front', offset: 0.5, width: 0.9, height: 2.1, sill: 0 },
      ],
    };
    const { walls, dispose } = sampleScene(room);

    const windowCenter = new Vector3(
      1.2 + 0.7 - room.width / 2,
      0.9 + 0.55,
      -room.depth / 2 - WALL_THICKNESS / 2,
    );
    const backSolids = walls.back.children.filter(
      (object): object is Mesh =>
        object instanceof Mesh &&
        (object.material as MeshLambertMaterial).color.getHex() === 0x202c28,
    );
    expect(backSolids.some((mesh) => new Box3().setFromObject(mesh).containsPoint(windowCenter))).toBe(
      false,
    );

    const doorCenter = new Vector3(
      room.width / 2 - (0.5 + 0.45),
      1.05,
      room.depth / 2 + WALL_THICKNESS / 2,
    );
    const frontSolids = walls.front.children.filter(
      (object): object is Mesh =>
        object instanceof Mesh &&
        (object.material as MeshLambertMaterial).color.getHex() === 0x202c28,
    );
    expect(frontSolids.some((mesh) => new Box3().setFromObject(mesh).containsPoint(doorCenter))).toBe(
      false,
    );
    dispose();
  });

  it('applies floor materials and omits seam geometry on smooth floors', () => {
    const plankScene = sampleScene(TEMPLATES.bedroom);
    expect(plankScene.scene.children.some((child) => child instanceof LineSegments)).toBe(true);
    plankScene.dispose();

    const smoothScene = sampleScene(TEMPLATES.office);
    expect(smoothScene.scene.children.some((child) => child instanceof LineSegments)).toBe(false);
    smoothScene.dispose();
  });
});
