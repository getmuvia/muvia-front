import { Pipe, PipeTransform, inject } from '@angular/core';
import {
  I18nService,
  type Language,
  type TranslationKey,
  type TranslationMessage,
  type TranslationParams,
} from './i18n';

// Angular checks the binding on language changes. Reuse the text while its inputs match.
@Pipe({ name: 'translate', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private last?: {
    language: Language;
    key: TranslationKey;
    params?: TranslationParams;
    text: string;
  };

  transform(message: TranslationMessage | null | undefined, params?: TranslationParams): string {
    if (!message) return '';

    const language = this.i18n.language();
    const key = typeof message === 'string' ? message : message.key;
    const values = typeof message === 'string' ? params : message.params;
    if (this.last?.language === language && this.last.key === key && this.last.params === values) {
      return this.last.text;
    }

    const text = this.i18n.t(key, values);
    this.last = { language, key, params: values, text };
    return text;
  }
}

@Pipe({ name: 'categoryName', pure: false })
export class CategoryNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(category: { code?: string; name: string } | null | undefined): string {
    return this.i18n.categoryName(category);
  }
}

@Pipe({ name: 'countryName', pure: false })
export class CountryNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(market: { code: string; name: string }): string {
    return this.i18n.countryName(market);
  }
}
