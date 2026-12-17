import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { MoveDirection } from '../engine/room-first-person';
import type { DragMode, ViewMode } from '../models/room';

export interface HoldMoveEvent {
  readonly direction: MoveDirection;
  readonly active: boolean;
}

@Component({
  selector: 'app-room-viewer-controls',
  imports: [TranslatePipe],
  templateUrl: './room-viewer-controls.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomViewerControls {
  readonly viewMode = input.required<ViewMode>();
  readonly dragMode = input.required<DragMode>();
  readonly showDimensions = input.required<boolean>();
  readonly fullscreen = input.required<boolean>();
  readonly ready = input.required<boolean>();

  readonly viewModeChange = output<ViewMode>();
  readonly dragModeChange = output<DragMode>();
  readonly zoom = output<1 | -1>();
  readonly resetView = output<void>();
  readonly toggleDimensions = output<void>();
  readonly toggleFullscreen = output<void>();
  readonly stepMove = output<MoveDirection>();
  readonly holdMove = output<HoldMoveEvent>();

  protected readonly modes = [
    { id: 'perspective', icon: 'view_in_ar', label: 'virtualRoom.perspective' },
    { id: 'top', icon: 'grid_view', label: 'virtualRoom.topView' },
    { id: 'first-person', icon: 'directions_walk', label: 'virtualRoom.firstPerson' },
  ] as const;

  private activeHold: MoveDirection | null = null;
  private holdStartedAt = 0;

  protected startHold(direction: MoveDirection): void {
    this.activeHold = direction;
    this.holdStartedAt = Date.now();
    this.holdMove.emit({ direction, active: true });
  }

  protected endHold(direction: MoveDirection): void {
    if (this.activeHold !== direction) return;
    this.activeHold = null;
    this.holdMove.emit({ direction, active: false });
  }

  protected tapMove(direction: MoveDirection): void {
    const heldDuration = this.holdStartedAt ? Date.now() - this.holdStartedAt : 0;
    this.holdStartedAt = 0;
    if (heldDuration > 180) return;
    this.stepMove.emit(direction);
  }
}
