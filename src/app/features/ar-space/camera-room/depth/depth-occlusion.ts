import { signal } from '@angular/core';
import type { Camera, Scene } from 'three';
import type { WorldPoint } from '../xr-engine';
import { DepthFrame, maxFrameAgeMs } from './depth-frame';
import { depthPixels, depthSize, type DepthRequest, type DepthResponse } from './depth-model';
import { DepthPlane } from './depth-plane';

type DepthState = 'off' | 'loading' | 'active' | 'unsupported' | 'error';
const minIntervalMs = 125;

export class DepthOcclusion {
  readonly state = signal<DepthState>('off');
  private worker?: Worker;
  private capture?: CanvasRenderingContext2D;
  private plane?: DepthPlane;
  private pending?: DepthFrame;
  private displayed?: DepthFrame;
  private points?: readonly WorldPoint[];
  private ready = false;
  private nextCapture = 0;
  private slowFrames = 0;
  private timeout?: number;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly setWorldPoints: (enabled: boolean) => void,
  ) {}

  toggle(): void {
    if (this.worker) return this.stop();
    if (!navigator.gpu || typeof Worker === 'undefined') return this.state.set('unsupported');
    try {
      const surface = document.createElement('canvas');
      surface.width = surface.height = depthSize;
      const capture = surface.getContext('2d', { willReadFrequently: true });
      if (!capture) return this.state.set('unsupported');
      this.capture = capture;
      this.state.set('loading');
      const worker = new Worker(new URL('./depth.worker', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = ({ data }: MessageEvent<DepthResponse>) => {
        if (this.worker === worker) this.receive(data);
      };
      worker.onmessageerror = worker.onerror = () => {
        if (this.worker === worker) this.stop('error');
      };
      this.timeout = window.setTimeout(() => this.stop('error'), 90000);
      worker.postMessage({
        type: 'start', baseUrl: new URL('depth/', document.baseURI).href,
      } satisfies DepthRequest);
    } catch {
      this.stop('error');
    }
  }

  update(tracking: boolean, points: readonly WorldPoint[] = []): void {
    if (!this.worker) return;
    this.points = tracking ? points : undefined;
    if (!tracking) this.invalidate();
  }

  invalidate(): void {
    this.pending = this.displayed = undefined;
    if (this.plane) this.plane.visible = false;
  }

  // XR8 has rendered its cropped camera feed here, but has not drawn any virtual objects.
  render(now = performance.now()): void {
    if (!this.worker || !this.capture || !this.plane || !this.points) return;
    if (document.hidden || !this.canvas.width || !this.canvas.height) return this.invalidate();
    if (this.displayed && !this.displayed.matches(this.camera, now)) {
      this.displayed = undefined;
      this.plane.visible = false;
    }
    if (!this.ready || now < this.nextCapture) return;
    try {
      const frame = new DepthFrame(this.canvas, this.camera, now, this.points);
      const { left, top, width, height } = frame;
      this.capture.clearRect(0, 0, depthSize, depthSize);
      this.capture.drawImage(this.canvas, left, top, width, height);
      const pixels = this.capture.getImageData(0, 0, depthSize, depthSize).data;
      this.pending = frame;
      this.ready = false;
      this.nextCapture = now + minIntervalMs;
      this.timeout = window.setTimeout(() => this.stop('error'), 15000);
      this.worker.postMessage({ type: 'frame', pixels } satisfies DepthRequest, [pixels.buffer]);
    } catch {
      this.stop('error');
    }
  }

  private receive(message: DepthResponse): void {
    window.clearTimeout(this.timeout);
    this.ready = true;
    if (message.type === 'ready') {
      this.plane = new DepthPlane();
      this.scene.add(this.plane);
      this.setWorldPoints(true);
      return;
    }
    if (message.type !== 'depth') return this.stop(message.type);
    const frame = this.pending;
    this.pending = undefined;
    if (!frame || !this.plane || document.hidden) return;
    const now = performance.now();
    if (now - frame.time > maxFrameAgeMs) {
      if (++this.slowFrames >= 3) this.stop('error');
      return;
    }
    this.slowFrames = 0;
    if (!frame.matches(this.camera, now)) return;
    if (message.meters.length !== depthPixels) return this.stop('error');
    this.plane.show(frame, message.meters);
    this.displayed = frame;
    this.state.set('active');
  }

  stop(state: DepthState = 'off'): void {
    window.clearTimeout(this.timeout);
    this.worker?.terminate();
    this.worker = undefined;
    this.capture = undefined;
    this.ready = false;
    this.slowFrames = this.nextCapture = 0;
    this.points = undefined;
    this.invalidate();
    if (this.plane) {
      this.plane.dispose();
      this.plane = undefined;
      this.setWorldPoints(false);
    }
    this.state.set(state);
  }
}
