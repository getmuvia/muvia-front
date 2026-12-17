import { EMPTY_ROOM, type Room, type Opening, type Wall } from './room';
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

const round = (n: number) => Math.round(n * 1000) / 1000;

// RoomPlan local X projects onto (cos(yaw), -sin(yaw)) on the floor.
export function parseScan(json: string): Room {
  check(json.length <= 1_000_000);
  const scan = record(JSON.parse(json));
  check(scan['format'] === 'muvia.roomplan.v1');
  const walls = list(scan['walls'], 64).map(surface);
  check(walls.length >= 4);
  const axis = walls.reduce((a,b) => a.width >= b.width ? a : b).yaw;
  const cos = Math.cos(axis);
  const sin = Math.sin(axis);
  function align({ x, z, yaw, ...rest }: ReturnType<typeof surface>) {
    return { ...rest, x: x*cos - z*sin, z: x*sin + z*cos, yaw: yaw-axis };
  }
  const aligned = walls.map(align);
  const horizontal = aligned.filter(w => Math.abs(Math.sin(w.yaw)) < 0.1);
  const vertical = aligned.filter(w => Math.abs(Math.cos(w.yaw)) < 0.1);
  check(horizontal.length >= 2 && vertical.length >= 2 &&
    horizontal.length + vertical.length === walls.length);
  const left = Math.min(...vertical.map(w => w.x));
  const right = Math.max(...vertical.map(w => w.x));
  const back = Math.min(...horizontal.map(w => w.z));
  const front = Math.max(...horizontal.map(w => w.z));
  const floor = Math.min(...walls.map(w => w.y - w.height/2));
  const width = round(right-left);
  const depth = round(front-back);
  const height = round(Math.max(...walls.map(w => w.y + w.height/2)) - floor);
  const dimensions = { width, depth, height };
  check(!dimensionError(dimensions, []));
  function side(p: ReturnType<typeof surface>): Wall {
    if (Math.abs(Math.sin(p.yaw)) < 0.1) {
      check(Math.min(Math.abs(p.z-back), Math.abs(p.z-front)) <= 0.2);
      return p.z < (back+front)/2 ? 'back' : 'front';
    }
    check(Math.abs(Math.cos(p.yaw)) < 0.1 &&
      Math.min(Math.abs(p.x-left), Math.abs(p.x-right)) <= 0.2);
    return p.x < (left+right)/2 ? 'left' : 'right';
  }
  for (const wall of aligned) {
    const name = side(wall);
    const alongX = name === 'back' || name === 'front';
    const position = alongX ? wall.x : wall.z;
    const min = alongX ? left : back;
    const max = alongX ? right : front;
    check(position - wall.width / 2 >= min - 0.25);
    check(position + wall.width / 2 <= max + 0.25);
  }
  const openings: Opening[] = [];
  for (const raw of list(scan['openings'], 64)) {
    const kind = record(raw)['kind'];
    check(kind === 'door' || kind === 'window');
    const p = align(surface(raw));
    const wall = side(p);
    const center = {back:p.x-left, front:right-p.x, left:front-p.z, right:p.z-back}[wall];
    const offset = round(center-p.width/2);
    const sill = kind === 'door' ? 0 : round(p.y-floor-p.height/2);
    check(offset >= -0.05 && sill >= -0.05);
    const opening = { kind, wall, width:round(p.width), height:round(p.height),
      offset:Math.max(0,offset), sill:Math.max(0,sill) } satisfies Opening;
    check(!openingError(dimensions, opening, openings));
    openings.push(opening);
  }
  const scanned = list(scan['objects'], 256).map(raw => {
    const item = record(raw);
    const category = item['category'];
    check(typeof category === 'string' && /^[a-zA-Z]{1,40}$/.test(category));
    const p = align(surface(raw));
    const objectDepth = number(item['depth']);
    const object = { ...p, category, depth:objectDepth, hidden:false,
      x:p.x-(left+right)/2, z:p.z-(front+back)/2, y:p.y-floor };
    check(objectDepth > 0 && insideRoom(object,dimensions));
    return object;
  });
  return { ...EMPTY_ROOM, ...dimensions, openings, scanned };
}

export function insideRoom(item: ScanObject, room: Pick<Room,'width'|'height'|'depth'>): boolean {
  const c = Math.abs(Math.cos(item.yaw));
  const s = Math.abs(Math.sin(item.yaw));
  // Allow small tracking errors where furniture touches a wall.
  return Math.abs(item.x)+(item.width*c+item.depth*s)/2 <= room.width/2+0.2 &&
    Math.abs(item.z)+(item.width*s+item.depth*c)/2 <= room.depth/2+0.2 &&
    item.y-item.height/2 >= -0.2 && item.y+item.height/2 <= room.height+0.2;
}
