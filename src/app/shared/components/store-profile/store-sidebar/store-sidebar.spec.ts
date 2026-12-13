import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { SocialLink } from '@core/models/user/vendor-profile';
import { StoreSidebar } from './store-sidebar';

describe('StoreSidebar social links', () => {
  let fixture: ComponentFixture<StoreSidebar>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [StoreSidebar] });
    fixture = TestBed.createComponent(StoreSidebar);
  });

  function showLinks(links: SocialLink[]): HTMLAnchorElement[] {
    fixture.componentRef.setInput('socialLinks', links);
    fixture.detectChanges();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a[href]'));
  }

  it('renders the editor icons and a generic icon for an unknown type', () => {
    const types = ['language', 'instagram', 'facebook', 'twitter', 'pinterest', 'linkedin', 'unknown'];
    const links = showLinks(types.map(icon => ({ icon, name: icon, url: `https://example.test/${icon}` })));

    expect(links).toHaveLength(types.length);
    expect(links[0].querySelector('[aria-hidden="true"]')?.textContent).toBe('language');
    expect(links[1].querySelector('svg rect')).not.toBeNull();
    for (const link of links.slice(2, 6)) expect(link.querySelector('svg path')?.getAttribute('d')).toBeTruthy();
    expect(links[6].querySelector('[aria-hidden="true"]')?.textContent).toBe('link');
  });

  it('preserves each link node across duplicate names, reordering, renaming and deletion', () => {
    const catalog = { id: 'catalog', name: 'Catalog', icon: 'language', url: 'https://example.test/catalog' };
    const decor = { id: 'decor', name: 'Catalog', icon: 'instagram', url: 'https://example.test/decor' };
    const [catalogNode, decorNode] = showLinks([catalog, decor]);

    const reordered = showLinks([{ ...decor, name: 'Decor' }, { ...catalog }]);
    expect(reordered[0]).toBe(decorNode);
    expect(reordered[1]).toBe(catalogNode);
    expect(decorNode.textContent).toContain('Decor');

    const remaining = showLinks([{ ...catalog }]);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toBe(catalogNode);
    expect(catalogNode.href).toBe(catalog.url);
  });

  it('renders older links without saved IDs', () => {
    const first = { name: 'Catalog', icon: 'language', url: 'https://example.test/shop' };
    const second = { ...first };
    const [, secondNode] = showLinks([first, second]);

    expect(showLinks([second])[0]).toBe(secondNode);
  });
});
