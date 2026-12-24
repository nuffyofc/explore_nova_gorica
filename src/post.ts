import * as THREE from 'three';
import { N8AOPostPass } from 'n8ao';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing';

/** Desktop only: contact shadows, a soft glow round lamps, smooth edges. Dropped first when a computer cannot keep up. */
export class Finish {
  private composer: EffectComposer;
  constructor(private gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera) {
    this.composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType });
    this.composer.addPass(new RenderPass(scene, cam));
    const ao = new N8AOPostPass(scene, cam, innerWidth, innerHeight);
    Object.assign(ao.configuration, { aoRadius: 2.2, distanceFalloff: 0.8, intensity: 2.4, halfRes: true, gammaCorrection: false });
    ao.setQualityMode('Medium'); ao.configuration.halfRes = true;
    this.composer.addPass(ao);
    this.composer.addPass(new EffectPass(cam, new SMAAEffect(), new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.1, luminanceSmoothing: 0.4, intensity: 0.55 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
  }
  size(w: number, h: number) { this.composer.setSize(w, h, false); }
  render(dt: number, exposure: number) { this.gl.toneMappingExposure = exposure; this.composer.render(dt); }
  dispose() { this.composer.dispose(); }
}
