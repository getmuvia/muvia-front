import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoggerService } from '@core/services/logger/logger';
import { MarketService } from '@core/services/market/market';
import { ProductModelViewer } from './product-model-viewer';

vi.mock('@google/model-viewer', () => ({}));

describe('Product model viewer', () => {
  let fixture: ComponentFixture<ProductModelViewer>;
  const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
  const showDialog = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  const closeDialog = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });

  beforeAll(() =>
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value: showDialog },
      close: { configurable: true, value: closeDialog },
    }),
  );

  afterAll(() => {
    if (originalShow) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShow);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  beforeEach(async () => {
    localStorage.removeItem('muvia.language');
    showDialog.mockClear();
    closeDialog.mockClear();
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await TestBed.configureTestingModule({
      imports: [ProductModelViewer],
      providers: [
        { provide: MarketService, useValue: { locale: signal('es-BO') } },
        { provide: LoggerService, useValue: { error: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ProductModelViewer);
    fixture.componentRef.setInput('glbAsset', {
      id: 'model',
      url: 'https://example.test/desk.glb',
      metadata: { format: 'glb' },
    });
    fixture.componentRef.setInput('title', 'Escritorio publicado');
    fixture.componentRef.setInput('dimensions', { width: 140, depth: 60, height: 75, unit: 'cm' });
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.modelViewerLoaded()).toBe(true));
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    localStorage.removeItem('muvia.language');
  });

  it('opens a named native dialog with the real asset and dismisses it through the cancel event', () => {
    const close = vi.fn();
    fixture.componentInstance.close.subscribe(close);
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(fixture.nativeElement.querySelector('#product-model-title').textContent).toContain(
      'Escritorio publicado',
    );
    expect(fixture.nativeElement.querySelector('model-viewer').getAttribute('src')).toBe(
      'https://example.test/desk.glb',
    );
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    expect(close).toHaveBeenCalledOnce();
  });

  it('delegates AR activation only when the loaded model is ready', async () => {
    const activateAR = vi.fn().mockResolvedValue(undefined);
    Object.assign(fixture.nativeElement.querySelector('model-viewer'), { activateAR });
    fixture.componentRef.setInput('startInAr', true);
    fixture.detectChanges();
    fixture.componentInstance.onModelLoaded();
    fixture.componentInstance.onModelLoaded();
    await Promise.resolve();
    expect(activateAR).toHaveBeenCalledOnce();
  });

  it('preserves the catalog dimensions and stops tracking overlays on dismissal', () => {
    const updateHotspot = vi.fn();
    Object.assign(fixture.nativeElement.querySelector('model-viewer'), {
      getDimensions: () => ({ x: 1.4, y: 0.75, z: 0.6 }),
      getBoundingBoxCenter: () => ({ x: 0, y: 0.375, z: 0 }),
      updateHotspot,
    });
    fixture.nativeElement.querySelector('model-viewer').dispatchEvent(new Event('load'));
    fixture.detectChanges();
    updateHotspot.mockClear();
    fixture.nativeElement.querySelector('button[aria-pressed="false"]').click();
    const render = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0];
    render(0);
    fixture.detectChanges();
    expect(updateHotspot).toHaveBeenCalledTimes(9);
    expect(updateHotspot).toHaveBeenCalledWith({
      name: 'hotspot-width-start',
      position: '0.7 0.75 -0.3',
    });
    expect(fixture.nativeElement.querySelector('.dimension-label').textContent).toContain('140 cm');
    fixture.componentInstance.onCameraChange();
    fixture.componentInstance.onArStatus(
      new CustomEvent('ar-status', { detail: { status: 'session-started' } }),
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector('.dimension-label')
        .classList.contains('dimension-overlay--hidden'),
    ).toBe(true);
    fixture.componentInstance.closeModel3dViewer();
    expect(closeDialog).toHaveBeenCalled();
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });

  it('draws once per change, idles between changes, and cancels a pending draw when hidden', () => {
    let resize: (() => void) | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback; }
      observe(): void {}
      disconnect = disconnect;
    });
    const viewer = fixture.nativeElement.querySelector('model-viewer') as HTMLElement;
    let x = 10;
    const queryHotspot = vi.fn(() => ({ canvasPosition: { x, y: 20, z: 0 } }));
    Object.assign(viewer, { queryHotspot });
    const requested = vi.mocked(requestAnimationFrame).mockClear();
    const component = fixture.componentInstance;
    component.toggleDimensions();
    const draw = requested.mock.calls.at(-1)![0];
    fixture.detectChanges();
    expect(viewer.hasAttribute('auto-rotate')).toBe(false);

    const scheduled = requested.mock.calls.length;
    component.onCameraChange();
    component.onCameraChange();
    expect(requested).toHaveBeenCalledTimes(scheduled);
    draw(16);
    expect(queryHotspot).toHaveBeenCalledTimes(6);
    expect(requested).toHaveBeenCalledTimes(scheduled);
    const line = fixture.nativeElement.querySelector('line[data-dimension-line=width]');
    expect(line.getAttribute('x1')).toBe('10');

    x = 42;
    expect(resize).toBeDefined();
    resize?.();
    component.onCameraChange();
    expect(requested).toHaveBeenCalledTimes(scheduled + 1);
    requested.mock.calls.at(-1)![0](32);
    expect(line.getAttribute('x1')).toBe('42');
    expect(requested).toHaveBeenCalledTimes(scheduled + 1);

    component.onCameraChange();
    component.toggleDimensions();
    fixture.detectChanges();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(viewer.hasAttribute('auto-rotate')).toBe(true);
  });

  it('retries the same signed HTTP URL and keeps the recovered model when reopening the dialog', async () => {
    const signedUrl = 'https://example.test/desk.glb?signature=a%2Fb#view=desk';
    fixture.componentRef.setInput('glbAsset', { id: 'desk', url: signedUrl });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('button[aria-pressed]')).toBeNull();
    fixture.nativeElement.querySelector('model-viewer').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'No pudimos cargar',
    );
    (fixture.nativeElement.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    const retried = page.querySelector('model-viewer')!;
    const recoveredSource = retried.getAttribute('src')!;
    const source = new URL(recoveredSource);
    expect(source.hash).toBe('#view=desk&retry=1');
    source.hash = '';
    expect(source.href).toBe('https://example.test/desk.glb?signature=a%2Fb');
    expect(page.querySelector('button[aria-pressed]')).toBeNull();
    retried.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(page.querySelector('button[aria-pressed="false"]')).not.toBeNull();

    fixture.destroy();
    fixture = TestBed.createComponent(ProductModelViewer);
    fixture.componentRef.setInput('title', 'Escritorio publicado');
    fixture.componentRef.setInput('glbAsset', { id: 'desk', url: signedUrl });
    await fixture.whenStable();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('model-viewer')?.getAttribute('src')).toBe(recoveredSource);
    });
  });
});
