import { ChangeDetectionStrategy, Component, computed, model, signal } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { oppositeSide, WALLS, wallLength, type Opening, type Room, type Wall } from '../models/room';
import { centimetres, metres, openingError } from '../models/room-validation';

interface OpeningDraft {
  index: number;
  kind: Opening['kind'];
  wall: Wall;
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
  readonly opposite = model.required<boolean>();
  protected readonly draft = signal<OpeningDraft | null>(null);
  readonly editing = computed(() => this.draft() !== null);
  protected readonly walls = WALLS;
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
      wall: draft.wall,
      width: metres(draft.width),
      height: metres(draft.height),
      offset: metres(draft.offset),
      sill: metres(draft.sill),
    };
  });

  protected readonly error = computed(() => {
    const opening = this.candidate();
    if (!opening) return null;
    const index = this.draft()?.index;
    const others = this.room().openings.filter((_, i) => i !== index);
    return openingError(this.room(), opening, others);
  });

  protected wallLabel(wall: Wall) {
    return `virtualRoom.${wall}` as const;
  }

  protected length(wall: Wall): string {
    return centimetres(wallLength(this.room(), wall));
  }

  protected add(kind: Opening['kind']): void {
    const door = kind === 'door';
    const wall: Wall = this.opposite() ? 'front' : 'back';
    const span = wallLength(this.room(), wall);
    const width = Math.min(door ? 0.9 : 1.2, span);
    const sill = door ? 0 : floorMillimetres(Math.min(0.9, this.room().height / 2));
    this.edit({
      kind,
      wall,
      width,
      sill,
      height: Math.min(door ? 2.1 : 1.2, this.room().height - sill),
      offset: floorMillimetres((span - width) / 2),
    });
  }

  protected edit(opening: Opening, index = -1): void {
    this.opposite.set(oppositeSide(opening.wall));
    this.draft.set({
      index,
      kind: opening.kind,
      wall: opening.wall,
      width: centimetres(opening.width),
      height: centimetres(opening.height),
      offset: centimetres(opening.offset),
      sill: centimetres(opening.sill),
    });
  }

  protected changeWall(wall: Wall): void {
    this.opposite.set(oppositeSide(wall));
    this.draft.update((d) => d && { ...d, wall });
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
    this.opposite.set(oppositeSide(opening.wall));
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
