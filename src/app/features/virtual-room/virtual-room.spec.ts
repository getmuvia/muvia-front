import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthStateService } from '@core/auth/services/auth-state';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { BoxGeometry, BufferGeometry, Group, Material, Mesh, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Category } from '@core/models/category/category';
import type { ProductSummary } from '@core/models/product/product-summary';
import { CategoryService } from '@core/services/category/category';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { VIRTUAL_ROOM_PRODUCT_MIME } from './components/room-catalog';
import { FurnitureEditor } from './services/furniture-editor';
import { VirtualRoom } from './virtual-room';
import exampleScan from './models/example-scan.json';
import { scannerLink, consumeScanSession } from './models/scan-session';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { EMPTY_ROOM } from './models/room';
import { projectSnapshot, type RoomProject } from './models/room-project';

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

function sampleProduct(id: string, title: string, price = 350): ProductSummary {
  return {
    id,
    title,
    price,
    currencyCode: 'BOB',
    category: { id: 'cat-chairs', code: 'CHAIR', name: 'Sillas' },
    primaryImage: { url: `https://example.test/${id}.jpg`, alt: title },
  };
}

const sampleCategories: Category[] = [
  {
    id: 'cat-chairs',
    code: 'CHAIR',
    parentId: null,
    name: 'Sillas',
    description: '',
    imageUrl: '',
    level: 1,
    isSelectable: true,
  },
  {
    id: 'cat-desks',
    code: 'DESK',
    parentId: null,
    name: 'Escritorios',
    description: '',
    imageUrl: '',
    level: 1,
    isSelectable: true,
  },
];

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
  const searchProducts = vi.fn();
  const getProductById = vi.fn();
  const getCategories = vi.fn();

  beforeEach(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('muvia.room.v1.') || key.startsWith('muvia.room.cloud.v1.')) localStorage.removeItem(key);
    }
    vi.clearAllMocks();
    localStorage.removeItem('muvia.language');
    searchProducts.mockReturnValue(
      of({
        data: [
          sampleProduct('chair-3d', 'Silla Escandinava', 420),
          sampleProduct('lamp-2d', 'Lámpara Artesanal', 180),
        ],
        total: 2,
        page: 1,
        limit: 6,
        totalPages: 1,
      }),
    );
    getProductById.mockImplementation((id: string) =>
      of({
        id,
        title: 'Silla Escandinava',
        price: '420',
        assets:
          id === 'chair-3d'
            ? [
                {
                  id: 'a1',
                  productId: id,
                  type: 'model_3d',
                  isPrimary: false,
                  url: 'https://example.test/chair-3d.glb',
                  metadata: { format: 'glb' },
                },
              ]
            : [],
      }),
    );
    getCategories.mockReturnValue(of(sampleCategories));

    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async () => {
      const scene = new Group().add(new Mesh(new BoxGeometry(0.55, 0.85, 0.55)));
      return { scene } as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        resize = (width, height) => callback([{ contentRect: { width, height } }]);
      }
      observe = vi.fn();
      disconnect = disconnect;
    });

    TestBed.configureTestingModule({
      imports: [VirtualRoom],
      providers: [
        { provide: ProductService, useValue: { searchProducts, getProductById } },
        { provide: CategoryService, useValue: { getCategories } },
        {
          provide: MarketService,
          useValue: {
            selectedMarket: signal({ code: 'BO', name: 'Bolivia', currencyCode: 'BOB' }),
            locale: signal('es-BO'),
          },
        },
      ],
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
    // Five outlines, three flat finishes and shared ink are released with the solid room.
    expect(geometry).toHaveBeenCalledTimes(7);
    expect(new Set(geometry.mock.contexts).size).toBe(7);
    expect(material).toHaveBeenCalledTimes(9);
    expect(new Set(material.mock.contexts).size).toBe(9);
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
    expect(page.textContent).toContain('Reintentar');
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

  it('opens and saves a paired scan once and keeps the previous draft', async () => {
    const first = TestBed.createComponent(VirtualRoom);
    await first.whenStable();
    clickButtonWithText(first.nativeElement, 'Dormitorio');
    await first.whenStable();
    first.destroy();
    const link = new URL(scannerLink('http://192.168.0.2:4200'));
    expect(link.protocol).toBe('muviascan:');
    expect(link.searchParams.get('origin')).toBe('http://192.168.0.2:4200');
    const token = link.searchParams.get('session');
    expect(consumeScanSession('a'.repeat(32))).toBe(false);
    const encoded = btoa(JSON.stringify(exampleScan)).replaceAll('+', '-').replaceAll('/', '_');
    history.replaceState(null, '', '#muvia-scan=' + encoded + '&session=' + token);
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('Escanear habitación');
    expect(page.textContent).toContain('500 cm');
    expect(page.textContent).toContain('Habitación guardada');
    expect(page.textContent).toContain('Diseño anterior');
    expect(page.textContent).toContain('Abrir · Habitación escaneada');
    expect(location.hash).toBe('');
    expect(consumeScanSession(token)).toBe(false);
  });

  it('saves a concave scan on a hash change while the catalog is open', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    const link = new URL(scannerLink(location.origin));
    const points = [[0,0], [6,0], [6,2], [2,2], [2,4], [0,4]];
    const walls = points.map(([x,z], index) => {
      const [u,v] = points[(index + 1) % points.length];
      return { x: (x+u)/2, z: (z+v)/2, y: 1.3, height: 2.6,
        yaw: Math.atan2(z-v, u-x), width: Math.hypot(u-x,v-z) };
    });
    const json = JSON.stringify({ ...exampleScan, walls, objects: [], openings: [] });
    const encoded = btoa(json).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    history.replaceState(null, '', '#muvia-scan=' + encoded + '&session=' + link.searchParams.get('session'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await fixture.whenStable();
    expect(page.textContent).toContain('16 m²');
    expect(page.textContent).toContain('Habitación guardada');
    expect(page.querySelector('app-room-projects details')?.hasAttribute('open')).toBe(true);
    expect(JSON.parse(localStorage.getItem('muvia.room.v1.BO.draft')!).room.outline).toHaveLength(6);
  });

  it('adjusts a tall scanned door on its measured wall and saves it at floor level', async () => {
    const scan = {
      ...exampleScan,
      walls: [exampleScan.walls[0], { ...exampleScan.walls[1], height: 3, y: 1.5 }],
      openings: [{ ...exampleScan.openings[0], kind: 'door', height: 2.85, width: 0.9 }],
      objects: [],
    };
    history.replaceState(null, '', '#muvia-scan=' + btoa(JSON.stringify(scan))
      .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''));
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Guardar y abrir');
    await fixture.whenStable();
    const panel = page.querySelector<HTMLElement>('app-room-openings')!;
    expect(panel.closest('fieldset')?.hidden).toBe(false);
    panel.querySelector<HTMLButtonElement>('button[aria-label="Editar Puerta 1"]')!.click();
    await fixture.whenStable();
    const slider = panel.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider.max).toBe('260');
    expect(slider.value).toBe('260');
    clickButtonWithText(panel, 'Ajustar a 210 cm');
    await fixture.whenStable();
    expect(slider.value).toBe('210');
    setInput(slider, '205');
    await fixture.whenStable();
    expect(panel.querySelector('svg rect:last-child')?.getAttribute('height')).toBe('2.05');
    panel.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    const saved = JSON.parse(localStorage.getItem('muvia.room.v1.BO.draft')!);
    expect(saved.room.openings[0]).toMatchObject({ edge: 0, height: 2.05, sill: 0, width: 0.9 });
  });

  it('sends an iPhone scan and opens it from a second browser without migrating guest data', async () => {
    const url = API_ENDPOINTS.ROOM_PROJECTS;
    const user = signal({ id: 'customer' });
    TestBed.overrideProvider(AuthStateService, { useValue: {
      currentUser: user, isSessionVerified: signal(true), hasVerifiedSession: () => true,
      sessionStatus: signal('verified'),
    } });
    const records = new Map<string, RoomProject>();
    const get = vi.fn((path: string) => of(path === url ?
      Array.from(records, ([revision, project]) => ({ revision, name: project.name })) :
      records.get(path.slice(url.length + 1))));
    const put = vi.fn((_: string, data: { revision: string; project: RoomProject }) => {
      records.set(data.revision, data.project);
      return of(null);
    });
    TestBed.overrideProvider(HttpClient, { useValue: { get, put } });
    localStorage.setItem('muvia.room.v1.BO.saved.Private',
      JSON.stringify(projectSnapshot('Private', EMPTY_ROOM, EMPTY_ROOM, [], null)));
    const link = new URL(scannerLink(location.origin));
    const encoded = btoa(JSON.stringify(exampleScan))
      .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    history.replaceState(null, '', '#muvia-scan=' + encoded + '&session=' + link.searchParams.get('session'));
    const phone = TestBed.createComponent(VirtualRoom);
    await phone.whenStable();
    expect(put).toHaveBeenCalledOnce();
    expect(put).toHaveBeenCalledWith(url, expect.objectContaining({ base: null }),
      expect.objectContaining({ params: { market: 'BO' } }));
    expect(phone.nativeElement.textContent).toContain('Guardado en tu cuenta');
    phone.destroy();
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('muvia.room.cloud.v1.')) localStorage.removeItem(key);
    }
    const desktop = TestBed.createComponent(VirtualRoom);
    await desktop.whenStable();
    const page: HTMLElement = desktop.nativeElement;
    expect(page.textContent).not.toContain('Private');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    clickButtonWithText(page, 'Abrir · Habitación escaneada');
    await desktop.whenStable();
    expect(page.textContent).toContain('sofa');
    expect(put).toHaveBeenCalledOnce();
    expect(localStorage.getItem('muvia.room.v1.BO.saved.Private')).not.toBeNull();
  });

  it('previews an iPhone return and removes the scan from browser history', async () => {
    const encoded = btoa(JSON.stringify(exampleScan))
      .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    history.replaceState(null, '', '#muvia-scan=' + encoded);
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(location.hash).toBe('');
    expect(page.textContent).toContain('5 × 4 × 2.6 m');
    clickButtonWithText(page, 'Guardar y abrir');
    await fixture.whenStable();
    expect(page.querySelector('app-room-projects details')?.hasAttribute('open')).toBe(true);
    expect(page.textContent).toContain('Abrir · Habitación escaneada');
    expect(page.textContent).toContain('sofa');
  });

  it('rejects invalid iPhone returns without replacing the current design', async () => {
    history.replaceState(null, '', '#muvia-scan=!!');
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    expect(location.hash).toBe('');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('JSON');
    expect(page.querySelectorAll('li')).toHaveLength(0);
  });

  it('previews a scan and toggles its objects independently of the openings', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Ejemplo sintético');
    await fixture.whenStable();
    expect(page.textContent).toContain('5 × 4 × 2.6 m');
    clickButtonWithText(page, 'Reemplazar');
    await fixture.whenStable();
    const sofa = clickButtonWithText(page, 'sofa');
    await fixture.whenStable();
    expect(sofa.getAttribute('aria-pressed')).toBe('false');
    clickButtonWithText(page, 'Vaciar habitación escaneada');
    await fixture.whenStable();
    expect(page.querySelectorAll('button[aria-pressed="false"] span.text-link')).toHaveLength(3);
    expect(page.querySelectorAll('li')).toHaveLength(2);
    sofa.click();
    await fixture.whenStable();
    expect(sofa.getAttribute('aria-pressed')).toBe('true');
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
    select.selectedIndex = 2;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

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
    const windowWall = page.querySelector<HTMLSelectElement>('select')!;
    windowWall.selectedIndex = 2;
    windowWall.dispatchEvent(new Event('change'));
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

  it('switches between perspective, top, and first-person views with zoom, pan mode, movement, and reset', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const initialRenderCount = renderer.render.mock.calls.length;

    clickButtonWithText(page, 'Desplazar');
    await fixture.whenStable();

    page.querySelector<HTMLButtonElement>('button[aria-label="Acercar"]')!.click();
    page.querySelector<HTMLButtonElement>('button[aria-label="Alejar"]')!.click();
    expect(renderer.render.mock.calls.length).toBe(initialRenderCount + 2);

    clickButtonWithText(page, 'Superior');
    await fixture.whenStable();
    expect(page.textContent).toContain('Arrastra para desplazar el plano');

    clickButtonWithText(page, 'Primera persona');
    await fixture.whenStable();
    expect(page.textContent).toContain('Arrastra para mirar');
    const forwardButton = page.querySelector<HTMLButtonElement>('button[aria-label="Avanzar"]')!;
    expect(forwardButton).not.toBeNull();
    const beforeWalk = renderer.render.mock.calls.length;
    forwardButton.click();
    expect(renderer.render.mock.calls.length).toBe(beforeWalk + 1);

    clickButtonWithText(page, 'Restablecer vista');
    expect(renderer.render.mock.calls.length).toBe(beforeWalk + 2);
    expect(WebGLRenderer).toHaveBeenCalledOnce();
  });

  it('keeps the room and canvas mounted when folding the panel and reopens it from a tab', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 520);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const canvas = page.querySelector('canvas');
    const width = page.querySelector<HTMLInputElement>('input[name="width"]')!;
    setInput(width, '475');
    await fixture.whenStable();
    expect(page.querySelector('app-room-dimension-overlay')?.textContent).toContain('475 cm');
    const toggle = page.querySelector<HTMLButtonElement>('button[aria-controls="room-panel"]')!;
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('input[name="width"]')).toBe(width);
    expect(page.querySelector('canvas')).toBe(canvas);
    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(page.querySelector('app-room-catalog')).not.toBeNull();
    expect(page.querySelector('app-room-budget')?.textContent).toContain('0 muebles en escena');
    expect(WebGLRenderer).toHaveBeenCalledOnce();
  });

  it('toggles projected room and opening measurements and fullscreen presentation', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 800);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;

    clickButtonWithText(page, 'Dormitorio');
    await fixture.whenStable();
    expect(page.querySelector('app-room-dimension-overlay')).toBeNull();

    page.querySelector<HTMLButtonElement>('button[aria-label="Mostrar medidas"]')!.click();
    await fixture.whenStable();
    const overlay = page.querySelector('app-room-dimension-overlay')!;
    expect(overlay).not.toBeNull();
    expect(overlay.querySelector('[data-measurement-label="room-width"]')?.textContent).toContain(
      '360 cm',
    );
    expect(overlay.querySelector('[data-measurement-label="opening-0"]')?.textContent).toContain(
      '85 × 210 cm',
    );

    page.querySelector<HTMLButtonElement>('button[aria-label="Ocultar medidas"]')!.click();
    await fixture.whenStable();
    expect(page.querySelector('app-room-dimension-overlay')).toBeNull();

    page.querySelector<HTMLButtonElement>('button[aria-label="Pantalla completa"]')!.click();
    await fixture.whenStable();
    expect(
      page.querySelector<HTMLButtonElement>('button[aria-label="Salir de pantalla completa"]'),
    ).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(
      page.querySelector<HTMLButtonElement>('button[aria-label="Pantalla completa"]'),
    ).not.toBeNull();
  });

  it('keeps model measurements independent of rotation and synchronizes manual edits', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    clickButtonWithText(page, 'Silla Escandinava');
    await fixture.whenStable();
    const controls = page.querySelector('app-furniture-controls')!;
    const inputs = controls.querySelectorAll<HTMLInputElement>('input[type=number]');
    const dimensions = () => [...controls.querySelectorAll('dd')].map((dd) => dd.textContent.trim());
    const edit = async (index: number, value: string) => {
      inputs[index].value = value;
      inputs[index].dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    expect(dimensions()).toEqual(['55 cm', '55 cm', '85 cm']);
    await edit(0, '45');
    expect(dimensions()).toEqual(['55 cm', '55 cm', '85 cm']);
    await edit(1, '200');
    expect(dimensions()).toEqual(['110 cm', '110 cm', '170 cm']);
    expect(controls.querySelector<HTMLInputElement>('#scale')!.value).toBe('200');
    await edit(2, '999');
    expect(inputs[2].value).toBe(inputs[2].max);
    await edit(1, '');
    expect(inputs[1].value).toBe('200');
    expect(page.querySelector('app-furniture-handles [title="Elevación"]')).toBeTruthy();
    clickButtonWithText(controls, 'Bloquear');
    await fixture.whenStable();
    expect(page.querySelector('app-furniture-handles [title="Elevación"]')).toBeNull();
    expect(controls.querySelector('select')!.value).toBeTruthy();
    expect(inputs[1].matches(':disabled')).toBe(true);
    clickButtonWithText(controls, 'Desbloquear');
    await fixture.whenStable();
    expect(inputs[1].matches(':disabled')).toBe(false);
    expect(inputs[1].value).toBe('200');
    expect(page.querySelector('app-furniture-handles [title="Elevación"]')).toBeTruthy();
  });

  it('previews without committing and applies a design as one undoable edit', async () => {
    const product = sampleProduct('chair-3d', 'Silla Escandinava', 420);
    const post = vi.fn().mockReturnValue(of({
      explanation: 'Near the window', budget: 500, total: 420, remaining: 9, currencyCode: 'BOB',
      placements: [{ product, instanceId: null, x: 0, z: 0, rotation: 0 }],
    }));
    TestBed.overrideProvider(HttpClient, { useValue: { post } });
    TestBed.overrideProvider(AuthStateService, { useValue: { isAuthenticated: signal(true),
      currentUser: signal({ id: 'account' }), isSessionVerified: signal(false) } });
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    const page: HTMLElement = fixture.nativeElement;
    const editor = fixture.debugElement.injector.get(FurnitureEditor);
    clickButtonWithText(page, 'Diseñar con IA');
    await fixture.whenStable();
    const panel = page.querySelector('app-room-designer')!;
    for (const action of ['Descartar', 'Aplicar']) {
      panel.querySelector('textarea')!.value = 'Add a chair';
      clickButtonWithText(panel, 'Generar propuesta');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(panel.textContent).toContain('420');
        expect(page.querySelector('app-room-budget')?.textContent).toContain('Silla Escandinava');
      });
      expect(editor.items()).toHaveLength(0);
      clickButtonWithText(panel, action);
      await fixture.whenStable();
      if (action === 'Descartar') expect(page.querySelector('app-room-budget tbody')).toBeNull();
    }
    expect(editor.items()).toHaveLength(1);
    editor.undo();
    expect(editor.items()).toHaveLength(0);
  });

  it('renders the active view immediately before downloading a PNG', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,AAAA');
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderer.render.mockClear();
    clickButtonWithText(page, 'Descargar captura PNG');
    await fixture.whenStable();
    expect(renderer.render).toHaveBeenCalled();
    expect(encode).toHaveBeenCalledWith('image/png');
    expect(download.mock.instances[0]).toMatchObject({ download: 'Muvia.png' });
  });

  it('keeps an independent copy and restores the original scanned room', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const click = async (text: string) => {
      clickButtonWithText(page, text);
      await fixture.whenStable();
    };
    await click('Ejemplo sintético');
    await click('Reemplazar');
    await click('Vaciar habitación escaneada');
    await click('Guardar proyecto');
    await click('Duplicar distribución');
    expect(page.textContent).toContain('Mi habitación (2)');
    await click('Restablecer habitación');
    expect(page.textContent).toContain('Ocultar');
    await click('Abrir · Mi habitación (2)');
    expect(page.textContent).toContain('Mostrar');
    expect(page.textContent).toContain('500 cm');
  });

  it('loads the last session with catalog models, transforms and budget after navigation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    clickButtonWithText(fixture.nativeElement, 'Catálogo');
    await fixture.whenStable();
    clickButtonWithText(fixture.nativeElement, 'Silla Escandinava');
    await fixture.whenStable();
    const editor = fixture.debugElement.injector.get(FurnitureEditor);
    editor.adjust('rotation', 90);
    editor.budget.set(550);
    await fixture.whenStable();
    fixture.destroy();
    const next = TestBed.createComponent(VirtualRoom);
    await next.whenStable();
    clickButtonWithText(next.nativeElement, 'Recuperar última sesión');
    await next.whenStable();
    const restored = next.debugElement.injector.get(FurnitureEditor);
    expect(restored.items()[0]).toMatchObject({ rotation: 90, product: { price: 420 } });
    expect(restored.budget()).toBe(550);
    expect(restored.canUndo()).toBe(false);
  });

  it('offers valid placements for intersecting pieces and refreshes warnings on undo', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    clickButtonWithText(page, 'Silla Escandinava');
    await fixture.whenStable();
    const editor = fixture.debugElement.injector.get(FurnitureEditor);
    editor.duplicate();
    editor.move(0, 0);
    await fixture.whenStable();
    expect(page.querySelector('app-room-budget tbody tr td:nth-child(2)')?.textContent).toContain('2');
    expect(page.querySelector('app-room-budget tbody tr td:last-child')?.textContent).toContain('840');
    const toolbar = page.querySelector('app-furniture-controls')!;
    expect(toolbar.textContent).toContain('se superponen');
    clickButtonWithText(toolbar, 'Ver espacios libres');
    await fixture.whenStable();
    page.querySelector<HTMLButtonElement>('button[aria-label="Mover a la posición 1"]')!.click();
    await fixture.whenStable();
    expect(toolbar.textContent).toContain('Mueble más cercano');
    expect(editor.spatial().conflicts).toHaveLength(0);
    editor.undo();
    await fixture.whenStable();
    expect(toolbar.textContent).toContain('se superponen');
  });

  it('groups slider edits and handles shortcuts outside text fields', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    clickButtonWithText(page, 'Silla Escandinava');
    await fixture.whenStable();
    const editor = fixture.debugElement.injector.get(FurnitureEditor);
    const controls = page.querySelector('app-furniture-controls')!;
    const slider = controls.querySelector<HTMLInputElement>('#scale')!;
    const key = (key: string, ctrlKey = false, shiftKey = false, target: EventTarget = document) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, shiftKey, bubbles: true }));

    for (const value of ['110', '140']) {
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
    }
    slider.dispatchEvent(new Event('change'));
    expect(editor.selected()?.scale).toBe(1.4);
    key('z', true);
    expect(editor.selected()?.scale).toBe(1);
    key('z', true, true);
    key('d', true);
    await fixture.whenStable();
    expect(editor.items()).toHaveLength(2);
    expect(controls.querySelector('select')!.value).toBe(editor.selected()?.instanceId);
    expect(editor.selected()?.scale).toBe(1.4);
    key('Delete', false, false, page.querySelector('input[type="search"]')!);
    expect(editor.items()).toHaveLength(2);
    clickButtonWithText(controls, 'Bloquear');
    await fixture.whenStable();
    expect(editor.selected()).toBeUndefined();
    page.querySelector<HTMLButtonElement>('[aria-label="Desbloquear Silla Escandinava 2"]')!.click();
    await fixture.whenStable();
    expect(editor.selected()?.locked).toBe(false);
    key('Delete');
    key('z', true);
    key('Escape');
    expect(editor.items()).toHaveLength(2);
    expect(editor.selected()).toBeUndefined();
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();
  });

  it('searches and filters Muvia catalog products, identifies 3D availability, places multiple instances via click and drag-drop, and reuses cached GLB models', async () => {
    const fixture = TestBed.createComponent(VirtualRoom);
    await fixture.whenStable();
    resize(800, 600);
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;

    clickButtonWithText(page, 'Catálogo');
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(searchProducts).toHaveBeenCalledWith(
      { search: '', categoryId: undefined, page: 1, limit: 6, requireImage: true, marketCode: 'BO' },
      { errorFeedback: 'local' },
    );
    expect(GLTFLoader.prototype.loadAsync).not.toHaveBeenCalled();

    const catalogRoot = page.querySelector('app-room-catalog')!;
    expect(catalogRoot.textContent).toContain('Silla Escandinava');
    expect(catalogRoot.textContent).toContain('Lámpara Artesanal');
    expect(catalogRoot.textContent).toContain('Sin 3D');

    const chairCard = [...catalogRoot.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('Silla Escandinava'),
    )!;
    const lampCard = [...catalogRoot.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('Lámpara Artesanal'),
    )!;
    expect(chairCard.disabled).toBe(false);
    expect(lampCard.disabled).toBe(true);

    // Filter by category and search term.
    const categorySelect = catalogRoot.querySelector<HTMLSelectElement>('select')!;
    categorySelect.value = 'cat-chairs';
    categorySelect.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(searchProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoryId: 'cat-chairs', page: 1 }),
      { errorFeedback: 'local' },
    );

    const searchInput = catalogRoot.querySelector<HTMLInputElement>('input[type="search"]')!;
    searchInput.value = '  silla  ';
    searchInput.form!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(searchProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'silla', categoryId: 'cat-chairs', page: 1 }),
      { errorFeedback: 'local' },
    );

    // Click to place 1st and 2nd instances: GLB downloads on demand once and is reused.
    chairCard.click();
    await fixture.whenStable();
    fixture.detectChanges();
    chairCard.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledWith(
      'https://example.test/chair-3d.glb',
    );
    expect(page.textContent).toContain('Catálogo (2)');
    expect(catalogRoot.textContent).toContain('×2');

    // Drag and drop a 3rd instance onto the 3D viewport floor.
    const canvasWrapper = page.querySelector('canvas')!.parentElement!;
    const payload = JSON.stringify(sampleProduct('chair-3d', 'Silla Escandinava', 420));
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true }) as DragEvent;
    Object.defineProperty(dropEvent, 'dataTransfer', {
      value: {
        types: [VIRTUAL_ROOM_PRODUCT_MIME],
        getData: (type: string) => (type === VIRTUAL_ROOM_PRODUCT_MIME ? payload : ''),
      },
    });
    Object.defineProperty(dropEvent, 'clientX', { value: 400 });
    Object.defineProperty(dropEvent, 'clientY', { value: 300 });
    canvasWrapper.dispatchEvent(dropEvent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledOnce();
    expect(page.textContent).toContain('Catálogo (3)');

    // Remove one instance and verify 2 remain.
    catalogRoot
      .querySelector<HTMLButtonElement>('button[aria-label="Eliminar Silla Escandinava 1"]')!
      .click();
    await fixture.whenStable();
    expect(page.textContent).toContain('Catálogo (2)');
  });
});
