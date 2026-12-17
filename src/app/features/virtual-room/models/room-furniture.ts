import type { ProductSummary } from '@core/models/product/product-summary';
import type { RoomDimensions } from './room';

export type CatalogModelStatus = 'checking' | 'available' | 'unavailable';

export interface RoomProductItem
  extends Pick<ProductSummary, 'id' | 'title' | 'price' | 'currencyCode' | 'primaryImage'> {
  readonly modelUrl: string;
}

export interface PlacedFurniture {
  readonly instanceId: string;
  readonly product: RoomProductItem;
  /** World coordinates in metres. Y is the height above the finished floor. */
  readonly position: readonly [number, number, number];
  readonly rotation: number;
  readonly scale: number;
  readonly locked: boolean;
  /** Authored GLB bounding box [width, height, depth] in metres. */
  readonly footprint: readonly [number, number, number];
}

export interface FloorPoint {
  readonly x: number;
  readonly z: number;
}

const WALL_SNAP = 0.05;

export function transformedSize(item: Pick<PlacedFurniture, 'rotation' | 'scale' | 'footprint'>): PlacedFurniture['footprint'] {
  const [width, height, depth] = item.footprint;
  const radians = item.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians)) * item.scale;
  const sin = Math.abs(Math.sin(radians)) * item.scale;
  return [width * cos + depth * sin, height * item.scale, width * sin + depth * cos];
}

export function fitFurniture(room: RoomDimensions, item: PlacedFurniture): PlacedFurniture {
  const size = transformedSize(item);
  const [x, y, z] = item.position;
  const [left, , front] = clampFurniturePosition(room, size, x, z);
  const elevation = clamp(y, 0, Math.max(0, room.height - size[1]));
  if (left === x && elevation === y && front === z) return item;
  return { ...item, position: [left, elevation, front] };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max) || 0;
}

export function clampFurniturePosition(
  room: RoomDimensions,
  footprint: readonly [number, number, number],
  x: number,
  z: number,
  snap = false,
): readonly [number, number, number] {
  const maxX = Math.max(0, room.width / 2 - footprint[0] / 2);
  const maxZ = Math.max(0, room.depth / 2 - footprint[2] / 2);
  const bounded = (value: number, limit: number) =>
    snap && value !== 0 && limit - Math.abs(value) <= WALL_SNAP
      ? Math.sign(value) * limit
      : clamp(value, -limit, limit);
  return [bounded(x, maxX), 0, bounded(z, maxZ)];
}
