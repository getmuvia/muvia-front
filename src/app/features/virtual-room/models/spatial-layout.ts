import { wallPoint, type Opening, type Room, type RoomDimensions } from './room';
import { transformedSize, type FloorPoint, type PlacedFurniture } from './room-furniture';
import { containsFootprint, segment, wallSegment } from './room-outline';

type Piece = Pick<PlacedFurniture, 'position' | 'footprint' | 'scale' | 'rotation'>;
type Volume = ReturnType<typeof volume>;
const EPSILON = 1e-6;

export function fitsRoom(room: RoomDimensions, item: Piece): boolean {
  const [width, height, depth] = transformedSize(item);
  return width <= room.width + EPSILON && height <= room.height + EPSILON &&
    depth <= room.depth + EPSILON;
}

function volume(item: Piece) {
  const [x, bottom, z] = item.position;
  const [width, height, depth] = item.footprint;
  const angle = item.rotation * Math.PI / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x, z, bottom, top: bottom + height * item.scale,
    a: width * item.scale / 2, b: depth * item.scale / 2, c, s,
  };
}

// The opening has no hinge information. Reserve a square one door width inside the room.
function doorway(room: Room, door: Opening): Volume {
  const half = door.width / 2;
  if ((room.outline || room.measuredWalls) && door.edge !== undefined) {
    const wall = room.measuredWalls?.[door.edge];
    const { a, ux, uz } = wall ? wallSegment(wall.a, wall.b) : segment(room.outline!, door.edge);
    const mid = door.offset + half;
    return volume({
      position: [a.x + ux * mid - uz * half, door.sill, a.z + uz * mid + ux * half],
      footprint: [door.width, door.height, door.width], scale: 1,
      rotation: -Math.atan2(uz, ux) * 180 / Math.PI,
    });
  }
  return volume({
    position: wallPoint(room, door.wall, door.offset + half, door.sill, half),
    footprint: [door.width, door.height, door.width], scale: 1, rotation: 0,
  });
}

function withinWalls(room: Room, box: Volume): boolean {
  if (!room.outline) return true;
  const w = Math.max(0, box.a - EPSILON);
  const h = Math.max(0, box.b - EPSILON);
  const corners = [[-w,-h], [w,-h], [w,h], [-w,h]].map(([u,v]) => ({
    x: box.x + u * box.c + v * box.s,
    z: box.z - u * box.s + v * box.c,
  }));
  return containsFootprint(room.outline, corners);
}

export function fitsOutline(room: Room, piece: Piece): boolean {
  return !room.outline || withinWalls(room, volume(piece));
}

function verticalGap(a: Volume, b: Volume): number {
  return Math.max(a.bottom - b.top, b.bottom - a.top);
}

// Separating axis test in the local frames of both oriented rectangles.
function separation(a: Volume, b: Volume): number {
  const x = b.x - a.x;
  const z = b.z - a.z;
  const cos = Math.abs(a.c * b.c + a.s * b.s);
  const sin = Math.abs(a.c * b.s - a.s * b.c);
  return Math.max(
    Math.abs(x * a.c - z * a.s) - a.a - b.a * cos - b.b * sin,
    Math.abs(x * a.s + z * a.c) - a.b - b.a * sin - b.b * cos,
  );
}

function intersects(a: Volume, b: Volume): boolean {
  return verticalGap(a, b) < -EPSILON && separation(a, b) < -EPSILON &&
    separation(b, a) < -EPSILON;
}

function cornerDistance(a: Volume, b: Volume): number {
  let closest = Infinity;
  for (const u of [-a.a, a.a]) {
    for (const v of [-a.b, a.b]) {
      const x = a.x - b.x + u * a.c + v * a.s;
      const z = a.z - b.z - u * a.s + v * a.c;
      const dx = Math.max(0, Math.abs(x * b.c - z * b.s) - b.a);
      const dz = Math.max(0, Math.abs(x * b.s + z * b.c) - b.b);
      closest = Math.min(closest, Math.hypot(dx, dz));
    }
  }
  return closest;
}

function distance(a: Volume, b: Volume): number {
  const horizontal = Math.max(separation(a, b), separation(b, a)) > EPSILON
    ? Math.min(cornerDistance(a, b), cornerDistance(b, a))
    : 0;
  return Math.hypot(horizontal, Math.max(0, verticalGap(a, b)));
}

function doorways(room: Room) {
  return room.openings.filter((o) => o.kind === 'door').map((door) => doorway(room, door));
}

export function inspectLayout(room: Room, items: readonly PlacedFurniture[], focus?: string) {
  const boxes = items.map(volume);
  const doors = doorways(room);
  const conflicts: { first: number; second: number; kind: 'collision' | 'blockedDoor' }[] = [];
  const distances: { index: number; metres: number }[] = [];
  const selected = items.findIndex((item) => item.instanceId === focus);
  boxes.forEach((box, index) => {
    if (selected >= 0 && index !== selected) {
      distances.push({ index, metres: distance(box, boxes[selected]) });
    }
    for (let i = 0; i < index; i++) {
      if (intersects(boxes[i], box)) conflicts.push({ first: i, second: index, kind: 'collision' });
    }
    doors.forEach((door, i) => {
      if (intersects(box, door)) conflicts.push({ first: index, second: i, kind: 'blockedDoor' });
    });
  });
  return { conflicts, distances: distances.sort((a, b) => a.metres - b.metres) };
}

// Sample a bounded grid including the centre, walls and corners. Validate every result exactly.
export function freePositions(room: Room, piece: Piece, others: readonly PlacedFurniture[], limit = 1) {
  if (!fitsRoom(room, piece)) return [];
  const obstacles = [...others.map(volume), ...doorways(room)];
  const box = volume(piece);
  const [width, , depth] = transformedSize(piece);
  const halfX = Math.max(0, (room.width - width) / 2);
  const halfZ = Math.max(0, (room.depth - depth) / 2);
  const positions: FloorPoint[] = [];
  const test = (x: number, z: number) => {
    box.x = x;
    box.z = z;
    if (!withinWalls(room, box)) return;
    if (obstacles.some((other) => intersects(box, other))) return;
    if (positions.some((p) => Math.hypot(x - p.x, z - p.z) < Math.max(0.25, Math.min(width, depth)))) return;
    positions.push({ x, z });
  };
  test(0, 0);
  for (const x of [-halfX, halfX]) {
    for (const z of [-halfZ, halfZ]) {
      if (positions.length >= limit) return positions;
      test(x, z);
    }
  }
  const nx = Math.min(40, Math.ceil(halfX / 0.1));
  const nz = Math.min(40, Math.ceil(halfZ / 0.1));
  for (let i = -nx; i <= nx && positions.length < limit; i++) {
    for (let j = -nz; j <= nz && positions.length < limit; j++) {
      test(i * halfX / (nx || 1), j * halfZ / (nz || 1));
    }
  }
  return positions;
}
