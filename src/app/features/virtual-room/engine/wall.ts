import type { Opening } from '../models/room';

const SKIRTING_HEIGHT = 0.08;
const SKIRTING_DEPTH = 0.015;
export const WALL_THICKNESS = 0.12;

export type WallBlock = (
  surface: 'wall' | 'trim',
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
) => void;

/** Split at jambs, then fill only the solid vertical spans in each strip. */
export function buildWall(
  length: number,
  height: number,
  openings: readonly Opening[],
  block: WallBlock,
): void {
  const cuts = new Set([0, length]);
  for (const opening of openings) {
    cuts.add(opening.offset);
    cuts.add(opening.offset + opening.width);
    frame(opening, block);
  }
  const edges = [...cuts].sort((a, b) => a - b);
  const sorted = [...openings].sort((a, b) => a.sill - b.sill);

  for (let i = 1; i < edges.length; i++) {
    const width = edges[i] - edges[i - 1];
    if (width < 0.0005) continue;
    const x = edges[i] - width / 2;
    let bottom = 0;
    for (const opening of sorted) {
      if (x < opening.offset || x > opening.offset + opening.width) continue;
      solid(x, width, bottom, opening.sill, block);
      bottom = opening.sill + opening.height;
    }
    solid(x, width, bottom, height, block);
  }
}

function solid(x: number, width: number, bottom: number, top: number, block: WallBlock): void {
  if (top - bottom < 0.0005) return;
  block('wall', x, (bottom + top) / 2, -WALL_THICKNESS / 2, width, top - bottom, WALL_THICKNESS);
  if (bottom === 0) {
    const height = Math.min(SKIRTING_HEIGHT, top);
    block('trim', x, height / 2, SKIRTING_DEPTH / 2, width, height, SKIRTING_DEPTH);
  }
}

function frame({ kind, offset, width, sill, height }: Opening, block: WallBlock): void {
  const rail = Math.min(0.04, width / 6, height / 6);
  const depth = WALL_THICKNESS + SKIRTING_DEPTH;
  const z = -WALL_THICKNESS / 2;
  const midX = offset + width / 2;
  const midY = sill + height / 2;
  for (const x of [offset + rail / 2, offset + width - rail / 2]) {
    block('trim', x, midY, z, rail, height, depth);
  }
  block('trim', midX, sill + height - rail / 2, z, width - 2 * rail, rail, depth);
  if (kind === 'window') {
    block('trim', midX, sill + rail / 2, z, width - 2 * rail, rail, depth);
    block('trim', midX, midY, z, rail, height - 2 * rail, depth);
  }
}
