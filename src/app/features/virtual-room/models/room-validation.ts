import type { TranslationKey } from '@core/services/i18n/i18n';
import { wallLength, type Opening, type RoomDimensions } from './room';

export function metres(input: string): number {
  const value = input.trim().replace(',', '.');
  return /^\d+(\.\d)?$/.test(value) ? Number(value) / 100 : NaN;
}

export function centimetres(value: number): string {
  return String(Math.round(value * 1000) / 10);
}

// Compare integer millimetres so touching edges remain valid after decimal conversions.
function mm(value: number): number {
  return Math.round(value * 1000);
}

function fits(room: RoomDimensions, opening: Opening): boolean {
  const { offset, width, height, sill, wall } = opening;
  return mm(offset) + mm(width) <= mm(wallLength(room, wall)) &&
    mm(sill) + mm(height) <= mm(room.height);
}

function overlaps(a: Opening, b: Opening): boolean {
  return a.wall === b.wall &&
    mm(a.offset) < mm(b.offset) + mm(b.width) &&
    mm(b.offset) < mm(a.offset) + mm(a.width) &&
    mm(a.sill) < mm(b.sill) + mm(b.height) &&
    mm(b.sill) < mm(a.sill) + mm(a.height);
}

export function openingError(
  room: RoomDimensions,
  opening: Opening,
  others: readonly Opening[],
): TranslationKey | null {
  const { offset, width, height, sill } = opening;
  if (![offset, width, height, sill].every(Number.isFinite) ||
      mm(width) < 100 || mm(height) < 100 || mm(offset) < 0 || mm(sill) < 0) {
    return 'virtualRoom.invalidOpening';
  }
  if (!fits(room, opening)) return 'virtualRoom.outside';
  if (others.some((other) => overlaps(opening, other))) return 'virtualRoom.overlap';
  return null;
}

export function dimensionError(
  room: RoomDimensions,
  openings: readonly Opening[],
): TranslationKey | null {
  const validRange = [room.width, room.depth, room.height].every(
    (value) => Number.isFinite(value) && mm(value) >= 1000 && mm(value) <= 100_000,
  );
  if (!validRange) {
    return 'virtualRoom.invalidRoom';
  }
  if (openings.some((opening) => !fits(room, opening))) return 'virtualRoom.resizeConflict';
  return null;
}
