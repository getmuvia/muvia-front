import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { toAppError } from '@core/models/errors/api-error.model';
import { ToastService } from '@core/services/toast/toast';
import { ENGLISH_DICTIONARY_LOADER, I18nService } from './i18n';
import { TranslatePipe } from './translation-pipes';
import es from './dictionaries/es';
import en from './dictionaries/en';

@Component({ template: '' })
class RenderHost {}

describe('I18nService', () => {
  beforeEach(() => localStorage.removeItem('muvia.language'));
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem('muvia.language');
  });

  it('keeps both dictionaries complete with matching interpolation parameters', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    for (const key of Object.keys(es) as Array<keyof typeof es>) {
      expect(en[key].trim(), key).not.toBe('');
      const parameters = (value: string) => [...value.matchAll(/\{(\w+)\}/g)]
        .map(match => match[1]).sort();
      expect(parameters(en[key]), key).toEqual(parameters(es[key]));
      if (key.endsWith('.one')) expect(Object.hasOwn(es, key.replace(/\.one$/, '.other'))).toBe(true);
    }
  });

  it('keeps Spanish until the first requested English dictionary is ready', async () => {
    let finishLoading!: (dictionary: typeof en) => void;
    const load = vi.fn(() => new Promise<typeof en>(resolve => { finishLoading = resolve; }));
    TestBed.configureTestingModule({ providers: [{ provide: ENGLISH_DICTIONARY_LOADER, useValue: load }] });
    const i18n = TestBed.inject(I18nService);

    expect(i18n.language()).toBe('es');
    expect(i18n.categoryName({ name: 'Desks' })).toBe('Escritorios');
    expect(i18n.searchMaterialName({ label: 'Wood' })).toBe('Madera');
    expect(load).not.toHaveBeenCalled();
    const selection = i18n.selectLanguage('en');
    expect(i18n.language()).toBe('es');
    expect(i18n.t('common.language')).toBe('Idioma');
    expect(i18n.requestedLanguage()).toBe('en');
    expect(i18n.isLoadingLanguage()).toBe(true);
    expect(localStorage.getItem('muvia.language')).toBeNull();

    finishLoading(en);
    await selection;
    expect(i18n.language()).toBe('en');
    expect(i18n.t('common.language')).toBe('Language');
    expect(i18n.isLoadingLanguage()).toBe(false);
    expect(localStorage.getItem('muvia.language')).toBe('en');
  });

  it('keeps the most recent choice when a pending dictionary finishes', async () => {
    let finishLoading!: (dictionary: typeof en) => void;
    const load = vi.fn(() => new Promise<typeof en>(resolve => { finishLoading = resolve; }));
    TestBed.configureTestingModule({ providers: [{ provide: ENGLISH_DICTIONARY_LOADER, useValue: load }] });
    const i18n = TestBed.inject(I18nService);

    const selection = i18n.selectLanguage('en');
    await i18n.selectLanguage('es');
    finishLoading(en);
    await selection;

    expect(i18n.language()).toBe('es');
    expect(i18n.requestedLanguage()).toBe('es');
    expect(localStorage.getItem('muvia.language')).toBe('es');
    await i18n.selectLanguage('en');
    expect(i18n.language()).toBe('en');
    expect(load).toHaveBeenCalledOnce();
  });

  it('retains the active language after a load failure and lets the user retry', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce(en);
    const notify = vi.fn();
    TestBed.configureTestingModule({ providers: [
      { provide: ENGLISH_DICTIONARY_LOADER, useValue: load },
      { provide: ToastService, useValue: { error: notify } },
    ] });
    const i18n = TestBed.inject(I18nService);

    await i18n.selectLanguage('en');
    expect(i18n.language()).toBe('es');
    expect(i18n.requestedLanguage()).toBe('es');
    expect(i18n.isLoadingLanguage()).toBe(false);
    expect(localStorage.getItem('muvia.language')).toBeNull();
    expect(notify).toHaveBeenCalledExactlyOnceWith('errors.languageUnavailable');

    await i18n.selectLanguage('en');
    expect(i18n.t('common.language')).toBe('Language');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('starts in Spanish and persists an explicit language choice', async () => {
    const i18n = TestBed.inject(I18nService);
    expect(i18n.language()).toBe('es');
    await i18n.selectLanguage('en');
    expect(i18n.language()).toBe('en');
    expect(localStorage.getItem('muvia.language')).toBe('en');
  });

  it('restores the saved choice after the initial render', async () => {
    localStorage.setItem('muvia.language', 'en');
    const i18n = TestBed.inject(I18nService);
    expect(i18n.language()).toBe('es');
    const fixture = TestBed.createComponent(RenderHost);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(i18n.language()).toBe('en');
  });

  it('ignores an unsupported saved language', async () => {
    localStorage.setItem('muvia.language', 'fr');
    const i18n = TestBed.inject(I18nService);
    const fixture = TestBed.createComponent(RenderHost);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(i18n.language()).toBe('es');
  });

  it('continues switching language when browser storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    const i18n = TestBed.inject(I18nService);
    await expect(i18n.selectLanguage('en')).resolves.toBeUndefined();
    expect(i18n.t('common.language')).toBe('Language');
  });

  it('updates the document language', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.selectLanguage('en');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('en');
    i18n.selectLanguage('es');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('es');
  });

  it('interpolates literal user values without treating them as keys or HTML', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.selectLanguage('en');
    expect(i18n.t('catalog.noProductsForQuery', { query: '<script>{count}</script>' }))
      .toBe('We found no products for "<script>{count}</script>"');
  });

  it('renders a parameterized message in both languages without changing the file name', async () => {
    const i18n = TestBed.inject(I18nService);
    const pipe = TestBed.runInInjectionContext(() => new TranslatePipe());
    const message = { key: 'files.imageSize', params: { file: 'Mi mueble [1].png' } } as const;
    await i18n.selectLanguage('en');
    expect(pipe.transform(message)).toBe('We did not add “Mi mueble [1].png”: it exceeds the 5 MB limit. Reduce its size and try again.');
    i18n.selectLanguage('es');
    expect(pipe.transform(message)).toBe('No agregamos “Mi mueble [1].png”: supera el límite de 5 MB. Reduce su tamaño e inténtalo nuevamente.');
  });

  it('translates stable bindings once per language and updates changed parameters', async () => {
    const i18n = TestBed.inject(I18nService);
    const translate = vi.spyOn(i18n, 't');
    const pipe = TestBed.runInInjectionContext(() => new TranslatePipe());
    const title = 'common.noProducts';
    const countKey = 'catalog.productCount.other';
    const count = { count: 2 };

    for (let check = 0; check < 6; check++) expect(pipe.transform(title)).toBe('No hay productos');
    expect(translate).toHaveBeenCalledTimes(1);

    await i18n.selectLanguage('en');
    for (let check = 0; check < 6; check++) expect(pipe.transform(title)).toBe('No products');
    expect(translate).toHaveBeenCalledTimes(2);

    expect(pipe.transform(countKey, count)).toBe('2 products');
    expect(pipe.transform(countKey, count)).toBe('2 products');
    expect(pipe.transform(countKey, { count: 3 })).toBe('3 products');
    expect(translate).toHaveBeenCalledTimes(4);
  });

  it('preserves the context of keys whose English wording is identical', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.selectLanguage('en');
    expect(i18n.t('common.depth')).toBe('Depth');
    expect(i18n.t('catalog.depth')).toBe('Depth');
    i18n.selectLanguage('es');
    expect(i18n.t('common.depth')).toBe('Largo');
    expect(i18n.t('catalog.depth')).toBe('Profundidad');
  });

  it('localizes safe normalized errors while retaining their contract', async () => {
    const error = toAppError(new HttpErrorResponse({
      status: 500, error: { message: 'database password leaked', code: 'INTERNAL_ERROR' },
    }));
    const snapshot = { ...error };
    const i18n = TestBed.inject(I18nService);
    await i18n.selectLanguage('en');
    expect(i18n.t(error.message)).toBe('The service is currently unavailable. Try again.');
    expect(error).toEqual(snapshot);
  });

  it('translates controlled categories and country names with a fallback for unknown codes', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.selectLanguage('en');
    expect(i18n.categoryName({ code: 'DESK', name: 'Escritorios' })).toBe('Desks');
    expect(i18n.categoryName({ name: 'Escritorios' })).toBe('Desks');
    expect(i18n.categoryName({ code: 'NEW_CODE', name: 'Nueva categoría' })).toBe('Nueva categoría');
    expect(i18n.countryName({ code: 'PE', name: 'Perú' })).toBe('Peru');
  });
});
