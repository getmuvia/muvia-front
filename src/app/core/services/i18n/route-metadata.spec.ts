import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, TitleStrategy } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { I18nService } from './i18n';
import { RouteMetadata } from './route-metadata';

@Component({ template: '' })
class Page {}

describe('Localized route metadata', () => {
  beforeEach(() => {
    localStorage.removeItem('muvia.language');
    const storefront = routes.find(route => route.path === '')!;
    const pages = storefront.children!
      .filter(route => ['home', 'products', 'products/:id'].includes(route.path ?? ''))
      .map(route => ({ path: route.path, data: route.data, component: Page }));
    TestBed.configureTestingModule({ providers: [
      provideRouter(pages),
      { provide: TitleStrategy, useExisting: RouteMetadata },
    ] });
  });

  afterEach(() => localStorage.removeItem('muvia.language'));

  const description = () => document.querySelector('meta[name="description"]')?.getAttribute('content');

  it('keeps a product’s own metadata on language changes and replaces it on navigation', async () => {
    const product = { id: 'c0c31ab6-5562-4aca-b284-c1906f4d7ff6', title: 'Depth', description: 'Mesa del vendedor' };
    const harness = await RouterTestingHarness.create(`/products/${product.id}`);
    const metadata = TestBed.inject(RouteMetadata);
    const i18n = TestBed.inject(I18nService);

    expect(document.title).toBe('Ficha del producto · Muvia');
    metadata.setProduct(product);
    TestBed.tick();
    expect(document.title).toBe('Depth · Muvia');
    expect(description()).toBe(product.description);

    await i18n.selectLanguage('en');
    TestBed.tick();
    expect(document.title).toBe('Depth · Muvia');
    expect(description()).toBe(product.description);

    metadata.setProduct({ ...product, description: '' });
    TestBed.tick();
    expect(description()).toBe('See the details and dimensions of this product on Muvia.');

    await harness.navigateByUrl('/products/901aacb7-965b-4297-8393-d9b88202baeb');
    expect(document.title).toBe('Product details · Muvia');
    await harness.navigateByUrl('/products');
    expect(document.title).toBe('Products · Muvia');
    expect(description()).toBe('Explore furniture and home decor in the Muvia catalog.');

    i18n.selectLanguage('es');
    TestBed.tick();
    expect(document.title).toBe('Productos · Muvia');
    expect(description()).toBe('Explora muebles y decoración en el catálogo de Muvia.');
  });
});
