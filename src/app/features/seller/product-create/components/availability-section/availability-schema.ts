import type { I18nService } from '@core/services/i18n/i18n';
import {
  disabled,
  min,
  required,
  validate,
  type SchemaPathTree,
} from '@angular/forms/signals';
import {
  ProductAvailabilityMode,
  isProductAvailabilityMode,
  isProductionDayCount,
} from '@core/models/product/product-availability';
import type { ProductFormData } from '@core/models/product/product-form.model';

export function configureAvailability(
  path: SchemaPathTree<ProductFormData>,
  i18n: I18nService,
  leadTimeLimit: () => number,
  leadTimeLimitMessage: () => string,
): void {
  const productionRangeMessage = () => i18n.t('seller.productionRangeHelp');
  required(path.stock, { message: () => i18n.t('common.stockIsRequired') });
  min(path.stock, 0, { message: () => i18n.t('common.stockCannotBeNegative') });
  disabled(path.stock, {
    when: ({ valueOf }) => valueOf(path.availabilityMode) === ProductAvailabilityMode.MADE_TO_ORDER,
  });
  validate(path.stock, ({ value }) =>
    Number.isInteger(value())
      ? null
      : { kind: 'integer', message: i18n.t('seller.stockIntegerError') },
  );
  validate(path.availabilityMode, ({ value }) =>
    isProductAvailabilityMode(value())
      ? null
      : { kind: 'availability', message: i18n.t('seller.availabilityModeError') },
  );
  for (const field of [path.leadTimeMinDays, path.leadTimeMaxDays]) {
    disabled(field, {
      when: ({ valueOf }) =>
        valueOf(path.availabilityMode) !== ProductAvailabilityMode.MADE_TO_ORDER,
    });
    min(field, 1, { message: productionRangeMessage });
    validate(field, ({ value }) => {
      const days = value();
      if (days > leadTimeLimit()) {
        return { kind: 'productionLimit', message: leadTimeLimitMessage() };
      }
      return isProductionDayCount(days)
        ? null
        : { kind: 'productionDays', message: productionRangeMessage() };
    });
  }
  validate(path.leadTimeMaxDays, ({ value, valueOf }) =>
    value() >= valueOf(path.leadTimeMinDays)
      ? null
      : { kind: 'productionRange', message: productionRangeMessage() },
  );
}

export function isAvailabilityComplete(form: ProductFormData, leadTimeLimit: number): boolean {
  if (!isProductAvailabilityMode(form.availabilityMode)) return false;
  if (form.availabilityMode === ProductAvailabilityMode.IN_STOCK)
    return Number.isInteger(form.stock) && form.stock >= 0;
  return (
    isProductionDayCount(form.leadTimeMinDays) &&
    isProductionDayCount(form.leadTimeMaxDays) &&
    form.leadTimeMinDays <= form.leadTimeMaxDays &&
    form.leadTimeMaxDays <= leadTimeLimit
  );
}
