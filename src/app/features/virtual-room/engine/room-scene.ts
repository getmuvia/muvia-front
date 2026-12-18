import {
  BoxGeometry,
  ExtrudeGeometry,
  Shape,
  Vector2,
  BufferGeometry,
  type Camera,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  PointLight,
  Scene,
  type Vector3Tuple,
} from 'three';
import {
  WALLS,
  wallLength,
  wallPoint,
  type FINISHES,
  type Room,
  type ViewMode,
  type Wall,
} from '../models/room';
import { buildWall, WALL_THICKNESS } from './wall';
import { segment, wallSegment } from '../models/room-outline';

export type RoomPalette = Record<(typeof FINISHES)[number], Color>;

export const SLAB_DEPTH = 0.1;

interface CornerPost {
  readonly mesh: Mesh;
  readonly walls: readonly [Wall, Wall];
}

export function createRoomScene(room: Room, palette: RoomPalette) {
  const scene = new Scene();
  const box = new BoxGeometry();
  const materials = {
    wall: new MeshLambertMaterial({ color: palette[room.wallColor] }),
    floor: new MeshLambertMaterial({ color: palette[room.floorColor] }),
    trim: new MeshLambertMaterial({
      color: room.wallColor === 'canvas' ? palette.graphite : palette.canvas,
    }),
    ceiling: new MeshLambertMaterial({ color: palette.canvas }),
  };

  function block(
    parent: Object3D,
    material: MeshLambertMaterial,
    size: Vector3Tuple,
    position: Vector3Tuple,
  ): Mesh {
    const mesh = new Mesh(box, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }

  const { width, depth, height } = room;
  const x = width / 2;
  const z = depth / 2;
  const t = WALL_THICKNESS;

  const outline = room.outline;
  const floor = block(scene, materials.floor, [width + 2 * t, SLAB_DEPTH, depth + 2 * t], [0, -SLAB_DEPTH / 2, 0]);
  const ceiling = block(
    scene,
    materials.ceiling,
    [width + 2 * t, SLAB_DEPTH, depth + 2 * t],
    [0, height + SLAB_DEPTH / 2, 0],
  );
  ceiling.visible = false;
  floor.visible = !!outline || !room.measuredWalls;
  if (outline) {
    const shape = new Shape(outline.map(p => new Vector2(p.x, -p.z)));
    const slab = new ExtrudeGeometry(shape, { depth: SLAB_DEPTH, bevelEnabled: false });
    slab.rotateX(-Math.PI / 2);
    for (const mesh of [floor, ceiling]) {
      mesh.geometry = slab;
      mesh.scale.setScalar(1);
      mesh.position.y = mesh === floor ? -SLAB_DEPTH : height;
    }
  }

  let scanMaterial: MeshLambertMaterial | undefined;
  for (const item of room.scanned ?? []) {
    if (item.hidden) continue;
    scanMaterial ??= new MeshLambertMaterial({
      color: palette.link,
      transparent: true,
      opacity: 0.65,
    });
    const mesh = block(
      scene,
      scanMaterial,
      [item.width, item.height, item.depth],
      [item.x, item.y, item.z],
    );
    mesh.rotation.y = item.yaw;
    mesh.name = 'scan-' + item.category;
  }

  const walls = {} as Record<Wall, Group>;
  for (const wall of WALLS) {
    const group = new Group();
    group.name = `wall-${wall}`;
    walls[wall] = group;
    scene.add(group);
    if (outline || room.measuredWalls) continue;
    const openings = room.openings.filter((opening) => opening.wall === wall);
    const alongX = wall === 'back' || wall === 'front';
    buildWall(wallLength(room, wall), height, openings, (surface, u, y, v, w, h, d) => {
      const size: Vector3Tuple = alongX ? [w, h, d] : [d, h, w];
      block(group, materials[surface], size, wallPoint(room, wall, u, y, v));
    });
  }

  const edges = room.measuredWalls?.map(w => wallSegment(w.a, w.b)) ??
    outline?.map((_, i) => segment(outline, i));
  const sections = edges?.map((edge, i) => {
    const group = new Group();
    group.name = 'edge-' + i;
    group.position.set(edge.a.x, 0, edge.a.z);
    group.rotation.y = -Math.atan2(edge.uz, edge.ux);
    const wall = room.measuredWalls?.[i];
    buildWall(edge.length, wall?.height ?? height, room.openings.filter(o => o.edge === i),
      (surface, u, y, v, w, h, d) => {
        if (!wall?.frameOnly || surface === 'trim') {
          block(group, materials[surface], [w, h, d], [u, y, v]);
        }
      });
    walls[edge.wall].add(group);
    return { group, edge };
  });

  const corners: readonly CornerPost[] = sections ? [] : [
    {
      walls: ['back', 'left'],
      mesh: block(scene, materials.wall, [t, height, t], [-x - t / 2, height / 2, -z - t / 2]),
    },
    {
      walls: ['back', 'right'],
      mesh: block(scene, materials.wall, [t, height, t], [x + t / 2, height / 2, -z - t / 2]),
    },
    {
      walls: ['front', 'right'],
      mesh: block(scene, materials.wall, [t, height, t], [x + t / 2, height / 2, z + t / 2]),
    },
    {
      walls: ['front', 'left'],
      mesh: block(scene, materials.wall, [t, height, t], [-x - t / 2, height / 2, z + t / 2]),
    },
  ];

  const darkFloor = room.floorColor === 'graphite' || room.floorColor === 'link';
  const seams = sections ? null : floorJoints(room, darkFloor ? palette.canvas : palette.graphite);
  if (seams) scene.add(seams);
  lightRoom(scene, room, palette);

  function updateVisibility(camera: Camera, mode: ViewMode): ReadonlySet<Wall> {
    if (sections) {
      ceiling.visible = !room.measuredWalls && mode === 'first-person';
      for (const { group, edge } of sections) {
        const { a, ux, uz } = edge;
        group.visible = !!room.measuredWalls || mode !== 'perspective' ||
          (camera.position.z - a.z) * ux - (camera.position.x - a.x) * uz > t;
      }
      return new Set<Wall>();
    }
    if (mode === 'top' || mode === 'first-person') {
      for (const wall of WALLS) walls[wall].visible = true;
      for (const corner of corners) corner.mesh.visible = true;
      ceiling.visible = mode === 'first-person';
      return new Set<Wall>(WALLS);
    }

    ceiling.visible = false;
    const pos = camera.position;
    const visibility: Record<Wall, boolean> = {
      back: pos.z > -z + t,
      front: pos.z < z - t,
      left: pos.x > -x + t,
      right: pos.x < x - t,
    };
    const visibleWalls = new Set<Wall>();
    for (const wall of WALLS) {
      walls[wall].visible = visibility[wall];
      if (visibility[wall]) visibleWalls.add(wall);
    }
    for (const corner of corners) {
      corner.mesh.visible = visibility[corner.walls[0]] && visibility[corner.walls[1]];
    }
    return visibleWalls;
  }

  return {
    scene,
    walls,
    ceiling,
    updateVisibility,
    dispose() {
      seams?.geometry.dispose();
      seams?.material.dispose();
      box.dispose();
      if (outline) floor.geometry.dispose();
      scanMaterial?.dispose();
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
  const sky = new HemisphereLight(palette.canvas, palette.line, 1.35);
  const keyLight = new DirectionalLight(palette.canvas, 1.15);
  keyLight.position.set(2, 4, 3);
  const bounceLight = new DirectionalLight(palette.canvas, 0.55);
  bounceLight.position.set(-2, 3, -3);
  const interiorLight = new PointLight(palette.canvas, 4.5);
  interiorLight.position.set(0, room.height * 0.82, 0);
  scene.add(sky, keyLight, bounceLight, interiorLight);
}
