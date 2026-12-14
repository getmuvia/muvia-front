import { TestBed } from '@angular/core/testing';
import { BoxGeometry, Group, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ArItem } from '../ar-item';
import { ArRoom } from './ar-room';

const calls = vi.hoisted(() => ({
  dispose: vi.fn(),
  frame: vi.fn(),
}));

vi.mock('three', async (importOriginal) => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    xr = {
      setReferenceSpaceType: vi.fn(),
      setSession: vi.fn(),
      getReferenceSpace: () => ({}),
    };
    setAnimationLoop = calls.frame;
    render = vi.fn();
    dispose = calls.dispose;
  },
}));

function hit(x: number, normalY = 1, y = 0): void {
  const matrix = new Float32Array(16);
  matrix[5] = normalY;
  const frame = {
    getHitTestResults: () => [{
      getPose: () => ({ transform: { position: { x, y, z: -1 }, matrix } }),
    }],
  };
  calls.frame.mock.lastCall?.[0](0, frame);
}

describe('ArRoom', () => {
  const chair: ArItem = { id: 'chair', title: 'Chair', primaryImage: null, modelUrl: 'chair.glb' };
  const desk: ArItem = { id: 'desk', title: 'Desk', primaryImage: null, modelUrl: 'desk.glb' };
  const overlay = document.createElement('section');
  const surface = document.createElement('div');
  const requestSession = vi.fn();
  let session: EventTarget;
  let models: Group[];
  let room: ArRoom;

  beforeEach(() => {
    vi.clearAllMocks();
    models = [];
    // Other AR specs can load the furniture module before this suite runs.
    // Intercept the shared loader itself, including previously imported references.
    vi.spyOn(GLTFLoader.prototype, 'loadAsync');
    vi.mocked(GLTFLoader.prototype.loadAsync, { partial: true }).mockImplementation(async () => {
      const scene = new Group().add(new Mesh(new BoxGeometry()));
      models.push(scene);
      return { scene };
    });
    session = Object.assign(new EventTarget(), {
      end: vi.fn().mockResolvedValue(undefined),
      requestReferenceSpace: vi.fn().mockResolvedValue({}),
      requestHitTestSource: vi.fn().mockResolvedValue({ cancel: vi.fn() }),
    });
    requestSession.mockResolvedValue(session);
    vi.stubGlobal('navigator', { xr: { requestSession } });
    TestBed.configureTestingModule({ providers: [ArRoom] });
    room = TestBed.inject(ArRoom);
  });

  afterEach(() => {
    room.end();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps earlier pieces in the same session while placing and editing another', async () => {
    await room.start(overlay, chair, surface);
    expect(requestSession).toHaveBeenCalledWith('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: overlay },
    });
    expect(room.state()).toBe('moving');
    hit(1, 0);
    room.place([chair, desk]);
    expect(room.current()).toBe(chair);
    hit(1);
    room.place([chair, desk]);
    await vi.waitFor(() => expect(room.state()).toBe('moving'));
    expect(room.current()).toBe(desk);

    hit(2);
    room.place([chair, desk]);
    await room.select(chair);
    room.rotate();
    room.move();
    hit(3);
    const [first, second] = models.map((model) => model.parent!);
    expect(first.position.x).toBe(3);
    expect(first.rotation.y).not.toBe(0);
    expect(second.position.x).toBe(2);
    expect(second.rotation.y).toBe(0);
    room.remove(chair.id, [desk]);
    expect(room.current()).toBe(desk);
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledTimes(2);
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenNthCalledWith(1, chair.modelUrl);
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenNthCalledWith(2, desk.modelUrl);
    expect(requestSession).toHaveBeenCalledOnce();
  });

  it('removes a different item from the catalog without changing the active model', async () => {
    await room.start(overlay, chair, surface);
    hit(1);
    room.place([chair, desk]);
    await vi.waitFor(() => expect(room.state()).toBe('moving'));
    hit(2);
    room.place([chair, desk]);
    const [first, second] = models.map((model) => model.parent!);

    room.remove(chair.id, [desk]);
    expect(first.parent).toBeNull();
    expect(second.parent).not.toBeNull();
    expect(second.position.x).toBe(2);
    expect(room.current()).toBe(desk);
    expect(room.state()).toBe('placed');
  });

  it('keeps the height correction relative to the next physical hit and resets to that surface', async () => {
    await room.start(overlay, chair, surface);
    hit(1, 1, -1.5);
    room.place([chair, desk]);
    await vi.waitFor(() => expect(room.state()).toBe('moving'));
    hit(2, 1, -1.4);
    room.place([chair, desk]);
    const [first, second] = models.map((model) => model.parent!);
    const editor = room.editor()!;
    editor.setHeight(-8);
    editor.setScale(1.25);
    expect(second.position.y).toBeCloseTo(-1.48);
    expect(first.position.y).toBeCloseTo(-1.5);
    expect(first.scale.x).toBe(1);
    room.move();
    hit(3, 1, -1.2);
    room.place([chair, desk]);
    expect(second.position.y).toBeCloseTo(-1.28);
    editor.setHeight(0);
    expect(second.position.y).toBeCloseTo(-1.2);
    await room.select(chair);
    expect(editor.active()).toBe(first);
    expect(editor.scalePercent()).toBe(100);
    expect(second.scale.x).toBe(1.25);
  });

  it('recovers from denied camera access and releases the scene on native exit', async () => {
    requestSession.mockRejectedValueOnce(new Error('denied'));
    await room.start(overlay, chair, surface);
    expect(room.startFailed()).toBe(true);
    expect(room.active()).toBe(false);
    await room.start(overlay, chair, surface);
    expect(room.startFailed()).toBe(false);
    session.dispatchEvent(new Event('end'));
    expect(room.current()).toBeNull();
    expect(room.active()).toBe(false);
    expect(calls.dispose).toHaveBeenCalledOnce();
  });

  it('retries a failed model without starting another session', async () => {
    vi.mocked(GLTFLoader.prototype.loadAsync).mockRejectedValueOnce(new Error('offline'));
    await room.start(overlay, desk, surface);
    expect(room.state()).toBe('failed');
    await room.select(desk);
    expect(room.state()).toBe('moving');
    expect(GLTFLoader.prototype.loadAsync).toHaveBeenCalledTimes(2);
    expect(requestSession).toHaveBeenCalledOnce();
  });
});
