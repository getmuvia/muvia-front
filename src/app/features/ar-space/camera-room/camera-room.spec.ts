import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { BoxGeometry, Mesh, PerspectiveCamera, Scene } from 'three';
import { floorAligned } from '../furniture';
import { CameraFurniture } from './camera-furniture';
import { CameraRoom } from './camera-room';
import { GroundTracker } from './ground-tracker';

const engine = {
  initialize: vi.fn(),
  loadChunk: vi.fn(),
  addCameraPipelineModules: vi.fn(),
  clearCameraPipelineModules: vi.fn(),
  GlTextureRenderer: { pipelineModule: vi.fn() },
  Threejs: { pipelineModule: vi.fn() },
  XrController: { pipelineModule: vi.fn(), configure: vi.fn() },
  run: vi.fn(),
  stop: vi.fn(),
};

describe('CameraRoom', () => {
  let fixture: ComponentFixture<CameraRoom>;
  let room: CameraRoom;
  let dialog: HTMLDialogElement;
  const permission = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    permission.mockReset().mockResolvedValue('granted');
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission: permission });
    vi.clearAllMocks();
    vi.stubGlobal('XR8', engine);
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
    });
    fixture = TestBed.createComponent(CameraRoom);
    fixture.componentRef.setInput('items', [
      { id: 'desk', title: 'Desk', primaryImage: null, modelUrl: 'desk.glb' },
    ]);
    fixture.detectChanges();
    room = fixture.componentInstance;
    dialog = fixture.nativeElement.querySelector('dialog');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  it('asks for motion permission on tap, before loading the session, and handles denial', async () => {
    permission.mockResolvedValueOnce('denied');
    const opening = room.open();
    expect(permission).toHaveBeenCalledOnce();
    await opening;
    expect(room.error()).toBe(true);
    expect(engine.run).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
  });

  it('does not start the camera after leaving during a permission prompt', async () => {
    const opening = room.open();
    room.close();
    await opening;
    expect(engine.run).not.toHaveBeenCalled();
    expect(room.error()).toBe(false);
  });

  it('displays the active name and binds height and scale resets to that piece alone', async () => {
    const desk = room.items()[0];
    const chair = { ...desk, id: 'chair', title: 'Chair' };
    fixture.componentRef.setInput('items', [desk, chair]);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 1.5, 3);
    camera.lookAt(0, 0, 0);
    const furniture = new CameraFurniture(
      dialog.querySelector('canvas')!, new Scene(), camera, new GroundTracker({ hitTest: () => [] }),
      async (item) => floorAligned(new Mesh(new BoxGeometry()), item),
    );
    room.furniture.set(furniture);
    try {
      await furniture.toggle(desk);
      await furniture.toggle(chair);
      for (let t = 0; t <= 1200; t += 100) furniture.update(true, t);
      furniture.editor.setScale(1.5);
      fixture.detectChanges();
      const panel = dialog.querySelector('app-furniture-controls')!;
      expect(panel.textContent).toContain('Chair');
      expect(panel.textContent).toContain('150%');
      expect(dialog.querySelectorAll('button[aria-current=true]')).toHaveLength(1);
      expect(dialog.querySelectorAll('button[aria-pressed=true]')).toHaveLength(2);
      panel.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
      fixture.detectChanges();
      const range = panel.querySelector('input')!;
      range.value = '-23';
      range.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(furniture.editor.active()?.position.y).toBeCloseTo(-0.23);
      expect(panel.textContent).toContain('-23 cm');
      dialog.querySelector<HTMLButtonElement>('button[aria-current=false]')!.click();
      fixture.detectChanges();
      expect(panel.textContent).toContain('Desk');
      expect(range.value).toBe('0');
      expect(furniture.editor.scalePercent()).toBe(100);
      dialog.querySelector<HTMLButtonElement>('button[aria-current=false]')!.click();
      fixture.detectChanges();
      expect(range.value).toBe('-23');
      panel.querySelector<HTMLButtonElement>('button[aria-label]')!.click();
      panel.querySelector<HTMLButtonElement>('button.underline')!.click();
      expect(furniture.editor.active()?.scale.x).toBe(1);
      expect(furniture.editor.active()?.position.y).toBeCloseTo(0);
    } finally {
      furniture.dispose();
    }
  });

  it('stops a failed startup, accepts a retry and releases the camera on navigation', async () => {
    engine.run.mockRejectedValueOnce(new Error('Camera unavailable'));
    await room.open();
    expect(room.error()).toBe(true);
    expect(dialog.open).toBe(false);
    expect(engine.stop).toHaveBeenCalledOnce();
    expect(engine.clearCameraPipelineModules).toHaveBeenCalledOnce();
    await room.open();
    expect(room.error()).toBe(false);
    expect(dialog.open).toBe(true);
    expect(engine.XrController.configure).toHaveBeenCalledWith({ scale: 'absolute' });
    expect(engine.run).toHaveBeenCalledTimes(2);
    fixture.destroy();
    expect(engine.stop).toHaveBeenCalledTimes(2);
  });
});
