/** Interior distances in metres. The finished floor is centred at the origin, Y points up. */
export interface RoomDimensions {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

export const EXAMPLE_ROOM: RoomDimensions = { width: 4, depth: 3, height: 2.6 };
