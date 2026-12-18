import type { Room } from './room';
import { fitFurniture, type PlacedFurniture } from './room-furniture';
import { fitsOutline, fitsRoom, freePositions, inspectLayout } from './spatial-layout';

// Reconcile catalog dimensions with measured GLB bounds without rescaling any model.
export function fitDesign(room: Room, items: PlacedFurniture[]): PlacedFurniture[] | null {
  const placed: PlacedFurniture[] = [];
  const result = items.slice();
  const area = (p: PlacedFurniture) => p.footprint[0] * p.footprint[2] * p.scale ** 2;
  const order = items.map((piece, index) => ({piece, index})).sort((a,b) =>
    Number(b.piece.locked) - Number(a.piece.locked) || area(b.piece) - area(a.piece));
  for (const {piece, index} of order) {
    const next = locate(room, piece, placed);
    if (!next) return null;
    placed.push(next);
    result[index] = next;
  }
  return result;
}

function locate(room: Room, piece: PlacedFurniture, placed: PlacedFurniture[]) {
  for (const turn of piece.locked ? [0] : [0, 90]) {
    const candidate = turn ? {...piece, rotation: (piece.rotation + turn) % 360} : piece;
    if (!fitsRoom(room, candidate)) continue;
    const fitted = fitFurniture(room, candidate);
    if (piece.locked && fitted !== piece) return null;
    if (fitsOutline(room, fitted) && !inspectLayout(room, [...placed, fitted]).conflicts.length) return fitted;
    if (piece.locked) return null;
    const [x,y,z] = fitted.position;
    const distance = (point: {x:number; z:number}) => Math.hypot(point.x - x, point.z - z);
    const spot = freePositions(room, fitted, placed, 32).sort((a,b) => distance(a) - distance(b))[0];
    if (spot) return {...fitted, position: [spot.x,y,spot.z] as const};
  }
  return null;
}
