import type { I18nService } from '@core/services/i18n/i18n';

export function productInquiry(i18n: I18nService, { id, title }: { id: string; title: string }): string {
  const subject = encodeURIComponent(i18n.t('catalog.contactSubject', { title }));
  const body = encodeURIComponent(i18n.t('catalog.contactBody', { title, id }));
  return `mailto:paul@getmuvia.com?subject=${subject}&body=${body}`;
}
