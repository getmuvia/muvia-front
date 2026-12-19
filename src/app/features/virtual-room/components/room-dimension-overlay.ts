import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ProjectedMeasurement } from '../engine/room-measurements';

@Component({
  selector: 'app-room-dimension-overlay',
  templateUrl: './room-dimension-overlay.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomDimensionOverlay {
  readonly measurements = input.required<readonly ProjectedMeasurement[]>();
  readonly guides = input.required<boolean>();
}
