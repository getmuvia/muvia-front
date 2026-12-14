import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { ArItem } from '../ar-item';
import { FurnitureControls } from '../furniture-controls';
import { ArRoom } from './ar-room';

@Component({
  selector: 'app-room-controls',
  imports: [TranslatePipe, FurnitureControls],
  templateUrl: './room-controls.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomControls {
  readonly room = inject(ArRoom);
  readonly items = input.required<readonly ArItem[]>();
  readonly add = output<void>();
  readonly remove = output<string>();
}
