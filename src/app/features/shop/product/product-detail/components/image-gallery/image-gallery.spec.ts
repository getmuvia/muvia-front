import { ComponentFixture, TestBed } from '@angular/core/testing';
import { imageFixture, productFixture } from '../../testing/product-fixture';
import { ImageGallery } from './image-gallery';

describe('Published product gallery', () => {
  let fixture: ComponentFixture<ImageGallery>;
  let page: HTMLElement;
  const product = productFixture();

  beforeEach(async () => {
    localStorage.removeItem('muvia.language');
    await TestBed.configureTestingModule({
      imports: [ImageGallery],
    }).compileComponents();
    fixture = TestBed.createComponent(ImageGallery);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('assets', product.assets);
    fixture.componentRef.setInput('title', product.title);
    await fixture.whenStable();
  });

  afterEach(() => localStorage.removeItem('muvia.language'));

  it('places the primary photo first without duplicating photos or mutating the gallery', () => {
    const photos = Array.from(page.querySelectorAll('section img'), (image) => image.getAttribute('src'));
    expect(photos).toEqual(['https://example.test/primary.webp', 'https://example.test/secondary.webp']);
    expect(product.assets.map((asset) => asset.id)).toEqual(['secondary', 'primary']);
  });

  it('keeps the preview indicators in sync with swipes and uses the current slide width for taps', () => {
    const gallery = page.querySelector('section')!;
    const indicators = page.querySelectorAll<HTMLButtonElement>('[role="group"] button');
    const scrollTo = vi.fn();
    Object.defineProperty(gallery, 'scrollTo', { value: scrollTo });
    Object.defineProperty(gallery, 'clientWidth', { value: 390, configurable: true });

    expect(indicators).toHaveLength(2);
    expect(indicators[0].getAttribute('aria-pressed')).toBe('true');
    expect(indicators[1].getAttribute('aria-label')).toBe('Imagen 2 de 2');
    gallery.scrollLeft = 388;
    gallery.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(indicators[0].getAttribute('aria-pressed')).toBe('false');
    expect(indicators[1].getAttribute('aria-pressed')).toBe('true');

    indicators[0].click();
    expect(scrollTo).toHaveBeenCalledWith({ left: 0 });
    Object.defineProperty(gallery, 'clientWidth', { value: 720 });
    indicators[1].click();
    expect(scrollTo).toHaveBeenCalledWith({ left: 720 });
    expect(fixture.componentInstance.viewerOpen()).toBe(false);

    fixture.componentRef.setInput('assets', [imageFixture('next'), imageFixture('last')]);
    fixture.detectChanges();
    expect(page.querySelector('[role="group"] button')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows only the selected photo and navigates with side controls and arrow keys', () => {
    const dialog = page.querySelector('dialog')!;
    dialog.showModal = vi.fn();

    page.querySelectorAll<HTMLButtonElement>('section button')[1].click();
    fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialog.getAttribute('aria-label')).toBe(product.title);
    expect(dialog.querySelectorAll('img')).toHaveLength(1);
    expect(dialog.querySelectorAll('button')).toHaveLength(3);
    expect(dialog.querySelector('[aria-live]')?.textContent?.trim()).toBe('Imagen 2 de 2');
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://example.test/secondary.webp');

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://example.test/primary.webp');
    expect(dialog.querySelector('[aria-live]')?.textContent?.trim()).toBe('Imagen 1 de 2');

    dialog.querySelector<HTMLButtonElement>('[aria-label="Imagen anterior"]')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://example.test/secondary.webp');
    dialog.querySelector<HTMLButtonElement>('[aria-label="Imagen siguiente"]')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://example.test/primary.webp');
  });

  it('handles a single-finger swipe but leaves pinch zoom to the browser', () => {
    const dialog = page.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    page.querySelector<HTMLButtonElement>('section button')!.click();
    fixture.detectChanges();
    const photo = dialog.querySelector('img')!;
    const start = { clientX: 180, clientY: 90 };
    const end = { clientX: 60, clientY: 90 };
    const touch = (type: string, points: typeof start[]) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches: type === 'touchend' ? [] : points,
        changedTouches: points,
      });
      photo.dispatchEvent(event);
      return event;
    };

    touch('touchstart', [start]);
    expect(touch('touchmove', [end]).defaultPrevented).toBe(true);
    touch('touchend', [end]);
    fixture.detectChanges();
    expect(photo.getAttribute('src')).toBe('https://example.test/secondary.webp');

    touch('touchstart', [start]);
    touch('touchstart', [start, end]);
    expect(touch('touchmove', [start, end]).defaultPrevented).toBe(false);
    touch('touchend', [end]);
    fixture.detectChanges();
    expect(photo.getAttribute('src')).toBe('https://example.test/secondary.webp');
  });

  it('offers only the close control for a single photo and releases the image on close', () => {
    fixture.componentRef.setInput('assets', [imageFixture('only')]);
    fixture.detectChanges();
    expect(page.querySelector('[role="group"]')).toBeNull();
    const dialog = page.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    page.querySelector<HTMLButtonElement>('section button')!.click();
    fixture.detectChanges();
    expect(dialog.querySelectorAll('button')).toHaveLength(1);
    expect(dialog.querySelector('button')?.getAttribute('aria-label')).toBe('Cerrar');
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://example.test/only.webp');
    dialog.dispatchEvent(new Event('close'));
    fixture.detectChanges();
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('limits the mosaic to five photos while exposing all photos in the viewer', () => {
    const assets = Array.from({ length: 7 }, (_, index) => imageFixture(String(index)));
    fixture.componentRef.setInput('assets', assets);
    fixture.detectChanges();
    const tiles = page.querySelectorAll<HTMLButtonElement>('section button');
    expect(tiles).toHaveLength(5);
    expect(tiles[4].textContent).toContain('+2');

    const dialog = page.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    tiles[4].click();
    fixture.detectChanges();
    const next = dialog.querySelector<HTMLButtonElement>('[aria-label="Imagen siguiente"]')!;
    for (const index of [4, 5, 6, 0, 1, 2, 3]) {
      expect(dialog.querySelector('img')?.getAttribute('src')).toBe(assets[index].url);
      next.click();
      fixture.detectChanges();
    }
  });

  it('resets image selection when navigating to a different product', () => {
    fixture.componentInstance.selectImage(1);
    fixture.componentRef.setInput('assets', [imageFixture('next', true)]);
    fixture.detectChanges();
    expect(page.querySelector('section img')?.getAttribute('src')).toBe(
      'https://example.test/next.webp',
    );
    expect(fixture.componentInstance.selectedIndex()).toBe(0);
    fixture.componentInstance.selectImage(10);
    expect(fixture.componentInstance.selectedIndex()).toBe(0);
  });

  it('shows an unavailable tile only for the failed photo and clears failures for the next product', () => {
    page.querySelector('section img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    const tiles = page.querySelectorAll<HTMLButtonElement>('section button');
    expect(tiles[0].textContent).toContain('Imagen no disponible');
    expect(tiles[0].disabled).toBe(true);
    expect(tiles[1].disabled).toBe(false);
    expect(tiles[1].querySelector('img')?.getAttribute('src')).toBe('https://example.test/secondary.webp');

    fixture.componentRef.setInput('assets', [imageFixture('primary')]);
    fixture.detectChanges();
    expect(page.querySelector('section img')?.getAttribute('src')).toBe('https://example.test/primary.webp');
  });

  it('does not offer image enlargement when there are no photos', () => {
    fixture.componentRef.setInput('assets', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Imagen no disponible');
    expect(fixture.nativeElement.querySelector('[aria-haspopup="dialog"]')).toBeNull();
  });
});
