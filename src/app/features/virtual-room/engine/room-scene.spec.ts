import { Box3, Color, LineSegments, Matrix4, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { EMPTY_ROOM, TEMPLATES, type Room } from '../models/room';
import { createRoomCamera } from './room-camera';
import { createRoomScene, type RoomPalette } from './room-scene';

function palette(): RoomPalette {
  return {
    canvas: new Color(0xfafaf8),
    line: new Color(0xd9deda),
    link: new Color(0x1e654f),
    graphite: new Color(0x202c28),
  };
}

function sampleScene(room: Room = EMPTY_ROOM, opposite = false) {
  return createRoomScene(room, palette(), opposite);
}

describe('Virtual room geometry', () => {
  it('places the finished floor at zero and keeps the walls outside the usable area', () => {
    const { scene, dispose } = sampleScene();
    const { width, height, depth } = EMPTY_ROOM;
    const bounds = scene.children
      .filter((object) => object instanceof Mesh)
      .map((mesh) => new Box3().setFromObject(mesh));
    const floor = bounds.find((box) => box.min.y < 0)!;
    expect(floor.max.y).toBeCloseTo(0);
    expect(floor.max.x).toBeCloseTo(width / 2);
    expect(floor.max.z).toBeCloseTo(depth / 2);
    const walls = bounds.filter((box) => Math.abs(box.max.y - height) < 1e-6);
    expect(walls).toHaveLength(3);
    for (const wall of walls) {
      expect(wall.max.x <= -width / 2 + 1e-6 || wall.max.z <= -depth / 2 + 1e-6).toBe(true);
    }
    dispose();
  });

  it('cuts clear openings for doors and windows and flips to the opposite walls', () => {
    const room: Room = {
      ...EMPTY_ROOM,
      openings: [
        { kind: 'window', wall: 'back', offset: 1.2, width: 1.4, height: 1.1, sill: 0.9 },
        { kind: 'door', wall: 'front', offset: 0.5, width: 0.9, height: 2.1, sill: 0 },
      ],
    };
    const backView = sampleScene(room, false);
    const windowCenter = new Vector3(
      1.2 + 0.7 - room.width / 2,
      0.9 + 0.55,
      -room.depth / 2 - 0.06,
    );
    const backWallSolids = backView.scene.children.filter(
      (object): object is Mesh =>
        object instanceof Mesh &&
        (object.material as MeshLambertMaterial).color.getHex() === 0xfafaf8,
    );
    expect(
      backWallSolids.some((mesh) => new Box3().setFromObject(mesh).containsPoint(windowCenter)),
    ).toBe(false);
    backView.dispose();

    const frontView = sampleScene(room, true);
    const doorCenter = new Vector3(
      0.5 + 0.45 - room.width / 2,
      1.05,
      -room.depth / 2 - 0.06,
    );
    const frontWallSolids = frontView.scene.children.filter(
      (object): object is Mesh =>
        object instanceof Mesh &&
        (object.material as MeshLambertMaterial).color.getHex() === 0xfafaf8,
    );
    expect(
      frontWallSolids.some((mesh) => new Box3().setFromObject(mesh).containsPoint(doorCenter)),
    ).toBe(false);
    frontView.dispose();
  });

  it('applies floor materials and omits seam geometry on smooth floors', () => {
    const plankScene = sampleScene(TEMPLATES.bedroom);
    expect(plankScene.scene.children.some((child) => child instanceof LineSegments)).toBe(true);
    plankScene.dispose();

    const smoothScene = sampleScene(TEMPLATES.office);
    expect(smoothScene.scene.children.some((child) => child instanceof LineSegments)).toBe(false);
    smoothScene.dispose();
  });

  it('fits the entire model without distortion after changing orientation', () => {
    const { scene, dispose } = sampleScene(TEMPLATES.living);
    const { camera, fit } = createRoomCamera(scene);
    const bounds = new Box3().setFromObject(scene);
    for (const aspect of [1, 2, 0.5]) {
      fit(aspect);
      const projection = new Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      const projected = bounds.clone().applyMatrix4(projection);
      const extent = projected.getSize(new Vector3());
      expect(projected.getCenter(new Vector3()).length()).toBeCloseTo(0);
      expect(Math.max(extent.x, extent.y)).toBeCloseTo(2);
      expect(extent.z).toBeLessThan(2);
      expect(camera.right / camera.top).toBeCloseTo(aspect);
    }
    dispose();
  });
});
