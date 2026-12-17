import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import {
  FINISHES,
  FLOOR_TYPES,
  TEMPLATES,
  type Room,
  type RoomDimensions,
  type Wall,
} from '../models/room';
import { centimetres, dimensionError, metres } from '../models/room-validation';
import { RoomOpenings } from './room-openings';
import type { PlacedFurniture } from '../models/room-furniture';
import { fitsRoom } from '../models/spatial-layout';

type TemplateName = keyof typeof TEMPLATES;

function dimensionsOf(room: RoomDimensions): Record<keyof RoomDimensions, string> {
  return {
    width: centimetres(room.width),
    depth: centimetres(room.depth),
    height: centimetres(room.height),
  };
}

@Component({
  selector: 'app-room-settings',
  imports: [RoomOpenings, TranslatePipe],
  templateUrl: './room-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomSettings {
  readonly room = model.required<Room>();
  readonly furniture = input.required<readonly PlacedFurniture[]>();
  readonly focusWall = output<Wall>();
  readonly templateApplied = output<void>();
  private readonly openings = viewChild.required(RoomOpenings);
  protected readonly templates = ['empty', 'bedroom', 'living', 'office'] as const;
  protected readonly finishes = FINISHES;
  protected readonly floors = FLOOR_TYPES;
  protected readonly pending = signal<TemplateName | null>(null);
  protected readonly values = linkedSignal<Room, Record<keyof RoomDimensions, string>>({
    source: this.room,
    computation: (room, previous) => {
      if (!previous) return dimensionsOf(room);
      return {
        width:
          metres(previous.value.width) === room.width
            ? previous.value.width
            : centimetres(room.width),
        depth:
          metres(previous.value.depth) === room.depth
            ? previous.value.depth
            : centimetres(room.depth),
        height:
          metres(previous.value.height) === room.height
            ? previous.value.height
            : centimetres(room.height),
      };
    },
  });
  protected readonly error = signal<ReturnType<typeof dimensionError>>(null);
  protected readonly dimensions = [
    { key: 'width', label: 'common.width' },
    { key: 'depth', label: 'catalog.depth' },
    { key: 'height', label: 'common.height' },
  ] as const;
  protected readonly surfaces = ['wallColor', 'floorColor'] as const;

  protected label<T extends TemplateName | Room['floorType'] | 'wallColor' | 'floorColor'>(key: T) {
    return `virtualRoom.${key}` as const;
  }

  protected colorLabel(color: Room['wallColor']) {
    return `virtualRoom.color.${color}` as const;
  }

  protected selected(name: TemplateName): boolean {
    return this.room() === TEMPLATES[name];
  }

  protected choose(name: TemplateName): void {
    if (!this.openings().editing() && !this.error() && !this.furniture().length && this.selected(name)) {
      this.pending.set(null);
      return;
    }
    if (
      this.openings().editing() ||
      this.error() ||
      this.furniture().length ||
      !this.templates.some((key) => this.selected(key))
    ) {
      this.pending.set(name);
      return;
    }
    this.applyTemplate(name);
  }

  protected applyTemplate(name: TemplateName): void {
    this.openings().cancel();
    this.room.set(TEMPLATES[name]);
    this.values.set(dimensionsOf(TEMPLATES[name]));
    this.error.set(null);
    this.pending.set(null);
    this.templateApplied.emit();
  }

  protected resize(key: keyof RoomDimensions, value: string): void {
    this.values.update((values) => ({ ...values, [key]: value }));
    const { width, depth, height } = this.values();
    const dimensions = { width: metres(width), depth: metres(depth), height: metres(height) };
    this.error.set(dimensionError(dimensions, this.room().openings));
    if (!this.error() && this.furniture().some((piece) => !fitsRoom(dimensions, piece))) {
      this.error.set('virtualRoom.resizeFurniture');
    }
    if (!this.error()) this.room.update((room) => ({ ...room, ...dimensions }));
  }

  protected restoreSize(): void {
    this.values.set(dimensionsOf(this.room()));
    this.error.set(null);
  }

  protected paint(surface: 'wallColor' | 'floorColor', color: Room['wallColor']): void {
    this.room.update((room) => ({ ...room, [surface]: color }));
  }

  protected layFloor(floorType: Room['floorType']): void {
    this.room.update((room) => ({ ...room, floorType }));
  }
}
