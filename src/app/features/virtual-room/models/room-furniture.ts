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

const CLEARANCE = 0.14;

export function transformedSize(item: PlacedFurniture): PlacedFurniture['footprint'] {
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
): readonly [number, number, number] {
  const maxX = Math.max(0, room.width / 2 - footprint[0] / 2);
  const maxZ = Math.max(0, room.depth / 2 - footprint[2] / 2);
  return [clamp(x, -maxX, maxX), 0, clamp(z, -maxZ, maxZ)];
}

function overlapsFootprint(
  x: number,
  z: number,
  footprint: readonly [number, number, number],
  existing: readonly PlacedFurniture[],
): boolean {
  return existing.some((item) => {
    const [width, , depth] = transformedSize(item);
    const minDx = (footprint[0] + width) / 2 + CLEARANCE;
    const minDz = (footprint[2] + depth) / 2 + CLEARANCE;
    return Math.abs(x - item.position[0]) < minDx && Math.abs(z - item.position[2]) < minDz;
  });
}

export function findFloorPlacement(
  room: RoomDimensions,
  footprint: readonly [number, number, number],
  existing: readonly PlacedFurniture[],
  target?: FloorPoint,
): readonly [number, number, number] {
  if (target) {
    return clampFurniturePosition(room, footprint, target.x, target.z);
  }

  const origin = clampFurniturePosition(room, footprint, 0, 0);
  if (!overlapsFootprint(origin[0], origin[2], footprint, existing)) {
    return origin;
  }

  const maxX = Math.max(0, room.width / 2 - footprint[0] / 2);
  const maxZ = Math.max(0, room.depth / 2 - footprint[2] / 2);
  const stepX = Math.max(0.45, footprint[0] + CLEARANCE);
  const stepZ = Math.max(0.45, footprint[2] + CLEARANCE);

  for (let ring = 1; ring <= 8; ring++) {
    for (let gz = -ring; gz <= ring; gz++) {
      for (let gx = -ring; gx <= ring; gx++) {
        if (Math.abs(gx) !== ring && Math.abs(gz) !== ring) continue;
        const candidateX = gx * stepX;
        const candidateZ = gz * stepZ;
        if (Math.abs(candidateX) > maxX + 1e-4 || Math.abs(candidateZ) > maxZ + 1e-4) continue;
        const [x, , z] = clampFurniturePosition(room, footprint, candidateX, candidateZ);
        if (!overlapsFootprint(x, z, footprint, existing)) {
          return [x, 0, z];
        }
      }
    }
  }

  const index = existing.length;
  const fallbackX = ((index % 5) - 2) * 0.25;
  const fallbackZ = ((Math.floor(index / 5) % 5) - 2) * 0.25;
  return clampFurniturePosition(room, footprint, fallbackX, fallbackZ);
}
