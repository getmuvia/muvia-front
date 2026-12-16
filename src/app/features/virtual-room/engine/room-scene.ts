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
import type { RoomDimensions } from '../models/room';

export interface RoomPalette {
  canvas: Color;
  line: Color;
  graphite: Color;
}

const WALL_THICKNESS = 0.12;
const SLAB_DEPTH = 0.1;
const SKIRTING_HEIGHT = 0.08;
const SKIRTING_DEPTH = 0.015;

export function createRoomScene(room: RoomDimensions, palette: RoomPalette) {
  const scene = new Scene();
  const box = new BoxGeometry();
  const plaster = new MeshLambertMaterial({ color: palette.canvas });
  const stone = new MeshLambertMaterial({ color: palette.line });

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
  const trim = SKIRTING_DEPTH;

  // Leave the two camera-facing sides open for the cutaway view.
  block(plaster, [width + wall, height, wall], [-wall / 2, height / 2, -z - wall / 2]);
  block(plaster, [wall, height, depth], [-x - wall / 2, height / 2, 0]);
  block(stone, [width + wall, SLAB_DEPTH, depth + wall], [-wall / 2, -SLAB_DEPTH / 2, -wall / 2]);
  block(stone, [width, SKIRTING_HEIGHT, trim], [0, SKIRTING_HEIGHT / 2, -z + trim / 2]);
  block(stone, [trim, SKIRTING_HEIGHT, depth], [-x + trim / 2, SKIRTING_HEIGHT / 2, 0]);

  const seams = floorJoints(room, palette.graphite);
  scene.add(seams);
  lightRoom(scene, room, palette);

  return {
    scene,
    dispose() {
      seams.geometry.dispose();
      seams.material.dispose();
      box.dispose();
      plaster.dispose();
      stone.dispose();
    },
  };
}

// Tile joints share one draw call, even on a large floor.
function floorJoints({ width, depth }: RoomDimensions, color: Color) {
  const tile = 0.5;
  const vertices: number[] = [];
  for (let x = tile - width / 2; x < width / 2; x += tile) {
    vertices.push(x, 0, -depth / 2, x, 0, depth / 2);
  }
  for (let z = tile - depth / 2; z < depth / 2; z += tile) {
    vertices.push(-width / 2, 0, z, width / 2, 0, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  const material = new LineBasicMaterial({ color, transparent: true, opacity: 0.25 });
  const joints = new LineSegments(geometry, material);
  // Separate the lines from the slab to prevent depth flickering.
  joints.position.y = 0.001;
  return joints;
}

function lightRoom(scene: Scene, room: RoomDimensions, palette: RoomPalette): void {
  const sky = new HemisphereLight(palette.canvas, palette.line, 1.45);
  const sunlight = new DirectionalLight(palette.canvas, 1.35);
  sunlight.position.set(1, 2, 4);
  const fill = new PointLight(palette.canvas, 5);
  fill.position.set(room.width / 4, room.height, room.depth / 4);
  scene.add(sky, sunlight, fill);
}
