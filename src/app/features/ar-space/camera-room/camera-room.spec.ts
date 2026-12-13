import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { CameraRoom } from './camera-room';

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
