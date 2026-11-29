import { MathUtils, Vector2, Vector3 } from 'three';
import { legCenter } from './anatomy.js';

// Flexing the working leg brings its patella forwards. At the toe and heel,
// lift the sole enough for the rolled nylon to pass underneath.
const dressingAmplitude = .5;
const stations = new Vector3(.08, 1.62, 2.80);
const left = new Vector3();
const right = new Vector3();
const targetLoad = new Vector2();
const load = new Vector2();
const pull = new Vector2();
const following = new Vector2();
const knee = new Vector2();
const targetLift = new Vector2();
const lift = new Vector2();
const ankleDepth = new Vector2(legCenter(0, -1).z, legCenter(0, 1).z);
const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export const poseUniforms = {
  bendStations: { value: stations },
  bendLeft: { value: left },
  bendRight: { value: right },
  footLift: { value: lift },
  ankleDepth: { value: ankleDepth },
};

export function setPoseLoad(side, amount, coverage = 1) {
  const key = side < 0 ? 'x' : 'y';
  targetLoad[key] = MathUtils.clamp(amount, 0, 1);
  targetLift[key] = amount > 0 ? dressingAmplitude * (1 - MathUtils.smoothstep(coverage, .28, .41)) : 0;
}

// A moving cuff briefly loads the knee, even for a single keyboard step.
export function reactToPull(side) {
  if (!reducedMotion?.matches) pull[side < 0 ? 'x' : 'y'] = 1;
}

export function advancePose(dt) {
  const blend = reducedMotion?.matches ? 1 : -Math.expm1(-12 * dt);
  knee.set(Math.max(targetLoad.x, pull.x), Math.max(targetLoad.y, pull.y));
  load.lerp(knee, blend);
  lift.lerp(targetLift, blend);
  following.lerp(load, reducedMotion?.matches ? 1 : -Math.expm1(-7 * dt));
  pull.multiplyScalar(Math.exp(-5 * dt));
  if (pull.lengthSq() < 1e-5) pull.set(0, 0);
  if (load.distanceToSquared(targetLoad) < 1e-5) load.copy(targetLoad);
  if (lift.distanceToSquared(targetLift) < 1e-5) lift.copy(targetLift);
  if (following.distanceToSquared(load) < 1e-5) following.copy(load);
  // Both knees draw inward. The supporting leg follows a moment later.
  const l = dressingAmplitude * Math.max(load.x, .68 * following.y);
  const r = dressingAmplitude * Math.max(load.y, .68 * following.x);
  left.set(.10 * l, -.034 * l, .16 * l);
  right.set(-.10 * r, -.034 * r, .16 * r);
  return pull.lengthSq() > 0 || !load.equals(targetLoad) || !lift.equals(targetLift) || !following.equals(load);
}

// Anchor picking and markers follow the same Hermite profile as the vertex shader.
export function posedPoint(point, side, target = point) {
  const { y, z } = point;
  target.copy(point);
  if (y >= stations.z) return target;
  const start = y < stations.y ? stations.x : stations.z;
  const t = Math.max(0, (y - start) / (stations.y - start));
  const profile = t * t * (3 - 2 * t);
  target.addScaledVector(side < 0 ? left : right, profile);
  if (y < stations.y) {
    const key = side < 0 ? 'x' : 'y';
    target.y += lift[key] * (1 - profile) * (.121 - .058 * (z - ankleDepth[key]));
  }
  return target;
}
