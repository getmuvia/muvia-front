import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { defaultLayout, LIMIT, type Layout, type Placement } from './layout';

type PieceIndex = 0 | 1;

interface Drag {
  readonly pointerId: number;
  readonly index: PieceIndex;
  readonly startX: number;
  readonly startY: number;
  readonly origin: Placement;
  readonly metersPerPixel: number;
}

const SPAN = LIMIT * 2;
const GRID_STEP = 0.5;
const KEY_STEP = 0.1;

function coordinate(value: number): number {
  return Math.round(Math.max(-LIMIT, Math.min(LIMIT, value)) * 100) / 100;
}

@Component({
  selector: 'app-layout-editor',
  imports: [TranslatePipe],
  templateUrl: './layout-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LayoutEditor {
  readonly layout = model.required<Layout>();
  readonly separation = input.required<number>();

  private readonly preview = signal<Layout | null>(null);
  protected readonly visible = computed(() => this.preview() ?? this.layout());
  protected readonly selected = signal<PieceIndex>(0);
  protected readonly indices = [0, 1] as const;
  protected readonly ids = ['A', 'B'] as const;
  protected readonly limit = LIMIT;
  protected readonly viewBox = `${-LIMIT} ${-LIMIT} ${SPAN} ${SPAN}`;
  protected readonly lines = Array.from(
    { length: SPAN / GRID_STEP + 1 },
    (_, index) => index * GRID_STEP - LIMIT,
  );
  private drag?: Drag;

  protected percent(value: number): number {
    return ((value + LIMIT) / SPAN) * 100;
  }

  protected start(
    event: PointerEvent,
    index: PieceIndex,
    marker: HTMLButtonElement,
    grid: Element,
  ): void {
    if (this.drag || event.button !== 0) return;
    const { width } = grid.getBoundingClientRect();
    if (!width) return;
    marker.setPointerCapture(event.pointerId);
    this.selected.set(index);
    this.drag = {
      pointerId: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      origin: this.layout()[index],
      metersPerPixel: SPAN / width,
    };
  }

  protected move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    // Measure from the grab point so an off-center touch never snaps the marker to the finger.
    const x = drag.origin.x + (event.clientX - drag.startX) * drag.metersPerPixel;
    const z = drag.origin.z + (event.clientY - drag.startY) * drag.metersPerPixel;
    this.preview.set(this.positioned(drag.index, x, z));
  }

  protected end(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    // Only a completed gesture should trigger the parent's USDZ export.
    if (event.type === 'pointerup') {
      this.move(event);
      this.layout.set(this.visible());
    }
    this.drag = undefined;
    this.preview.set(null);
  }

  protected nudge(event: KeyboardEvent, index: PieceIndex): void {
    let { x, z } = this.layout()[index];
    switch (event.key) {
      case 'ArrowLeft':
        x -= KEY_STEP;
        break;
      case 'ArrowRight':
        x += KEY_STEP;
        break;
      case 'ArrowUp':
        z -= KEY_STEP;
        break;
      case 'ArrowDown':
        z += KEY_STEP;
        break;
      default:
        return;
    }
    this.selected.set(index);
    this.layout.set(this.positioned(index, x, z));
    event.preventDefault();
  }

  protected rotate(degrees: number): void {
    const index = this.selected();
    const piece = this.layout()[index];
    const yaw = (piece.yaw + degrees) % 360;
    this.layout.set(this.withPiece(index, { ...piece, yaw }));
  }

  protected reset(): void {
    this.drag = undefined;
    this.preview.set(null);
    this.selected.set(0);
    this.layout.set(defaultLayout(this.separation()));
  }

  private positioned(index: PieceIndex, x: number, z: number): Layout {
    const current = this.layout()[index];
    const next = { x: coordinate(x), z: coordinate(z), yaw: current.yaw };
    if (current.x === next.x && current.z === next.z) return this.layout();
    return this.withPiece(index, next);
  }

  private withPiece(index: PieceIndex, piece: Placement): Layout {
    const [a, b] = this.layout();
    return index === 0 ? [piece, b] : [a, piece];
  }
}
