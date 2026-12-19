import type { Vector3Tuple } from 'three';

/** Interior distances in metres. The finished floor is centred at the origin, Y points up. */
export interface RoomDimensions {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

export const WALLS = ['back', 'left', 'front', 'right'] as const;
export const FINISHES = ['canvas', 'line', 'link', 'graphite'] as const;
export const FLOOR_TYPES = ['tile', 'plank', 'smooth'] as const;
export const VIEW_MODES = ['perspective', 'top', 'first-person'] as const;

export type Wall = (typeof WALLS)[number];
export type ViewMode = (typeof VIEW_MODES)[number];
export type DragMode = 'orbit' | 'pan';

export interface Opening {
  readonly edge?: number;
  readonly kind: 'door' | 'window';
  readonly wall: Wall;
  /** Distance from the left edge when facing the wall from inside the room. */
  readonly offset: number;
  readonly width: number;
  readonly height: number;
  readonly sill: number;
}

export interface Room extends RoomDimensions {
  readonly measuredWalls?: readonly import('./room-outline').MeasuredWall[];
  readonly outline?: import('./room-outline').Outline;
  readonly omittedScanItems?: number;
  readonly scanned?: readonly import('./room-scan').ScanObject[];
  readonly openings: readonly Opening[];
  readonly wallColor: (typeof FINISHES)[number];
  readonly floorColor: (typeof FINISHES)[number];
  readonly floorType: (typeof FLOOR_TYPES)[number];
}

export const EMPTY_ROOM: Room = {
  width: 4,
  depth: 3,
  height: 2.6,
  openings: [],
  wallColor: 'canvas',
  floorColor: 'canvas',
  floorType: 'tile',
};

export const TEMPLATES = {
  empty: EMPTY_ROOM,
  bedroom: {
    ...EMPTY_ROOM,
    width: 3.6,
    depth: 3.2,
    floorType: 'plank',
    openings: [
      { kind: 'door', wall: 'left', offset: 0.25, width: 0.85, height: 2.1, sill: 0 },
      { kind: 'window', wall: 'back', offset: 1, width: 1.6, height: 1.2, sill: 0.9 },
    ],
  },
  living: {
    ...EMPTY_ROOM,
    width: 5.5,
    depth: 4,
    height: 2.8,
    floorColor: 'canvas',
    openings: [
      { kind: 'door', wall: 'back', offset: 4.1, width: 1, height: 2.2, sill: 0 },
      { kind: 'window', wall: 'left', offset: 0.6, width: 2.8, height: 1.8, sill: 0.5 },
    ],
  },
  office: {
    ...EMPTY_ROOM,
    width: 3.2,
    depth: 2.8,
    floorType: 'smooth',
    wallColor: 'line',
    openings: [
      { kind: 'door', wall: 'left', offset: 0.2, width: 0.8, height: 2.1, sill: 0 },
      { kind: 'window', wall: 'back', offset: 0.4, width: 1, height: 1.1, sill: 1 },
      { kind: 'window', wall: 'back', offset: 1.8, width: 1, height: 1.1, sill: 1 },
    ],
  },
} as const satisfies Record<string, Room>;

export function wallLength(room: RoomDimensions, wall: Wall): number {
  return wall === 'back' || wall === 'front' ? room.width : room.depth;
}

/**
 * Maps wall-local coordinates (u from left edge facing inside, y up, v inward)
 * to room world coordinates.
 */
export function wallPoint(
  room: RoomDimensions,
  wall: Wall,
  u: number,
  y: number,
  v: number,
): Vector3Tuple {
  const x = room.width / 2;
  const z = room.depth / 2;
  switch (wall) {
    case 'back':
      return [u - x, y, v - z];
    case 'front':
      return [x - u, y, z - v];
    case 'left':
      return [v - x, y, z - u];
    case 'right':
      return [x - v, y, u - z];
  }
}
