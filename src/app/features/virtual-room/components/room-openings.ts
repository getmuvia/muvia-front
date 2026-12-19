import { ChangeDetectionStrategy, Component, computed, model, output, signal } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { WALLS, wallLength, type Opening, type Room, type Wall } from '../models/room';
import { centimetres, metres, openingError } from '../models/room-validation';
import { segment, wallSegment } from '../models/room-outline';

interface WallOption {
  wall: Wall;
  edge?: number;
  length: number;
  height: number;
  frameOnly?: boolean;
}

interface OpeningDraft {
  index: number;
  kind: Opening['kind'];
  side: WallOption;
  width: string;
  height: string;
  offset: string;
  sill: string;
}

function floorMillimetres(value: number): number {
  return Math.floor(value * 1000) / 1000;
}

@Component({
  selector: 'app-room-openings',
  imports: [TranslatePipe],
  templateUrl: './room-openings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomOpenings {
  readonly room = model.required<Room>();
  readonly focusWall = output<Wall>();
  protected readonly draft = signal<OpeningDraft | null>(null);
  readonly editing = computed(() => this.draft() !== null);
  protected readonly walls = computed<WallOption[]>(() => {
    const room = this.room();
    if (room.measuredWalls) {
      return room.measuredWalls.map(({ a, b, height, frameOnly }, edge) => ({
        ...wallSegment(a, b), edge, height: Math.min(height, room.height), frameOnly,
      }));
    }
    if (room.outline) {
      return room.outline.map((_, edge, points) => ({
        ...segment(points, edge), edge, height: room.height,
      }));
    }
    return WALLS.map(wall => ({ wall, length: wallLength(room, wall), height: room.height }));
  });
  protected readonly available = computed(() => this.walls().filter(side =>
    !side.frameOnly || side.edge === this.room().openings[this.draft()?.index ?? -1]?.edge));
  protected readonly canAdd = computed(() => this.walls().some(w => !w.frameOnly));
  protected readonly cm = centimetres;
  protected readonly fields = [
    { name: 'width', label: 'common.width' },
    { name: 'height', label: 'common.height' },
    { name: 'offset', label: 'virtualRoom.offset' },
    { name: 'sill', label: 'virtualRoom.sill' },
  ] as const;

  protected readonly candidate = computed((): Opening | null => {
    const draft = this.draft();
    if (!draft) return null;
    return {
      kind: draft.kind,
      wall: draft.side.wall,
      ...(draft.side.edge === undefined ? {} : { edge: draft.side.edge }),
      width: metres(draft.width),
      height: metres(draft.height),
      offset: metres(draft.offset),
      sill: metres(draft.sill),
    };
  });

  protected readonly error = computed(() => {
    const opening = this.candidate();
    if (!opening) return null;
    const draft = this.draft();
    if (!draft) return null;
    const { length, height } = draft.side;
    const others = this.room().openings.filter((o, i) => i !== draft.index && o.edge === opening.edge);
    return openingError({ width: length, depth: length, height }, opening, others);
  });

  protected wallLabel(wall: Wall) {
    return `virtualRoom.${wall}` as const;
  }

  protected add(kind: Opening['kind']): void {
    const door = kind === 'door';
    const side = this.available()[0];
    if (!side) return;
    const span = side.length;
    const width = Math.min(door ? 0.9 : 1.2, span);
    const sill = door ? 0 : floorMillimetres(Math.min(0.9, side.height / 2));
    this.edit({
      kind,
      wall: side.wall,
      edge: side.edge,
      width,
      sill,
      height: Math.min(door ? 2.1 : 1.2, side.height - sill),
      offset: floorMillimetres((span - width) / 2),
    });
  }

  protected edit(opening: Opening, index = -1): void {
    const side = this.walls().find(w => w.edge === opening.edge && w.wall === opening.wall);
    if (!side) return;
    this.focusWall.emit(opening.wall);
    this.draft.set({
      index,
      kind: opening.kind,
      side,
      width: centimetres(opening.width),
      height: centimetres(opening.height),
      offset: centimetres(opening.offset),
      sill: centimetres(opening.sill),
    });
  }

  protected changeWall(side: WallOption): void {
    this.focusWall.emit(side.wall);
    this.draft.update((d) => d && { ...d, side });
  }

  protected change(field: 'width' | 'height' | 'offset' | 'sill', value: string): void {
    this.draft.update((d) => d && { ...d, [field]: value });
  }

  protected save(): void {
    const opening = this.candidate();
    const draft = this.draft();
    if (!opening || !draft || this.error()) return;
    const openings = [...this.room().openings];
    openings[draft.index < 0 ? openings.length : draft.index] = opening;
    this.room.update((room) => ({ ...room, openings }));
    this.focusWall.emit(opening.wall);
    this.draft.set(null);
  }

  cancel(): void {
    this.draft.set(null);
  }

  protected remove(index: number): void {
    this.room.update((room) => ({
      ...room,
      openings: room.openings.filter((_, i) => i !== index),
    }));
  }
}
