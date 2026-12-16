import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  PointLight,
  Scene,
  type Vector3Tuple,
} from 'three';
import type { Room, FINISHES } from '../models/room';
import { buildWall, WALL_THICKNESS } from './wall';

export type RoomPalette = Record<(typeof FINISHES)[number], Color>;

const SLAB_DEPTH = 0.1;

export function createRoomScene(room: Room, palette: RoomPalette, opposite = false) {
  const scene = new Scene();
  const box = new BoxGeometry();
  const materials = {
    wall: new MeshLambertMaterial({ color: palette[room.wallColor] }),
    floor: new MeshLambertMaterial({ color: palette[room.floorColor] }),
    trim: new MeshLambertMaterial({ color: room.wallColor === 'canvas' ? palette.graphite : palette.canvas }),
  };

  function block(material: MeshLambertMaterial, size: Vector3Tuple, position: Vector3Tuple) {
    const mesh = new Mesh(box, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    scene.add(mesh);
  }

  const { width, depth, height } = room;
  const x = width / 2;
  const z = depth / 2;
  const wall = WALL_THICKNESS;
  block(materials.floor, [width + wall, SLAB_DEPTH, depth + wall], [-wall / 2, -SLAB_DEPTH / 2, -wall / 2]);
  block(materials.wall, [wall, height, wall], [-x - wall / 2, height / 2, -z - wall / 2]);

  // The two visible walls are expressed in the same left-to-right local coordinates.
  const back = room.openings.filter((o) => o.wall === (opposite ? 'front' : 'back'));
  const side = room.openings.filter((o) => o.wall === (opposite ? 'right' : 'left'));
  buildWall(width, height, back, (surface, u, y, v, w, h, d) => {
    block(materials[surface], [w, h, d], [u - x, y, v - z]);
  });
  buildWall(depth, height, side, (surface, u, y, v, w, h, d) => {
    block(materials[surface], [d, h, w], [v - x, y, z - u]);
  });

  const darkFloor = room.floorColor === 'graphite' || room.floorColor === 'link';
  const seams = floorJoints(room, darkFloor ? palette.canvas : palette.graphite);
  if (seams) scene.add(seams);
  lightRoom(scene, room, palette);

  return {
    scene,
    dispose() {
      seams?.geometry.dispose();
      seams?.material.dispose();
      box.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

// Tile joints share one draw call, even on a large floor.
function floorJoints({ width, depth, floorType }: Room, color: Color) {
  if (floorType === 'smooth') return null;
  const length = floorType === 'tile' ? 0.5 : 1.2;
  const breadth = floorType === 'tile' ? 0.5 : 0.18;
  const vertices: number[] = [];
  for (let row = 0; row * breadth < depth; row++) {
    const z = row * breadth - depth / 2;
    if (row) vertices.push(-width / 2, 0, z, width / 2, 0, z);
    const start = floorType === 'plank' && row % 2 ? length / 2 : length;
    for (let x = start - width / 2; x < width / 2; x += length) {
      vertices.push(x, 0, z, x, 0, Math.min(z + breadth, depth / 2));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  const material = new LineBasicMaterial({ color, transparent: true, opacity: 0.25 });
  const joints = new LineSegments(geometry, material);
  // Separate the lines from the slab to prevent depth flickering.
  joints.position.y = 0.001;
  return joints;
}

function lightRoom(scene: Scene, room: Room, palette: RoomPalette): void {
  const sky = new HemisphereLight(palette.canvas, palette.line, 1.45);
  const sunlight = new DirectionalLight(palette.canvas, 1.35);
  sunlight.position.set(1, 2, 4);
  const fill = new PointLight(palette.canvas, 5);
  fill.position.set(room.width / 4, room.height, room.depth / 4);
  scene.add(sky, sunlight, fill);
}
