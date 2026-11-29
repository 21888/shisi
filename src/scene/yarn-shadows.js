import * as THREE from 'three';
import openWeave from '../materials/shaders/open-weave.glsl?raw';
import { legs } from '../model/stockings.js';
import { renderer } from './renderer.js';

// The original studio softbox casts the fine knit shadow onto the skin.
// Each leg keeps its own map so rolling one stocking only redraws that side.
const eye = new THREE.OrthographicCamera(-2.72, 2.72, 2.72, -2.72, .25, 9);
const focus = new THREE.Vector3(0, 1.94, 0);
eye.position.copy(focus).addScaledVector(new THREE.Vector3(-.73, .52, .87).normalize(), 5);
eye.lookAt(focus);
eye.updateMatrixWorld();
const lightMatrix = eye.projectionMatrix.clone().multiply(eye.matrixWorldInverse);
const yarnCoverage = openWeave + `
  varying vec2 vUv;
  void main(){
    float coverage=patterned>.5?openCoverage(vUv):1.;
    gl_FragColor=vec4(coverage,0.,0.,1.);
  }
`;
// Stacked turns of the cuff transmit less light than one layer of knit.
const rollCoverage = 'void main(){ gl_FragColor = vec4(1.,.55,0.,1.); }';

const passes = new Map();
for (const leg of legs) {
  const target = new THREE.WebGLRenderTarget(1024, 1024, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType),
  });
  Object.assign(leg.skin.material.uniforms, {
    yarnLightMatrix: { value: lightMatrix }, yarnDepth: { value: target.depthTexture },
    yarnCoverage: { value: target.texture },
  });
  const { bendLeft, bendRight } = leg.cloth.material.uniforms;
  passes.set(leg, {
    target, scene: new THREE.Scene(), meshes: new Map(),
    bend: leg.side < 0 ? bendLeft : bendRight,
    renderedBend: new THREE.Vector3(), renderedLift: 0, dirty: true,
  });
}

function syncCaster(pass, source, fragmentShader) {
  let mesh = pass.meshes.get(source);
  if (!mesh) {
    mesh = new THREE.Mesh(source.geometry, new THREE.ShaderMaterial({
      uniforms: source.material.uniforms,
      vertexShader: source.material.vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    }));
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    pass.scene.add(mesh);
    pass.meshes.set(source, mesh);
  }
  source.updateWorldMatrix(true, false);
  mesh.matrix.copy(source.matrixWorld);
  mesh.matrixWorldNeedsUpdate = true;
  mesh.visible = source.visible;
}

export function markDressingShadow(leg) {
  passes.get(leg).dirty = true;
}

function refreshYarnShadow(leg, pass, lift) {
  syncCaster(pass, leg.cloth, yarnCoverage);
  syncCaster(pass, leg.footKnit, yarnCoverage);
  if (leg.calfRoll) syncCaster(pass, leg.calfRoll, rollCoverage);
  if (leg.footRoll) syncCaster(pass, leg.footRoll, rollCoverage);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(pass.target);
  renderer.render(pass.scene, eye);
  renderer.setRenderTarget(previous);
  pass.renderedBend.copy(pass.bend.value);
  pass.renderedLift = lift;
  pass.dirty = false;
}

export function flushDressingShadows() {
  for (const [leg, pass] of passes) {
    const lift = leg.cloth.material.uniforms.footLift.value[leg.side < 0 ? 'x' : 'y'];
    if (pass.dirty || !pass.renderedBend.equals(pass.bend.value) || pass.renderedLift !== lift) {
      refreshYarnShadow(leg, pass, lift);
    }
  }
}

let lastStocking = -1, lastDenier = -1;
export function updateYarnShadows(stocking, denier) {
  if (stocking === lastStocking && denier === lastDenier) return;
  lastStocking = stocking;
  lastDenier = denier;
  for (const leg of legs) markDressingShadow(leg);
  flushDressingShadows();
}
