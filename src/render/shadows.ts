// Sombra de longe. A sombra em tempo real só cobre uns 25 m em volta do jogador; o resto da pista usa um mapa
// feito uma vez, ao montar o mundo, e lido no lugar dela dali em diante.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { SUN } from './sky';
import { REFLECTED } from './water';

/** A luz de índice 1 só empresta o mapa de sombra à de índice 0: não ilumina nada. */
export function installFarShadow(): void {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const from = chunk.indexOf('directionalLight = directionalLights[ i ];');
  const to = chunk.indexOf('#pragma unroll_loop_end', from);
  const body = chunk.slice(from, to);
  const brace = body.lastIndexOf('}');
  const shadow = /directLight\.color \*= [^;]+;/;
  if (from < 0 || !shadow.test(body)) throw new Error('lights_fragment_begin mudou no Three.js');
  const both = body.slice(0, brace).replace(shadow, (one) => `
    #if NUM_DIR_LIGHT_SHADOWS > 1
      if ( directLight.visible && receiveShadow ) {
        vec2 away = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 ) * 2.0;
        float far = smoothstep( 0.84, 0.98, max( away.x, away.y ) );
        float lit = 1.0;
        if ( far < 1.0 ) lit = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
        if ( far > 0.0 ) lit = mix( lit, getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), far );
        directLight.color *= lit;
      }
    #else
      ${one}
    #endif`);
  THREE.ShaderChunk.lights_fragment_begin = `${chunk.slice(0, from)}
    #if UNROLLED_LOOP_INDEX == 0 || NUM_DIR_LIGHT_SHADOWS < 2
    ${both}
    #endif
    ${body.slice(brace)}${chunk.slice(to)}`;
}

export class FarShadow {
  readonly light = new THREE.DirectionalLight('#000000', 0);
  private readonly scrap = new THREE.WebGLRenderTarget(4, 4);
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1);

  constructor(size: number) {
    this.light.castShadow = true;
    this.light.layers.enable(REFLECTED);
    const s = this.light.shadow;
    s.mapSize.set(size, size);
    s.autoUpdate = false;
    s.normalBias = 0.22;
    s.bias = -0.0008;
    s.radius = 1.6;
  }

  /** Fotografa as sombras do cenário inteiro; `hidden` é o que se mexe e não pode ficar gravado. */
  bake(renderer: THREE.WebGLRenderer, scene: THREE.Scene, world: THREE.Group, track: Track, hidden: THREE.Object3D[]): void {
    const box = new THREE.Box2();
    const p = new THREE.Vector2();
    for (let s = 0; s < track.length; s += 4) {
      const q = track.at(s);
      box.expandByPoint(p.set(q.x, q.z));
    }
    const mid = box.getCenter(new THREE.Vector2());
    const reach = box.getSize(new THREE.Vector2()).length() / 2 + 22;
    this.light.target.position.set(mid.x, 0, mid.y);
    this.light.position.set(mid.x, 0, mid.y).addScaledVector(SUN, 260);
    this.light.updateMatrixWorld();
    this.light.target.updateMatrixWorld();
    Object.assign(this.light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 520 });
    this.light.shadow.camera.updateProjectionMatrix();

    // as plantas trocam de versão pela distância: aqui valem todas as que fazem sombra
    const before: [THREE.Object3D, boolean][] = hidden.map((o) => [o, o.visible]);
    for (const o of hidden) o.visible = false;
    world.traverse((o) => {
      if (!o.castShadow || o.visible) return;
      before.push([o, o.visible]);
      o.visible = true;
    });
    this.light.shadow.needsUpdate = true;
    const target = renderer.getRenderTarget();
    // câmera virada para o vazio: só o mapa de sombra é desenhado
    this.eye.position.set(0, -5000, 0);
    this.eye.updateMatrixWorld();
    renderer.setRenderTarget(this.scrap);
    renderer.render(scene, this.eye);
    renderer.setRenderTarget(target);
    for (const [o, v] of before) o.visible = v;
  }
}
