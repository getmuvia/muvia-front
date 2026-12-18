import { computed, Injectable, signal } from '@angular/core';
import { fitsOutline, fitsRoom, freePositions, inspectLayout } from '../models/spatial-layout';
import { EMPTY_ROOM, type Room, type RoomDimensions } from '../models/room';
import {
  clampFurniturePosition,
  fitFurniture,
  transformedSize,
  type FloorPoint,
  type PlacedFurniture,
  type RoomProductItem,
} from '../models/room-furniture';

interface Layout {
  readonly items: readonly PlacedFurniture[];
  readonly selection: string | null;
}

const EMPTY: Layout = { items: [], selection: null };
const HISTORY_LIMIT = 80;

@Injectable()
export class FurnitureEditor {
  readonly budget = signal<number | null>(null);
  private readonly layout = signal(EMPTY);
  private readonly past = signal<readonly Layout[]>([]);
  private readonly future = signal<readonly Layout[]>([]);
  private initial: Layout | null = null;
  private wheel?: { layout: Layout; time: number; degrees: number; recorded: boolean };
  private readonly dimensions = signal<Room>(EMPTY_ROOM);
  private sequence = 0;

  readonly items = computed(() => this.layout().items);
  readonly focused = computed(() => {
    const { items, selection } = this.layout();
    return items.find((item) => item.instanceId === selection);
  });
  // Locked furniture stays in the toolbar but never receives scene gestures.
  readonly selected = computed(() => {
    const item = this.focused();
    return item?.locked ? undefined : item;
  });
  readonly notice = signal<'virtualRoom.tooLarge' | 'virtualRoom.noSpace' | null>(null);
  readonly spatial = computed(() => inspectLayout(this.dimensions(), this.items(), this.focused()?.instanceId));

  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);
  readonly maxElevation = computed(() => {
    const item = this.focused();
    if (!item) return 0;
    const clearance = this.dimensions().height - transformedSize(item)[1];
    return Math.max(0, Math.floor(clearance * 100 + 1e-6));
  });

  resize(room: RoomDimensions & Partial<Room>): void {
    const old = this.dimensions();
    const next = { ...old, ...room, outline: room.outline, measuredWalls: room.measuredWalls };
    if (!this.items().every((item) => fitsRoom(next, item))) return;
    this.dimensions.set(next);
    if (old.width === next.width && old.height === next.height && old.depth === next.depth) return;
    this.finish();
    const compatible = (layout: Layout) => layout.items.every((item) => fitsRoom(next, item));
    this.past.update((history) => history.filter(compatible));
    this.future.update((history) => history.filter(compatible));
    this.restore(this.layout());
  }

  clear(): void {
    this.notice.set(null);
    this.wheel = undefined;
    this.initial = null;
    this.layout.set(EMPTY);
    this.past.set([]);
    this.future.set([]);
  }

  select(id: string | null): void {
    this.notice.set(null);
    if (id === this.layout().selection) return;
    if (id && !this.items().some((item) => item.instanceId === id)) return;
    this.finish();
    this.layout.update((layout) => ({ ...layout, selection: id }));
  }

  add(product: RoomProductItem, footprint: PlacedFurniture['footprint'], target?: FloorPoint): void {
    this.place({ product, footprint, position: [0, 0, 0], rotation: 0, scale: 1, locked: false }, target);
  }

  duplicate(): void {
    const item = this.selected();
    if (item) this.place(item);
  }

  suggestions(): FloorPoint[] {
    const item = this.selected();
    if (!item) return [];
    const others = this.items().filter((entry) => entry !== item);
    return freePositions(this.dimensions(), item, others, 6)
      .filter(({ x, z }) => Math.hypot(item.position[0] - x, item.position[2] - z) > 0.01);
  }

  private place(piece: Omit<PlacedFurniture, 'instanceId'>, target?: FloorPoint): void {
    const room = this.dimensions();
    if (!fitsRoom(room, piece)) {
      this.notice.set('virtualRoom.tooLarge');
      return;
    }
    const point = target ?? freePositions(room, piece, this.items())[0];
    if (!point) {
      this.notice.set('virtualRoom.noSpace');
      return;
    }
    const [x, , z] = clampFurniturePosition(room, transformedSize(piece), point.x, point.z, !!target);
    const position = [x, piece.position[1], z] as const;
    if (!fitsOutline(room, { ...piece, position })) {
      this.notice.set('virtualRoom.noSpace');
      return;
    }
    this.insert({ ...piece, position });
  }

  remove(id: string): void {
    this.finish();
    const { items, selection } = this.layout();
    if (!items.some((item) => item.instanceId === id && !item.locked)) return;
    this.commit({
      items: items.filter((item) => item.instanceId !== id),
      selection: selection === id ? null : selection,
    });
  }

  toggleLock(id: string): void {
    this.finish();
    const item = this.items().find((entry) => entry.instanceId === id);
    if (!item) return;
    const selection = this.layout().selection;
    this.commit({
      items: this.items().map((entry) => entry === item ? { ...item, locked: !item.locked } : entry),
      selection: item.locked ? id : selection,
    });
  }

  // Pointer drags and slider changes each form a single history entry.
  begin(): void {
    this.wheel = undefined;
    this.initial ??= this.layout();
  }

  finish(cancel = false): void {
    const before = this.initial;
    this.initial = null;
    if (!before || before === this.layout()) return;
    if (cancel) this.layout.set(before);
    else this.record(before);
  }

  move(x: number, z: number, snap = true): void {
    const item = this.selected();
    if (!item) return;
    const [left, , front] = clampFurniturePosition(this.dimensions(), transformedSize(item), x, z, snap);
    this.transform({ ...item, position: [left, item.position[1], front] });
  }

  adjust(property: 'rotation' | 'scale' | 'elevation', value: number): void {
    const item = this.selected();
    if (!item || !Number.isFinite(value)) return;
    if (property === 'elevation') {
      this.transform({ ...item, position: [item.position[0], value / 100, item.position[2]] });
    } else if (property === 'rotation') {
      this.transform({ ...item, rotation: value });
    } else if (value > 0) {
      this.transform({ ...item, scale: value / 100 });
    }
  }

  rotateByWheel(delta: number, time: number): void {
    const item = this.selected();
    if (!item || this.initial) return;
    // Accumulate fractional trackpad input and undo one continuous scroll at a time.
    const previous = this.wheel;
    const continuing = previous && previous.layout === this.layout() && time - previous.time < 250;
    const degrees = (continuing ? previous.degrees : item.rotation) + delta;
    const rotation = ((Math.round(degrees) % 360) + 360) % 360;
    const recorded = continuing && previous.recorded;
    this.transform({ ...item, rotation }, recorded);
    this.wheel = {
      layout: this.layout(),
      time,
      degrees,
      recorded: recorded || this.selected() !== item,
    };
  }

  undo(): void {
    this.travel(this.past, this.future);
  }

  redo(): void {
    this.travel(this.future, this.past);
  }

  private insert(piece: Omit<PlacedFurniture, 'instanceId'>): void {
    this.finish();
    const instanceId = `${piece.product.id}-${++this.sequence}`;
    this.commit({ items: [...this.items(), { ...piece, instanceId }], selection: instanceId });
  }

  private transform(candidate: PlacedFurniture, grouped = false): void {
    if (!fitsRoom(this.dimensions(), candidate)) {
      this.notice.set('virtualRoom.tooLarge');
      return;
    }
    this.notice.set(null);
    const next = fitFurniture(this.dimensions(), candidate);
    if (!fitsOutline(this.dimensions(), next)) return;
    const item = this.selected();
    if (!item || item.locked) return;
    if (
      item.scale === next.scale &&
      item.rotation === next.rotation &&
      item.position.every((value, i) => value === next.position[i])
    ) return;
    this.commit({
      items: this.items().map((entry) => entry === item ? next : entry),
      selection: item.instanceId,
    }, grouped);
  }

  openProject(room: Room, items: readonly PlacedFurniture[], budget: number | null): void {
    this.clear();
    this.dimensions.set(room);
    this.budget.set(budget);
    this.layout.set({
      items: items.map(item => ({ ...item, instanceId: `${item.product.id}-${++this.sequence}` })),
      selection: null,
    });
  }

  applyDesign(items: readonly PlacedFurniture[]): void {
    this.commit({ items, selection: null });
  }

  private commit(next: Layout, grouped = false): void {
    this.notice.set(null);
    if (!this.initial && !grouped) this.record(this.layout());
    this.layout.set(next);
  }

  private record(previous: Layout): void {
    this.past.update((list) => [...list.slice(1 - HISTORY_LIMIT), previous]);
    this.future.set([]);
  }

  private travel(from: typeof this.past, to: typeof this.future): void {
    this.finish();
    const previous = from().at(-1);
    if (!previous) return;
    to.update((list) => [...list, this.layout()]);
    from.update((list) => list.slice(0, -1));
    this.restore(previous);
  }

  private restore(layout: Layout): void {
    this.notice.set(null);
    const items = layout.items.map((item) => fitFurniture(this.dimensions(), item));
    this.layout.set({ ...layout, items });
  }
}
