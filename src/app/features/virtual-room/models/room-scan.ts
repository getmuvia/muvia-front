import { EMPTY_ROOM, type Room, type Opening } from './room';
import { outlineArea, segment, traceWalls, validOutline, wallSegment, type MeasuredWall } from './room-outline';
import { dimensionError, openingError } from './room-validation';

export interface ScanObject {
  category: string;
  width: number;
  height: number;
  depth: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hidden: boolean;
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid or unsupported Muvia room scan');
}

function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return { ...value };
}

function list(value: unknown, limit: number): unknown[] {
  check(Array.isArray(value) && value.length <= limit);
  return value;
}

function number(value: unknown): number {
  check(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 500);
  return value;
}

function surface(value: unknown) {
  const item = record(value);
  const width = number(item['width']);
  const height = number(item['height']);
  check(width > 0 && height > 0);
  return {
    width, height, x: number(item['x']), y: number(item['y']), z: number(item['z']),
    yaw: number(item['yaw']),
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000 || 0;

// RoomPlan local X projects onto (cos(yaw), -sin(yaw)) on the floor.
export function parseScan(json: string): Room {
  check(json.length <= 1_000_000);
  const scan = record(JSON.parse(json));
  check(scan['format'] === 'muvia.roomplan.v1');
  const walls = list(scan['walls'] ?? [], 128).map(surface);
  const detections = list(scan['openings'] ?? [], 64);
  const objects = list(scan['objects'] ?? [], 256);
  const axis = walls.length ? walls.reduce((a,b) => a.width >= b.width ? a : b).yaw : 0;
  const cos = Math.cos(axis);
  const sin = Math.sin(axis);
  function align({ x, z, yaw, ...rest }: ReturnType<typeof surface>) {
    return { ...rest, x: x*cos - z*sin, z: x*sin + z*cos, yaw: yaw-axis };
  }
  const doors = detections.filter(raw => record(raw)['kind'] === 'door');
  const floors = list(scan['floors'] ?? [], 32).map(raw => {
    const vertices = list(raw, 128).map(value => {
      const point = record(value);
      const x = number(point['x']);
      const z = number(point['z']);
      return { x: x*cos - z*sin, z: x*sin + z*cos, y: number(point['y'] ?? 0) };
    });
    if (outlineArea(vertices) < 0) vertices.reverse();
    return vertices;
  }).filter(validOutline).sort((a,b) => outlineArea(b) - outlineArea(a));
  const aligned = walls.map(align);
  let points: { x: number; z: number }[] = floors[0] ?? [];
  let partial = true;
  if (walls.length >= 3 && !points.length) {
    try {
      points = traceWalls(aligned, doors.map(raw => align(surface(raw))));
      partial = false;
    } catch {
      // Keep the measured wall segments even when no floor can be inferred.
    }
  }
  const bounds = [...points];
  const extents = [...aligned, ...detections.map(raw => align(surface(raw)))];
  if (partial) {
    for (const p of extents) {
      const dx = Math.cos(p.yaw) * p.width / 2;
      const dz = -Math.sin(p.yaw) * p.width / 2;
      bounds.push({ x: p.x - dx, z: p.z - dz }, { x: p.x + dx, z: p.z + dz });
    }
    for (const raw of objects) {
      const p = align(surface(raw));
      const radius = Math.hypot(p.width, number(record(raw)['depth'])) / 2;
      bounds.push({ x: p.x - radius, z: p.z - radius }, { x: p.x + radius, z: p.z + radius });
      extents.push(p);
    }
  }
  check(bounds.length);
  const xs = bounds.map(p => p.x);
  const zs = bounds.map(p => p.z);
  const left = Math.min(...xs);
  const back = Math.min(...zs);
  const width = Math.max(1, round(Math.max(...xs) - left));
  const depth = Math.max(1, round(Math.max(...zs) - back));
  const levels = walls.length ? walls : extents;
  const floor = floors[0]?.[0].y ?? (levels.length ? Math.min(...levels.map(w => w.y - w.height / 2)) : 0);
  const height = Math.max(walls.length ? 1 : EMPTY_ROOM.height,
    round(Math.max(...levels.map(w => w.y + w.height / 2)) - floor));
  const dimensions = { width, depth, height };
  check(!dimensionError(dimensions, []));
  const center = (p: { x: number; z: number }) => ({
    x: round(p.x - (left + Math.max(...xs)) / 2),
    z: round(p.z - (back + Math.max(...zs)) / 2),
  });
  const outline = points.map(center);
  const measuredWalls: MeasuredWall[] = aligned.map(p => {
    const dx = Math.cos(p.yaw) * p.width / 2;
    const dz = -Math.sin(p.yaw) * p.width / 2;
    return { a: center({ x:p.x-dx, z:p.z-dz }), b: center({ x:p.x+dx, z:p.z+dz }), height:p.height };
  }).filter(w => wallSegment(w.a,w.b).length > 0.001);
  const edges = partial ? measuredWalls.map(w => wallSegment(w.a, w.b)) :
    outline.map((_, i) => segment(outline, i));
  const standard = !partial && edges.length === 4 && edges.every(e => e.ux === 0 || e.uz === 0);
  let omitted = 0;
  const openings: Opening[] = [];
  for (const raw of detections) {
    const kind = record(raw)['kind'];
    check(kind === 'door' || kind === 'window');
    const p = align(surface(raw));
    const { x, z } = center(p);
    const matches = edges.map(({ a, ux, uz, length, wall }, edge) => {
      const along = (x - a.x) * ux + (z - a.z) * uz;
      const distance = Math.abs((z - a.z) * ux - (x - a.x) * uz);
      return { edge, length, wall, distance, offset: round(along - p.width / 2), ux, uz };
    }).filter(e => e.distance <= 0.3 && e.offset >= -0.1 && e.offset + p.width <= e.length + 0.1 &&
      Math.abs(e.ux * Math.cos(p.yaw) - e.uz * Math.sin(p.yaw)) > 0.95);
    const match = matches.sort((a, b) => a.distance - b.distance)[0];
    const sill = kind === 'door' ? 0 : Math.max(0, round(p.y - floor - p.height / 2));
    if (!match && partial && p.width >= 0.1 && p.height >= 0.1 && sill + p.height <= height + 0.001) {
      const dx = Math.cos(p.yaw) * p.width / 2;
      const dz = -Math.sin(p.yaw) * p.width / 2;
      const a = { x: x - dx, z: z - dz };
      const b = { x: x + dx, z: z + dz };
      openings.push({ edge: measuredWalls.length, wall: wallSegment(a,b).wall,
        kind, offset: 0, sill, width: p.width, height: p.height });
      measuredWalls.push({ a, b, height, frameOnly: true });
      continue;
    }
    if (!match) {
      omitted++;
      continue;
    }
    const offset = Math.max(0, match.offset);
    const wallHeight = partial ? Math.min(height, measuredWalls[match.edge].height) : height;
    const opening: Opening = {
      kind, wall: match.wall, offset, sill,
      width: round(Math.min(p.width, match.length - offset)),
      height: round(Math.min(p.height, wallHeight - sill)),
      ...(standard ? {} : { edge: match.edge }),
    };
    const bounds = { width: match.length, depth: match.length, height: wallHeight };
    if (openingError(bounds, opening, openings.filter(o => o.edge === opening.edge))) {
      omitted++;
      continue;
    }
    openings.push(opening);
  }
  const scanned: ScanObject[] = [];
  for (const raw of objects) {
    const item = record(raw);
    const category = item['category'];
    check(typeof category === 'string' && /^[a-zA-Z]{1,40}$/.test(category));
    const p = align(surface(raw));
    const objectDepth = number(item['depth']);
    check(objectDepth > 0);
    const object = { ...p, ...center(p), category, depth: objectDepth, hidden: false, y: p.y - floor };
    if (insideRoom(object, dimensions)) scanned.push(object);
    else omitted++;
  }
  return {
    ...EMPTY_ROOM, ...dimensions, openings, scanned,
    ...(!standard && validOutline(outline) ? { outline } : {}),
    ...(partial ? { measuredWalls } : {}),
    ...(!standard ? { floorType: 'smooth' as const } : {}),
    ...(omitted ? { omittedScanItems: omitted } : {}),
  };
}

export function insideRoom(item: ScanObject, room: Pick<Room,'width'|'height'|'depth'>): boolean {
  const c = Math.abs(Math.cos(item.yaw));
  const s = Math.abs(Math.sin(item.yaw));
  // Allow small tracking errors where furniture touches a wall.
  return Math.abs(item.x)+(item.width*c+item.depth*s)/2 <= room.width/2+0.2 &&
    Math.abs(item.z)+(item.width*s+item.depth*c)/2 <= room.depth/2+0.2 &&
    item.y-item.height/2 >= -0.2 && item.y+item.height/2 <= room.height+0.2;
}
