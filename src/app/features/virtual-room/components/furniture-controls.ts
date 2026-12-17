import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { I18nService } from '@core/services/i18n/i18n';
import { formatDimensionCm } from '@core/models/product/product-dimension-filter';
import { FurnitureEditor } from '../services/furniture-editor';

@Component({
  selector: 'app-furniture-controls',
  imports: [TranslatePipe],
  templateUrl: './furniture-controls.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FurnitureControls {
  readonly suggesting = input(false);
  readonly toggleSuggestions = output<void>();
  protected readonly editor = inject(FurnitureEditor);
  private readonly i18n = inject(I18nService);
  protected readonly distances = computed(() => this.editor.spatial().distances.map(({ index, metres }) => ({
    index, cm: formatDimensionCm(metres * 100, this.i18n.language()),
  })));
  protected readonly dimensions = computed(() => {
    const item = this.editor.focused();
    const cm = (axis: number) => item
      ? formatDimensionCm(item.footprint[axis] * item.scale * 100, this.i18n.language())
      : '—';
    return [
      { label: 'common.width', value: cm(0) },
      { label: 'catalog.depth', value: cm(2) },
      { label: 'common.height', value: cm(1) },
    ] as const;
  });
  protected readonly adjustments = computed(() => {
    const item = this.editor.focused();
    return [
      {
        key: 'rotation',
        label: 'virtualRoom.rotation',
        min: 0,
        max: 360,
        value: item?.rotation ?? 0,
        unit: '°',
      },
      {
        key: 'scale',
        label: 'virtualRoom.scale',
        min: 10,
        max: 300,
        value: Math.round((item?.scale ?? 1) * 100),
        unit: '%',
      },
      {
        key: 'elevation',
        label: 'virtualRoom.elevation',
        min: 0,
        max: this.editor.maxElevation(),
        value: Math.min(this.editor.maxElevation(), Math.round((item?.position[1] ?? 0) * 100)),
        unit: ' cm',
      },
    ] as const;
  });

  protected enterValue(input: HTMLInputElement, control: ReturnType<typeof this.adjustments>[number]): void {
    const value = input.valueAsNumber;
    if (!Number.isFinite(value)) {
      input.value = String(control.value);
      return;
    }
    const next = Math.max(control.min, Math.min(control.max, Math.round(value)));
    this.editor.adjust(control.key, next);
    input.value = String(this.editor.notice() ? control.value : next);
  }
}
