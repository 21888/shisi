import * as THREE from 'three';
import { inspectionLight } from './wardrobe.js';
import { poseUniforms } from '../model/pose.js';
import vertexShader from './shaders/vertex-shader.glsl?raw';
import common from './shaders/common.glsl?raw';
import skinLayers from './shaders/skin-layers.glsl?raw';
import torsoLight from './shaders/torso-light.glsl?raw';
import skinFragment from './shaders/skin-shader.glsl?raw';
import openWeave from './shaders/open-weave.glsl?raw';
import knitFragment from './shaders/stocking-shader.glsl?raw';
import skirtFabric from './shaders/skirt-fabric.glsl?raw';
import skirtSource from './shaders/skirt-fragment.glsl?raw';

const clothVertex = vertexShader
  .replace('varying vec2 vUv;', 'attribute vec3 restWale, riseWeave; varying vec3 yarnAxis, riseChart; varying vec2 vUv;')
  .replace('vUv=uv;', `vUv=uv;
   riseChart=riseWeave;
   vec3 bentWale=restWale+slope*restWale.y;
   bentWale.y+=soleSlope*restWale.z;
   yarnAxis=mat3(modelMatrix)*bentWale;`);
const skinShader = common + skinLayers + torsoLight + skinFragment;
const stockingShader = common + openWeave + knitFragment;
const skirtFragment = common + skirtFabric + skirtSource;

function surfaceMaterial(fragmentShader, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: { ...poseUniforms, poseSide: { value: 0 }, ...uniforms, inspectionLight },
    ...extra,
  });
}

export {
  clothVertex, common, skinLayers, skinShader, skirtFabric, skirtFragment, stockingShader,
  surfaceMaterial, torsoLight, vertexShader,
};
