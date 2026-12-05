import { DOCUMENT } from '@angular/common';
import {
  Injectable, InjectionToken, PendingTasks, afterNextRender, computed, effect, inject, signal,
} from '@angular/core';
import { ToastService } from '@core/services/toast/toast';
import es from './dictionaries/es';
import englishCategories from './dictionaries/en/categories.json';
import englishMaterials from './dictionaries/en/search-materials.json';

export type Language = 'es' | 'en';
export type TranslationKey = keyof typeof es;
export type TranslationParams = Readonly<Record<string, string | number>>;
export type TranslationMessage = TranslationKey | {
  readonly key: TranslationKey;
  readonly params: TranslationParams;
};

type TranslationDictionary = Readonly<Record<TranslationKey, string>>;

export const ENGLISH_DICTIONARY_LOADER = new InjectionToken<() => Promise<TranslationDictionary>>(
  'English dictionary loader',
  {
    providedIn: 'root',
    factory: () => () => import('./dictionaries/en').then(({ default: dictionary }) => dictionary),
  },
);

const LANGUAGE_STORAGE_KEY = 'muvia.language';
const categoryLabelKeys = knownLabelKeys(englishCategories);
const searchMaterialLabelKeys = knownLabelKeys(englishMaterials);

function knownLabelKeys(englishLabels: Readonly<Record<string, string>>): Map<string, TranslationKey> {
  const keys = new Map<string, TranslationKey>();
  for (const [key, label] of Object.entries(englishLabels)) {
    if (!isTranslationKey(key)) continue;
    keys.set(es[key].trim().toLowerCase(), key);
    keys.set(label.trim().toLowerCase(), key);
  }
  return keys;
}
export function isTranslationKey(key: unknown): key is TranslationKey {
  return typeof key === 'string' && Object.hasOwn(es, key);
}

export function translateSpanish(key: TranslationKey): string {
  return es[key] ?? key;
}

/** Owns interface copy only. Seller content never passes through this service. */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly loadEnglishDictionary = inject(ENGLISH_DICTIONARY_LOADER);
  private readonly active = signal<{ language: Language; dictionary: TranslationDictionary }>({
    language: 'es',
    dictionary: es,
  });
  private readonly requested = signal<Language>('es');
  private englishRequest?: Promise<TranslationDictionary>;
  private selectionVersion = 0;

  readonly language = computed(() => this.active().language);
  readonly requestedLanguage = this.requested.asReadonly();
  readonly isLoadingLanguage = computed(() => this.requestedLanguage() !== this.language());
  private readonly countryNames = computed(() => new Intl.DisplayNames(
    [this.language()], { type: 'region' },
  ));

  constructor() {
    // Keep the first client render consistent with prerendered Spanish HTML.
    afterNextRender(() => {
      if (this.selectionVersion) return;

      try {
        const saved = this.document.defaultView?.localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (saved === 'en') void this.selectLanguage(saved);
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      }
    });
    effect(() => {
      this.document.documentElement.lang = this.language();
    });
  }

  async selectLanguage(language: Language): Promise<void> {
    if (language !== 'es' && language !== 'en') return;

    const version = ++this.selectionVersion;
    this.requested.set(language);
    const finish = language === 'en' ? this.pendingTasks.add() : undefined;
    try {
      const dictionary = language === 'en' ? await this.englishDictionary() : es;
      if (version !== this.selectionVersion) return;

      this.active.set({ language, dictionary });
      this.saveChoice(language);
    } catch {
      if (version === this.selectionVersion) {
        this.requested.set(this.language());
        this.toasts.error('errors.languageUnavailable');
      }
    } finally {
      finish?.();
    }
  }

  t(key: TranslationKey, params: TranslationParams = {}): string {
    const message = this.active().dictionary[key] ?? es[key] ?? key;
    if (!message.includes('{')) return message;
    return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      Object.hasOwn(params, name) ? String(params[name]) : placeholder,
    );
  }

  private englishDictionary(): Promise<TranslationDictionary> {
    return this.englishRequest ??= this.loadEnglishDictionary().catch(error => {
      this.englishRequest = undefined;
      throw error;
    });
  }

  private saveChoice(language: Language): void {
    try {
      this.document.defaultView?.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Changing the language still works when persistence is unavailable.
    }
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
