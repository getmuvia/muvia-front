import * as THREE from 'three';

export interface SurfaceHit {
  type: 'DETECTED_SURFACE' | 'ESTIMATED_SURFACE' | 'FEATURE_POINT' | 'UNSPECIFIED';
  position: THREE.Vector3Like;
  rotation: THREE.QuaternionLike;
}

export interface WorldPoint {
  confidence: number;
  position: THREE.Vector3Like;
}

interface TrackingResult {
  trackingStatus: string;
  trackingReason?: string;
  worldPoints?: readonly WorldPoint[];
}

// The distributed engine exposes its browser API on window without TS declarations.
interface PipelineModule {
  name: string;
  onStart?(): void;
  onCameraStatusChange?(event: { status: string }): void;
  onException?(): void;
  onUpdate?(frame: { processCpuResult: { reality?: TrackingResult } }): void;
  onRender?(): void;
}

interface PipelineProvider {
  pipelineModule(): PipelineModule;
}

export interface XrEngine {
  initialize(): Promise<void>;
  loadChunk(name: 'slam'): Promise<void>;
  addCameraPipelineModules(modules: PipelineModule[]): void;
  clearCameraPipelineModules(): void;
  run(options: { canvas: HTMLCanvasElement; webgl2: boolean }): void | Promise<void>;
  stop(): void;
  GlTextureRenderer: PipelineProvider;
  Threejs: PipelineProvider & {
    xrScene(): { scene: THREE.Scene; camera: THREE.Camera };
  };
  XrController: PipelineProvider & {
    configure(options: { scale: 'absolute'; enableWorldPoints?: boolean }): void;
    hitTest(x: number, y: number, types: SurfaceHit['type'][]): SurfaceHit[];
    updateCameraProjectionMatrix(options: { origin: THREE.Vector3; facing: THREE.Quaternion }): void;
  };
}

let pending: Promise<XrEngine> | undefined;

function loadRuntime(): Promise<XrEngine> {
  const host: Window & { XR8?: XrEngine; THREE?: typeof THREE } = window;
  host.THREE = THREE;
  if (host.XR8) return Promise.resolve(host.XR8);

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const cleanup = () => {
      window.removeEventListener('xrloaded', ready);
      window.clearTimeout(timer);
      script.onerror = null;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error('Could not load the camera engine'));
    };
    const ready = () => {
      if (!host.XR8) return;
      cleanup();
      resolve(host.XR8);
    };
    const timer = window.setTimeout(fail, 30000);
    window.addEventListener('xrloaded', ready);
    script.src = new URL('xr/xr.js', document.baseURI).href;
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  });
}

export function loadEngine(): Promise<XrEngine> {
  pending ??= loadRuntime().then(async (engine) => {
    await engine.initialize();
    await engine.loadChunk('slam');
    return engine;
  }).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
