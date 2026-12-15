import { CameraFurniture } from './camera-furniture';
import { DepthOcclusion } from './depth/depth-occlusion';
import { GroundTracker } from './ground-tracker';
import { loadEngine, type XrEngine } from './xr-engine';

interface CameraEvents {
  ready(furniture: CameraFurniture, depth: DepthOcclusion): void;
  failed(): void;
}

export class CameraSession {
  private engine?: XrEngine;
  private furniture?: CameraFurniture;
  private depth?: DepthOcclusion;
  private canvasObserver?: ResizeObserver;
  private stopped = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: CameraEvents,
  ) {}

  async start(): Promise<void> {
    const engine = await loadEngine();
    if (this.stopped) return;
    this.engine = engine;
    const canvas = this.canvas;
    const fitCanvas = () => {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      const width = Math.round(clientWidth * window.devicePixelRatio);
      const height = Math.round(clientHeight * window.devicePixelRatio);
      if (canvas.width !== width || canvas.height !== height) this.depth?.invalidate();
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    };
    fitCanvas();
    this.canvasObserver = new ResizeObserver(fitCanvas);
    this.canvasObserver.observe(canvas);

    engine.XrController.configure({ scale: 'absolute' });
    engine.addCameraPipelineModules([
      engine.GlTextureRenderer.pipelineModule(),
      { name: 'muvia-camera-depth', onRender: () => this.depth?.render() },
      engine.Threejs.pipelineModule(),
      engine.XrController.pipelineModule(),
      {
        name: 'muvia-furniture',
        onStart: () => {
          if (this.stopped) return;
          const { scene, camera } = engine.Threejs.xrScene();
          engine.XrController.updateCameraProjectionMatrix({
            origin: camera.position.clone(), facing: camera.quaternion.clone(),
          });
          this.furniture = new CameraFurniture(canvas, scene, camera, new GroundTracker(engine.XrController));
          this.depth = new DepthOcclusion(canvas, scene, camera, (enableWorldPoints) => {
            engine.XrController.configure({ scale: 'absolute', enableWorldPoints });
          });
          this.events.ready(this.furniture, this.depth);
        },
        onUpdate: ({ processCpuResult }) => {
          const reality = processCpuResult.reality;
          const tracking = reality?.trackingStatus === 'NORMAL' && reality.trackingReason !== 'INITIALIZING';
          this.furniture?.update(tracking);
          this.depth?.update(tracking && !!this.furniture?.editor.active(), reality?.worldPoints);
        },
        onCameraStatusChange: ({ status }) => {
          if (!this.stopped && status === 'failed') this.events.failed();
        },
        onException: () => {
          if (!this.stopped) this.events.failed();
        },
      },
    ]);
    await engine.run({ canvas, webgl2: true });
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.canvasObserver?.disconnect();
    this.depth?.stop();
    this.depth = undefined;
    this.furniture?.dispose();
    this.furniture = undefined;
    this.engine?.stop();
    this.engine?.clearCameraPipelineModules();
  }
}
