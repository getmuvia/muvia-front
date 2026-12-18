import {
  afterNextRender,
  afterRenderEffect,
  ElementRef,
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
import { insideRoom, parseScan } from '../models/room-scan';
import example from '../models/example-scan.json';
import { consumeScanSession } from '../models/scan-session';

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
  host: { '(window:hashchange)': 'receiveScan()' },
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
  protected readonly candidate = signal<Room | null>(null);
  protected readonly invalidScan = signal(false);
  readonly scanReceived = output<Room>();
  private request = 0;
  private readonly scanMessage = viewChild<ElementRef<HTMLElement>>('scanMessage');

  constructor() {
    afterRenderEffect(() => this.scanMessage()?.nativeElement.focus());
    afterNextRender(() => this.receiveScan());
  }

  protected receiveScan(): void {
    if (!location.hash.startsWith('#muvia-scan=')) return;
    const fragment = location.hash.slice(1);
    this.request++;
    this.invalidScan.set(false);
    this.pending.set(null);
    this.candidate.set(null);
    try {
      history.replaceState(history.state, '', location.pathname + location.search);
      if (fragment.length > 64100) throw new Error('Invalid scan length');
      const params = new URLSearchParams(fragment);
      const payload = params.get('muvia-scan');
      if (!payload || payload.length > 64000) throw new Error('Invalid scan length');
      const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')),
        char => char.charCodeAt(0));
      const room = parseScan(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (consumeScanSession(params.get('session'))) this.scanReceived.emit(room);
      else this.candidate.set(room);
    } catch {
      this.invalidScan.set(true);
    }
  }

  protected async readScan(input?: HTMLInputElement): Promise<void> {
    const file = input?.files?.[0];
    if (input && !file) return;
    if (input) input.value = '';
    const request = ++this.request;
    this.pending.set(null);
    this.invalidScan.set(false);
    this.candidate.set(null);
    try {
      if (file && file.size > 1_000_000) throw new Error('Scan too large');
      const json = file ? await file.text() : JSON.stringify(example);
      if (request === this.request) this.candidate.set(parseScan(json));
    } catch {
      if (request === this.request) this.invalidScan.set(true);
    }
  }

  protected toggleScan(index?: number): void {
    this.room.update(room => ({
      ...room,
      scanned: room.scanned?.map((item, i) =>
        index === undefined || i === index ? { ...item, hidden: index === undefined || !item.hidden } : item),
    }));
  }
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
    this.request++;
    this.candidate.set(null);
    this.invalidScan.set(false);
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
    this.replaceRoom(TEMPLATES[name]);
  }

  protected replaceRoom(room: Room): void {
    this.resetDraft(room);
    this.room.set(room);
    this.templateApplied.emit();
  }

  resetDraft(room: Room): void {
    this.request++;
    this.invalidScan.set(false);
    this.candidate.set(null);
    this.openings().cancel();
    this.values.set(dimensionsOf(room));
    this.error.set(null);
    this.pending.set(null);
  }

  protected resize(key: keyof RoomDimensions, value: string): void {
    this.values.update((values) => ({ ...values, [key]: value }));
    const { width, depth, height } = this.values();
    const dimensions = { width: metres(width), depth: metres(depth), height: metres(height) };
    this.error.set(dimensionError(dimensions, this.room().openings));
    if (!this.error() && (this.furniture().some((piece) => !fitsRoom(dimensions, piece)) ||
        this.room().scanned?.some(item => !insideRoom(item, dimensions)))) {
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
