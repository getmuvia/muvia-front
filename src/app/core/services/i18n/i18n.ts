import { DOCUMENT } from '@angular/common';
import { Injectable, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import es from './dictionaries/es';
import en from './dictionaries/en';

export type Language = 'es' | 'en';
export type TranslationKey = keyof typeof es;
export type TranslationParams = Readonly<Record<string, string | number>>;
export type TranslationMessage = TranslationKey | {
  readonly key: TranslationKey;
  readonly params: TranslationParams;
};

const LANGUAGE_STORAGE_KEY = 'muvia.language';
const dictionaries: Record<Language, Record<TranslationKey, string>> = { es, en };
const categoryLabelKeys = knownLabelKeys('categories.');
const searchMaterialLabelKeys = knownLabelKeys('search.material.');

function knownLabelKeys(prefix: 'categories.' | 'search.material.'): Map<string, TranslationKey> {
  const keys = new Map<string, TranslationKey>();
  for (const key of Object.keys(es)) {
    if (!key.startsWith(prefix) || !isTranslationKey(key)) continue;
    keys.set(es[key].trim().toLowerCase(), key);
    keys.set(en[key].trim().toLowerCase(), key);
  }
  return keys;
}
export function isTranslationKey(key: unknown): key is TranslationKey {
  return typeof key === 'string' && Object.hasOwn(es, key);
}

export function translate(language: Language, key: TranslationKey, params: TranslationParams = {}): string {
  const message = dictionaries[language][key] ?? es[key] ?? key;
  if (!message.includes('{')) return message;
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder,
  );
}

/** Owns interface copy only. Seller content never passes through this service. */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);
  private readonly selectedLanguage = signal<Language>('es');
  readonly language = this.selectedLanguage.asReadonly();
  private readonly countryNames = computed(() => new Intl.DisplayNames(
    [this.language()], { type: 'region' },
  ));

  constructor() {
    // Keep the first client render consistent with prerendered Spanish HTML.
    afterNextRender(() => {
      try {
        const saved = this.document.defaultView?.localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (saved === 'es' || saved === 'en') this.selectedLanguage.set(saved);
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      }
    });
    effect(() => {
      this.document.documentElement.lang = this.language();
    });
  }

  selectLanguage(language: Language): void {
    if (language !== 'es' && language !== 'en') return;
    this.selectedLanguage.set(language);
    try {
      this.document.defaultView?.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Changing the language still works when persistence is unavailable.
    }
  }

  t(key: TranslationKey, params: TranslationParams = {}): string {
    return translate(this.language(), key, params);
  }

  categoryName(category: { code?: string; name: string } | null | undefined): string {
    if (!category) return this.t('catalog.uncategorized');
    const key = `categories.${category.code}`;
    if (isTranslationKey(key)) return this.t(key);
    const labelKey = !category.code ? categoryLabelKeys.get(category.name.trim().toLowerCase()) : undefined;
    return labelKey ? this.t(labelKey) : category.name;
  }

  searchMaterialName(material: { code?: string; label: string }): string {
    const labelKey = material.code
      ? `search.material.${material.code}`
      : searchMaterialLabelKeys.get(material.label.trim().toLowerCase());
    return isTranslationKey(labelKey) ? this.t(labelKey) : material.label;
  }

  label(key: string, fallback: string): string {
    return isTranslationKey(key) ? this.t(key) : fallback;
  }

  countryName(market: { code: string; name: string }): string {
    try {
      return this.countryNames().of(market.code) ?? market.name;
    } catch {
      return market.name;
    }
  }
}
