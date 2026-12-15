import {
  DataTexture, FloatType, LinearFilter, Mesh, PlaneGeometry, RedFormat, ShaderMaterial, Vector4,
} from 'three';
import type { DepthFrame } from './depth-frame';
import { depthSize } from './depth-model';

// Write real surfaces into the same depth buffer that Three.js uses for furniture.
// The camera feed keeps its original color. A small bias protects contact with the floor.
export class DepthPlane extends Mesh<PlaneGeometry, ShaderMaterial> {
  private readonly texture = new DataTexture(null, depthSize, depthSize, RedFormat, FloatType);
  private readonly region = new Vector4();
  private readonly scaleFactor = { value: 1 };

  constructor() {
    super(new PlaneGeometry(2, 2), new ShaderMaterial({
      colorWrite: false,
      vertexShader: `
        varying vec2 screenUv;
        void main() {
          screenUv = vec2(uv.x, 1.0 - uv.y);
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform mat4 projectionMatrix;
        uniform sampler2D measuredDepth;
        uniform vec4 region;
        uniform float scaleFactor;
        varying vec2 screenUv;
        void main() {
          float z = texture2D(measuredDepth, region.xy + screenUv * region.zw).r * scaleFactor;
          if (!(z > 0.05 && z < 20.0)) discard;
          float biasedZ = z + max(0.05, z * 0.08);
          vec4 clip = projectionMatrix * vec4(0.0, 0.0, -biasedZ, 1.0);
          gl_FragDepth = 0.5 * (clip.z / clip.w + 1.0);
        }
      `,
    }));
    this.texture.internalFormat = 'R16F';
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.material.uniforms = {
      measuredDepth: { value: this.texture },
      region: { value: this.region },
      scaleFactor: this.scaleFactor,
    };
    this.visible = false;
    this.frustumCulled = false;
    this.renderOrder = -Infinity;
  }

  show(frame: DepthFrame, meters: Float32Array): void {
    this.region.set(frame.left + 0.5, frame.top + 0.5, frame.width - 1, frame.height - 1)
      .divideScalar(depthSize);
    this.scaleFactor.value = frame.scale(meters, this.scaleFactor.value);
    this.texture.image.data = meters;
    this.texture.needsUpdate = true;
    this.visible = true;
  }

  dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.texture.dispose();
    this.material.dispose();
  }
}
