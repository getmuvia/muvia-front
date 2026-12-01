import { inject } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { I18nService } from '@core/services/i18n/i18n';

export function isFieldInvalid(field: FieldTree<unknown>): boolean {
  const state = field();
  return state.touched() && state.invalid();
}

export function injectFieldErrorMessages(): (field: FieldTree<unknown>) => string[] {
  const i18n = inject(I18nService);
  return (field) =>
    field().errors().map(({ message }) =>
      message == null ? i18n.t('common.invalidField') : i18n.text(message),
    );
}
