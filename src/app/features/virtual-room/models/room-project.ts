import { FINISHES, FLOOR_TYPES, WALLS, type Opening, type Room } from './room';
import type { PlacedFurniture, RoomProductItem } from './room-furniture';
import { insideRoom, type ScanObject } from './room-scan';
import { dimensionError, openingError } from './room-validation';
import { segment, validOutline, wallSegment } from './room-outline';

interface StoredPiece {
  product: Pick<RoomProductItem, 'id' | 'title' | 'price' | 'currencyCode'>;
  position: PlacedFurniture['position'];
  rotation: number;
  scale: number;
  locked: boolean;
}

export interface RoomProject {
  format: 'muvia.project.v1';
  name: string;
  room: Room;
  original: Room;
  items: StoredPiece[];
  budget: number | null;
}

export function projectSnapshot(
  name: string, room: Room, original: Room, items: readonly PlacedFurniture[], budget: number | null,
): RoomProject {
  return {
    format: 'muvia.project.v1', name, room, original, budget,
    items: items.map(({ product: { id, title, price, currencyCode }, position, rotation, scale, locked }) =>
      ({ product: { id, title, price, currencyCode }, position, rotation, scale, locked })),
  };
}

function requireValid(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid room project');
}

function object(value: unknown): Record<string, unknown> {
  requireValid(value && typeof value === 'object' && !Array.isArray(value));
  return { ...value };
}

function list(value: unknown, max: number): unknown[] {
  requireValid(Array.isArray(value) && value.length <= max);
  return value;
}

function numeric(value: unknown, min = -500, max = 500): number {
  requireValid(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max);
  return value;
}

function flag(value: unknown): boolean {
  requireValid(typeof value === 'boolean');
  return value;
}

function text(value: unknown, max: number): string {
  requireValid(typeof value === 'string' && value.length <= max);
  return value;
}

function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  const result = choices.find(option => option === value);
  requireValid(result);
  return result;
}

function readRoom(value: unknown): Room {
  const data = object(value);
  const openings: Opening[] = [];
  const room = {
    width: numeric(data['width'], 1, 100),
    height: numeric(data['height'], 1, 100),
    depth: numeric(data['depth'], 1, 100),
    wallColor: choice(data['wallColor'], FINISHES),
    floorColor: choice(data['floorColor'], FINISHES),
    floorType: choice(data['floorType'], FLOOR_TYPES),
    openings,
  };
  requireValid(!dimensionError(room, []));
  function readPoint(value: unknown) {
    const point = object(value);
    return {
      x: numeric(point['x'], -room.width / 2 - 0.002, room.width / 2 + 0.002),
      z: numeric(point['z'], -room.depth / 2 - 0.002, room.depth / 2 + 0.002),
    };
  }
  const outline = data['outline'] === undefined ? undefined : list(data['outline'], 256).map(readPoint);
  if (outline) requireValid(validOutline(outline));
  const measuredWalls = data['measuredWalls'] === undefined ? undefined :
    list(data['measuredWalls'], 192).map(raw => {
      const wall = object(raw);
      const a = readPoint(wall['a']);
      const b = readPoint(wall['b']);
      requireValid(wallSegment(a,b).length > 0.001);
      return { a, b, height: numeric(wall['height'], 0.001, 100),
        ...(wall['frameOnly'] === true ? { frameOnly: true } : {}) };
    });
  const omittedScanItems = numeric(data['omittedScanItems'] ?? 0, 0, 320);
  const restored = { ...room, ...(outline ? { outline } : {}),
    ...(measuredWalls ? { measuredWalls } : {}),
    ...(omittedScanItems ? { omittedScanItems } : {}) };
  for (const raw of list(data['openings'], 100)) {
    const entry = object(raw);
    const edges = measuredWalls ?? outline;
    const edge = edges ? numeric(entry['edge'], 0, edges.length - 1) : undefined;
    requireValid(edge === undefined || Number.isInteger(edge));
    const wall = edge === undefined ? undefined : measuredWalls?.[edge];
    const section = wall ? wallSegment(wall.a, wall.b) :
      outline && edge !== undefined ? segment(outline, edge) : undefined;
    const opening: Opening = {
      ...(edge === undefined ? {} : { edge }),
      wall: choice(entry['wall'], WALLS),
      kind: choice(entry['kind'], ['window', 'door'] as const),
      offset: numeric(entry['offset'], 0),
      width: numeric(entry['width'], 0.1),
      height: numeric(entry['height'], 0.1),
      sill: numeric(entry['sill'], 0),
    };
    const bounds = section ? { width: section.length, depth: section.length, height: room.height } : room;
    requireValid(!section || section.wall === opening.wall);
    requireValid(!openingError(bounds, opening, openings.filter(o => o.edge === edge)));
    openings.push(opening);
  }
  if (data['scanned'] === undefined) return restored;
  const scanned = list(data['scanned'], 256).map(raw => {
    const entry = object(raw);
    const item: ScanObject = {
      category: text(entry['category'], 40),
      width: numeric(entry['width'], Number.MIN_VALUE),
      height: numeric(entry['height'], Number.MIN_VALUE),
      depth: numeric(entry['depth'], Number.MIN_VALUE),
      x: numeric(entry['x']),
      y: numeric(entry['y']),
      z: numeric(entry['z']),
      yaw: numeric(entry['yaw'], -1000, 1000),
      hidden: flag(entry['hidden']),
    };
    requireValid(/^[a-zA-Z]+$/.test(item.category) && insideRoom(item, room));
    return item;
  });
  return { ...restored, scanned };
}

function readPiece(raw: unknown): StoredPiece {
  const entry = object(raw);
  const product = object(entry['product']);
  const id = text(product['id'], 128);
  const currencyCode = text(product['currencyCode'], 3);
  requireValid(/^[a-zA-Z0-9_-]+$/.test(id) && /^[A-Z]{3}$/.test(currencyCode));
  const position = list(entry['position'], 3);
  return {
    product: {
      id, currencyCode,
      title: text(product['title'], 500),
      price: numeric(product['price'], 0, Number.MAX_SAFE_INTEGER),
    },
    position: [numeric(position[0]), numeric(position[1], 0), numeric(position[2])],
    rotation: numeric(entry['rotation'], -3600, 3600),
    scale: numeric(entry['scale'], 0.001, 100),
    locked: flag(entry['locked']),
  };
}

export function parseProject(json: string): RoomProject {
  requireValid(json.length <= 1_000_000);
  const data = object(JSON.parse(json));
  requireValid(data['format'] === 'muvia.project.v1');
  return {
    format: 'muvia.project.v1',
    name: text(data['name'], 80),
    room: readRoom(data['room']),
    original: readRoom(data['original']),
    items: list(data['items'], 200).map(readPiece),
    budget: data['budget'] === null ? null : numeric(data['budget'], 0, Number.MAX_SAFE_INTEGER),
  };
}
