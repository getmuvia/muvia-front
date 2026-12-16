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

function setInput(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function clickButtonWithText(root: ParentNode, text: string): HTMLButtonElement {
  const button = [...root.querySelectorAll('button')].find((item) =>
    item.textContent?.trim().includes(text),
  );
  if (!button) throw new Error(`Button "${text}" not found`);
  button.click();
  return button;
}

describe('VirtualRoom', () => {
  let resize: (width: number, height: number) => void;
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('muvia.language');
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        resize = (width, height) => callback([{ contentRect: { width, height } }]);
      }
      observe = vi.fn();
      disconnect = disconnect;
    });
  });

  afterEach(() => {
    localStorage.removeItem('muvia.language');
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
    expect(material).toHaveBeenCalledTimes(4);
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

    clickButtonWithText(page, 'Reintentar');
    await fixture.whenStable();
    resize(400, 400);
    await fixture.whenStable();
    expect(page.querySelector('canvas')).not.toBe(original);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(renderer.render).toHaveBeenCalledOnce();
  });

  it('updates dimensions in centimetres, validates bounds, and restores previous measurements', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(600, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const widthInput = page.querySelector<HTMLInputElement>('input[name="width"]')!;
    const depthInput = page.querySelector<HTMLInputElement>('input[name="depth"]')!;

    setInput(widthInput, '500');
    setInput(depthInput, '350');
    await fixture.whenStable();
    expect(page.textContent).toContain('17,5 m²');
    expect(page.textContent).toContain('500 cm');
    expect(page.textContent).toContain('350 cm');

    setInput(widthInput, '80');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('100 a 10 000 cm');

    clickButtonWithText(page, 'Restablecer medidas');
    await fixture.whenStable();
    expect(widthInput.value).toBe('500');
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('applies initial room templates and asks for confirmation before overwriting custom edits', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(600, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;

    clickButtonWithText(page, 'Dormitorio');
    await fixture.whenStable();
    expect(page.textContent).toContain('360 cm');
    expect(page.querySelectorAll('li')).toHaveLength(2);

    clickButtonWithText(page, 'Tablas');
    const wallGroup = page.querySelector('[role="group"][aria-label="Paredes"]')!;
    wallGroup.querySelector<HTMLButtonElement>('button[aria-label="Verde"]')!.click();
    await fixture.whenStable();

    clickButtonWithText(page, 'Oficina');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Oficina');

    clickButtonWithText(page, 'Reemplazar');
    await fixture.whenStable();
    expect(page.textContent).toContain('320 cm');
    expect(page.querySelectorAll('li')).toHaveLength(3);
  });

  it('adds, edits, validates, and removes doors and windows across walls', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(600, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;

    expect(page.textContent).toContain('Aún no has añadido puertas ni ventanas.');
    clickButtonWithText(page, '+ Puerta');
    await fixture.whenStable();

    const select = page.querySelector<HTMLSelectElement>('select')!;
    select.selectedIndex = 2; // front
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(page.textContent).toContain('Frente y derecha');

    setInput(page.querySelector<HTMLInputElement>('input[name="offset"]')!, '350');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('no cabe en la pared');
    expect(page.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);

    setInput(page.querySelector<HTMLInputElement>('input[name="offset"]')!, '40');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    page.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(page.querySelectorAll('li')).toHaveLength(1);
    expect(page.textContent).toContain('Puerta · Frente');

    clickButtonWithText(page, '+ Ventana');
    await fixture.whenStable();
    setInput(page.querySelector<HTMLInputElement>('input[name="offset"]')!, '50');
    setInput(page.querySelector<HTMLInputElement>('input[name="sill"]')!, '100');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('se superpone');

    setInput(page.querySelector<HTMLInputElement>('input[name="offset"]')!, '150');
    await fixture.whenStable();
    page.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(page.querySelectorAll('li')).toHaveLength(2);

    page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar Puerta 1"]')!.click();
    await fixture.whenStable();
    expect(page.querySelectorAll('li')).toHaveLength(1);
  });
});
