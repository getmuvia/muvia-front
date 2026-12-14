import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { FurnitureEditor } from './furniture-editor';

@Component({
  selector: 'app-furniture-controls',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let controls = editor();
    @if (controls.active(); as model) {
      <div class="flex items-center gap-2 type-caption">
        <span class="min-w-0 flex-1 truncate font-semibold" role="status">
          {{ model.item.title }}
        </span>
        <button
          type="button"
          class="flex min-h-11 items-center gap-1 px-2 tabular-nums"
          [attr.aria-label]="'arSpace.resetScale' | translate: { value: controls.scalePercent() }"
          (click)="controls.setScale(1)"
        >
          {{ controls.scalePercent() }}%
          <span class="material-symbols-outlined icon-sm" aria-hidden="true">refresh</span>
        </button>
        <button
          type="button"
          class="flex min-h-11 items-center gap-1 px-2"
          [class.bg-paper]="adjustingHeight()"
          [attr.aria-expanded]="adjustingHeight()"
          (click)="adjustingHeight.set(!adjustingHeight())"
        >
          <span class="material-symbols-outlined icon-sm" aria-hidden="true">straighten</span>
          {{ 'arSpace.height' | translate }}
        </button>
      </div>
      @if (adjustingHeight()) {
        <div class="flex items-center gap-3 type-caption">
          <input
            type="range"
            class="h-11 min-w-0 flex-1 touch-none accent-ink"
            [attr.aria-label]="'arSpace.height' | translate"
            [attr.aria-valuetext]="controls.heightCm() + ' cm'"
            [min]="controls.minHeightCm"
            [max]="controls.maxHeightCm"
            [value]="controls.heightCm()"
            (input)="controls.setHeight($event.target.valueAsNumber)"
          />
          <span class="tabular-nums">{{ controls.heightCm() }} cm</span>
          <button class="min-h-11 font-medium underline" type="button" (click)="controls.setHeight(0)">
            {{ 'arSpace.ground' | translate }}
          </button>
        </div>
      } @else {
        <p class="py-1 text-center type-caption">{{ 'arSpace.gestures' | translate }}</p>
      }
    }
  `,
})
export class FurnitureControls {
  readonly editor = input.required<FurnitureEditor>();
  protected readonly adjustingHeight = signal(false);
}
