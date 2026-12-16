import { TestBed } from '@angular/core/testing';
import { BufferGeometry, Material, WebGLRenderer } from 'three';
import { VirtualRoom } from './virtual-room';

const renderer = vi.hoisted(() => ({
  render: vi.fn(),
  setPixelRatio: vi.fn(),
  setSize: vi.fn(),
  getContext: () => ({ isContextLost: () => false }),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
}));

vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof import('three')>();
  const WebGLRenderer = vi.fn(function () {
    return renderer;
  });
  return Object.assign({}, three, { WebGLRenderer });
});

describe('VirtualRoom', () => {
  let resize: (width: number, height: number) => void;
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        resize = (width, height) => callback([{ contentRect: { width, height } }]);
      }
      observe = vi.fn();
      disconnect = disconnect;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders at the measured size and releases the scene on navigation', async () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const material = vi.spyOn(Material.prototype, 'dispose');
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="status"]')).not.toBeNull();
    expect(page.textContent).toContain('12 m²');
    expect(page.textContent).toContain('260 cm');
    resize(0, 0);
    expect(renderer.render).not.toHaveBeenCalled();
    resize(900, 450);
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')).toBeNull();
    expect(renderer.setSize).toHaveBeenCalledWith(900, 450, false);
    resize(320, 480);
    expect(renderer.setSize).toHaveBeenLastCalledWith(320, 480, false);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    fixture.destroy();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(geometry).toHaveBeenCalledTimes(2);
    expect(material).toHaveBeenCalledTimes(3);
    expect(renderer.dispose).toHaveBeenCalledOnce();
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce();
  });

  it('offers a retry if WebGL is unavailable during initialization', async () => {
    vi.mocked(WebGLRenderer).mockImplementationOnce(function () {
      throw new Error('WebGL unavailable');
    });
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('WebGL 2');
    expect(page.querySelector('button')).not.toBeNull();
    expect(page.querySelector('canvas')).toBeNull();
  });

  it('disposes the viewport if WebGL fails during rendering', async () => {
    renderer.render.mockImplementationOnce(() => {
      throw new Error('Rendering failed');
    });
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(400, 400);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')).not.toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(renderer.dispose).toHaveBeenCalledOnce();
  });

  it('replaces a lost context with a working canvas on retry', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const original = page.querySelector('canvas')!;
    original.dispatchEvent(new Event('webglcontextlost'));
    await fixture.whenStable();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(page.querySelector('[role="alert"]')).not.toBeNull();

    page.querySelector('button')!.click();
    await fixture.whenStable();
    resize(400, 400);
    await fixture.whenStable();
    expect(page.querySelector('canvas')).not.toBe(original);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(renderer.render).toHaveBeenCalledOnce();
  });
});
