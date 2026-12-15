import { env, InferenceSession, Tensor } from 'onnxruntime-web/webgpu';
import {
  depthPixels, depthSize, normalizeFrame, type DepthRequest, type DepthResponse,
} from './depth-model';

let session: InferenceSession;
const input = new Tensor('float32', new Float32Array(depthPixels * 3), [1, 3, depthSize, depthSize]);

function reply(message: DepthResponse): void {
  postMessage(message, { transfer: message.type === 'depth' ? [message.meters.buffer] : [] });
}

async function start(baseUrl: string): Promise<void> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return reply({ type: 'unsupported' });
  env.webgpu.adapter = adapter;
  env.wasm.numThreads = 1;
  env.wasm.wasmPaths = {
    wasm: new URL('ort-wasm-simd-threaded.asyncify.wasm', baseUrl).href,
  };
  const response = await fetch(new URL('hypersim-small-294-v1.onnx', baseUrl), {
    cache: 'force-cache',
  });
  if (!response.ok) throw new Error('Depth model unavailable');
  session = await InferenceSession.create(await response.arrayBuffer(), {
    executionProviders: ['webgpu'],
  });
  reply({ type: 'ready' });
}

async function estimate(pixels: Uint8ClampedArray): Promise<void> {
  normalizeFrame(pixels, input.data);
  const { predicted_depth: output } = await session.run({ pixel_values: input });
  try {
    const meters = output.data;
    if (!(meters instanceof Float32Array) || meters.length !== depthPixels) {
      throw new Error('Unexpected depth output');
    }
    // Never transfer a view into the runtime's shared memory.
    reply({ type: 'depth', meters: meters.slice() });
  } finally {
    output.dispose();
  }
}

addEventListener('message', ({ data }: MessageEvent<DepthRequest>) => {
  const work = data.type === 'start' ? start(data.baseUrl) : estimate(data.pixels);
  void work.catch(() => reply({ type: 'error' }));
});
