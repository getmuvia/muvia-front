import type { FloorPoint } from './room-furniture';
import type { Wall } from './room';

export type Outline = readonly FloorPoint[];

export interface MeasuredWall {
  frameOnly?: boolean;
  a: FloorPoint;
  b: FloorPoint;
  height: number;
}

export function outlineArea(points: Outline): number {
  return points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a.x * b.z - b.x * a.z;
  }, 0) / 2;
}

export function segment(points: Outline, i: number) {
  const a = points[i];
  const b = points[(i + 1) % points.length];
  return wallSegment(a, b);
}

export function wallSegment(a: FloorPoint, b: FloorPoint) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  const wall: Wall = Math.abs(dx) >= Math.abs(dz)
    ? (dx > 0 ? 'back' : 'front') : (dz > 0 ? 'right' : 'left');
  return { a, b, length, ux: dx / length, uz: dz / length, wall };
}

function cross(a: FloorPoint, b: FloorPoint, p: FloorPoint): number {
  return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
}

function intersects(a: FloorPoint, b: FloorPoint, c: FloorPoint, d: FloorPoint): boolean {
  return Math.max(a.x,b.x) >= Math.min(c.x,d.x) && Math.max(c.x,d.x) >= Math.min(a.x,b.x) &&
    Math.max(a.z,b.z) >= Math.min(c.z,d.z) && Math.max(c.z,d.z) >= Math.min(a.z,b.z) &&
    cross(a,b,c) * cross(a,b,d) <= 0 && cross(c,d,a) * cross(c,d,b) <= 0;
}

export function validOutline(points: Outline): boolean {
  if (points.length < 3 || outlineArea(points) < 0.1) return false;
  for (let i = 0; i < points.length; i++) {
    const { a, b, length } = segment(points, i);
    if (length < 0.01) return false;
    for (let j = i + 2; j < points.length; j++) {
      if (!i && j === points.length - 1) continue;
      const other = segment(points, j);
      if (intersects(a, b, other.a, other.b)) return false;
    }
  }
  return true;
}

export function insideOutline(points: Outline, point: FloorPoint): boolean {
  let inside = false;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if ((a.z > point.z) !== (b.z > point.z) &&
        point.x < a.x + (point.z - a.z) * (b.x - a.x) / (b.z - a.z)) inside = !inside;
  }
  return inside;
}

export function containsFootprint(points: Outline, corners: Outline): boolean {
  if (!corners.every(p => insideOutline(points, p))) return false;
  return !points.some((a, i) => corners.some((c, j) =>
    intersects(a, points[(i + 1) % points.length], c, corners[(j + 1) % corners.length])));
}

// RoomPlan reports unordered walls with independent local directions.
export function traceWalls(
  walls: readonly (FloorPoint & { width: number; yaw: number })[],
  passages: readonly (FloorPoint & { width: number; yaw: number })[] = [],
) {
  const edges = walls.map(wall => {
    const dx = Math.cos(wall.yaw) * wall.width / 2;
    const dz = -Math.sin(wall.yaw) * wall.width / 2;
    return [{ x: wall.x - dx, z: wall.z - dz }, { x: wall.x + dx, z: wall.z + dz }];
  });
  const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);
  const [start, end] = edges.shift()!;
  let tail = end;
  const points: FloorPoint[] = [];
  function join(p: FloorPoint) {
    const gap = distance(tail, p);
    if (gap > 0.35) {
      const mid = { x: (tail.x + p.x) / 2, z: (tail.z + p.z) / 2 };
      const bridge = passages.some(door => Math.abs(door.width - gap) <= 0.25 &&
        distance(door, mid) <= 0.25 &&
        Math.abs((p.x - tail.x) * Math.cos(door.yaw) - (p.z - tail.z) * Math.sin(door.yaw)) > 0.95 * gap);
      if (!bridge) throw new Error('Disconnected walls');
      points.push(tail, p);
      return;
    }
    points.push({ x: (tail.x + p.x) / 2, z: (tail.z + p.z) / 2 });
  }
  while (edges.length) {
    let index = 0;
    let flip = 0;
    let best = Infinity;
    edges.forEach((edge, i) => edge.forEach((p, j) => {
      const gap = distance(tail, p);
      if (gap < best) {
        best = gap;
        index = i;
        flip = j;
      }
    }));
    const [next] = edges.splice(index, 1);
    join(next[flip]);
    tail = next[1 - flip];
  }
  join(start);
  if (outlineArea(points) < 0) points.reverse();
  if (!validOutline(points)) throw new Error('Invalid perimeter');
  return points;
}
