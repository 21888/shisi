import * as THREE from 'three';
import { scene, camera, renderer, body } from '../scene/renderer.js';
import { updateYarnShadows } from '../scene/yarn-shadows.js';
import { updateEdgeShadow } from '../scene/hem-shadow.js';
import { skirtUniforms, wardrobe } from '../materials/wardrobe.js';
import { texturesReady } from '../materials/skin.js';
import { legCenter, torsoMeshTop } from './anatomy.js';
import { poseUniforms } from './pose.js';
import { reshapeRolls, riseOverFeet } from './dressing.js';
import { skirtColumns } from './skirt-fit.js';
import { hemFacing, skirt, skirtPile, waistband } from './skirt.js';
import { upperBody } from './torso.js';
import { knitUniforms, legs } from './stockings.js';

const skirtMeshes = [skirt, skirtPile, waistband, hemFacing];
const footMeshes = [...legs.flatMap(leg => [leg.footSkin, leg.footKnit, leg.footRoll]), riseOverFeet];
const modelBounds = { bottom: -.51, top: torsoMeshTop };
updateEdgeShadow(skirt.geometry.attributes.position, skirtColumns);

// Close the top of the display form on the actual rim of the waist mesh.
const rim = upperBody.geometry.attributes.position;
const points = [0, torsoMeshTop, .045];
const capIndices = [];
for (let i = rim.count - 1; i >= 0 && rim.getY(i) > torsoMeshTop - .0001; i--) {
  points.push(rim.getX(i), torsoMeshTop, rim.getZ(i));
  const end = points.length / 3 - 1;
  if (end > 1) capIndices.push(0, end, end - 1);
}
const capGeometry = new THREE.BufferGeometry();
capGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
capGeometry.setIndex(capIndices);
const waistCap = new THREE.Mesh(capGeometry, new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'void main(){gl_FragColor=vec4(.81,.73,.65,1.);}',
}));
body.add(waistCap);

// The soft contact shadow stays on the studio floor when the camera orbits.
for (const leg of legs) {
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.8), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { footLift: poseUniforms.footLift, side: { value: leg.side } },
    vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `
      varying vec2 p;
      uniform vec2 footLift;
      uniform float side;
      void main(){
        float lift=side<0. ? footLift.x : footLift.y;
        float r=dot(p,p);
        // A raised sole leaves a broader penumbra and loses close contact occlusion.
        float penumbra=.15*exp((-4.+1.1*lift)*r)*(1.-.27*lift);
        float contact=.12*exp(-10.*r)*(1.-.84*lift);
        float a=(penumbra+contact)*(1.-smoothstep(.68,1.,r));
        gl_FragColor=vec4(.28,.22,.19,a);
      }`,
  }));
  shadow.rotation.x = -Math.PI / 2;
  const ankle = legCenter(0, leg.side);
  shadow.position.set(ankle.x, -.51, ankle.z + .29);
  shadow.renderOrder = -1;
  scene.add(shadow);
}

function setOutfit({ stocking, skirt: skirtIndex, denier }) {
  const yarn = wardrobe.stockings[stocking];
  knitUniforms.ivory.value = yarn.ivory;
  knitUniforms.yarnDye.value.fromArray(yarn.dye).multiplyScalar(1 / 255);
  knitUniforms.yarnSheen.value = yarn.sheen ?? 0;
  const changeWeight = knitUniforms.denier.value !== denier;
  knitUniforms.denier.value = denier;
  knitUniforms.patterned.value = yarn.map ? 1 : 0;
  if (yarn.map) {
    knitUniforms.yarnTile.value = yarn.map;
    knitUniforms.yarnRepeat.value.set(...yarn.repeat);
  }
  if (changeWeight) reshapeRolls();
  updateYarnShadows(stocking, denier);
  const textile = wardrobe.skirts[skirtIndex];
  skirtUniforms.skirtStyle.value = textile.map ? 1 : textile.dye ? 2 : 0;
  if (textile.map) skirtUniforms.skirtTile.value = textile.map;
  if (textile.dye) skirtUniforms.skirtDye.value.fromArray(textile.dye).multiplyScalar(1 / 255);
  skirtUniforms.napAmount.value = textile.pile ?? 1;
  skirtUniforms.skirtSheen.value = textile.sheen ?? 0;
  skirtUniforms.crestFade.value = textile.fade ?? 0;
}

function setViewAngle(yaw) {
  const left = legCenter(0, -1), right = legCenter(0, 1);
  const nearSide = (right.x - left.x) * Math.sin(yaw) + (right.z - left.z) * Math.cos(yaw) > 0 ? 1 : -1;
  for (const leg of legs) {
    const order = leg.side === nearSide ? 2 : 1;
    leg.cloth.renderOrder = order;
    leg.footKnit.renderOrder = order;
    leg.calfRoll.renderOrder = leg.footRoll.renderOrder = order;
  }
}

setOutfit({ stocking: 0, skirt: 0, denier: 20 });
export {
  scene, camera, renderer, body, wardrobe, skirtMeshes, footMeshes, modelBounds,
  setOutfit, setViewAngle, texturesReady,
};
