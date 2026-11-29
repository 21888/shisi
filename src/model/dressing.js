import * as THREE from 'three';
import { clothVertex, stockingShader, surfaceMaterial } from '../materials/shaders.js';
import { TAU, clamp, gauss, smooth } from '../math.js';
import { body } from '../scene/renderer.js';
import { markDressingShadow } from '../scene/yarn-shadows.js';
import { torsoHeight } from './anatomy.js';
import { posedPoint } from './pose.js';
import { createRolledRise } from './rolled-rise.js';
import { knitUniforms, legs } from './stockings.js';

const footLength = 1.12; // Same length in the material chart as footGeometry.
const visibleHem = 2.69;
const columns = 64, rows = 36;
const lower = new THREE.Vector3(), upper = new THREE.Vector3(), skinNormal = new THREE.Vector3();
const tail = new THREE.Vector3(), point = new THREE.Vector3(), center = new THREE.Vector3();
const grabLocal = new THREE.Vector3();

// Sample the measured knit, including the curved path around the heel. A course
// is distance along the sock; it always advances even where height is constant.
function sample(leg, course, col, target, normal) {
  const foot = course < footLength;
  const geometry = (foot ? leg.footKnit : leg.cloth).geometry;
  const count = foot ? leg.footRows : leg.V;
  const fraction = foot ? course / footLength : (course - footLength) / torsoHeight;
  const row = clamp(fraction, 0, 1) * count;
  const stride = leg.U + 1, lo = Math.floor(row) * stride + col;
  const hi = Math.min(count, Math.floor(row) + 1) * stride + col;
  const { position, normal: normals } = geometry.attributes;
  target.fromBufferAttribute(position, lo).lerp(upper.fromBufferAttribute(position, hi), row % 1);
  if (normal) normal.fromBufferAttribute(normals, lo).lerp(upper.fromBufferAttribute(normals, hi), row % 1).normalize();
  return target;
}

function atProgress(progress) {
  // The last few courses pass behind the hem before the sewn rise falls into place.
  return .07 + progress * (footLength + visibleHem - .07) + .32 * smooth(.94, 1, progress);
}

function ringCenter(leg, course, target) {
  sample(leg, course, 0, target);
  return target.add(sample(leg, course, leg.U / 2, tail)).multiplyScalar(.5);
}

export function getDressingAnchor(side, progress, target) {
  const leg = side < 0 ? legs[0] : legs[1];
  const course = Math.min(footLength + visibleHem, atProgress(progress));
  ringCenter(leg, course, target);
  return body.localToWorld(posedPoint(target, side));
}

// Anchor the pads to the posed lip, including its folds around the heel.
export function getCuffContact(side, pointer, target) {
  const leg = side < 0 ? legs[0] : legs[1];
  target.copy(pointer);
  if (!leg.calfRoll.visible && !leg.footRoll.visible) return target;
  const positions = leg.calfRoll.geometry.attributes.position;
  const row = (rows - 2) * (columns + 1);
  let nearest = Infinity;
  for (let i = 0; i < columns; i++) {
    point.fromBufferAttribute(positions, row + i);
    body.localToWorld(posedPoint(point, side));
    const distance = point.distanceToSquared(pointer);
    if (distance < nearest) {
      nearest = distance;
      target.copy(point);
    }
  }
  return target;
}

const cuffVertex = 'attribute float layers; varying float ply;\n' +
  clothVertex.replace('void main(){', 'void main(){ply=layers;');

function createRoll(leg) {
  const stride = columns + 1, count = stride * (rows + 1);
  const geometry = new THREE.BufferGeometry();
  const attributes = { position: 3, normal: 3, uv: 2, restWale: 3, riseWeave: 3, layers: 1 };
  for (const [name, size] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage));
  }
  const indices = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * stride + i, b = a + stride;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  geometry.setIndex(indices);
  const footPart = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) footPart.setAttribute(name, attribute);
  footPart.setIndex(geometry.index);
  const material = surfaceMaterial(stockingShader, { ...knitUniforms, poseSide: { value: leg.side } }, {
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, defines: { GATHERED_CUFF: 1 },
  });
  material.vertexShader = cuffVertex;
  leg.calfRoll = new THREE.Mesh(geometry, material);
  leg.footRoll = new THREE.Mesh(footPart, material);
  for (const mesh of [leg.calfRoll, leg.footRoll]) {
    mesh.frustumCulled = false;
    mesh.visible = false;
    body.add(mesh);
  }
  leg.footRows = leg.footKnit.geometry.attributes.position.count / (leg.U + 1) - 1;
}
for (const leg of legs) createRoll(leg);

const rise = createRolledRise(legs[0].calfRoll.material);
body.add(rise.mesh, rise.footMesh);
export const riseOverFeet = rise.footMesh;

const ends = legs.map(() => ({ progress: 1, phase: 'on', front: new THREE.Vector3(), back: new THREE.Vector3() }));

function connectRise() {
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i], end = ends[i];
    end.progress = leg.tryOn?.progress ?? 1;
    end.phase = leg.tryOn?.phase ?? 'on';
    // Sew both selvages into the inside quadrant of the leading fold.
    for (const [edge, spread] of [['front', .18], ['back', .32]]) {
      const u = .5 - leg.side * spread;
      if (leg.calfRoll.visible || leg.footRoll.visible) {
        const col = Math.round(u * columns);
        end[edge].fromBufferAttribute(leg.calfRoll.geometry.attributes.position, (rows - 3) * (columns + 1) + col);
      } else {
        sample(leg, end.progress ? footLength + 2.97 : .07, Math.round(u * leg.U), end[edge]);
      }
    }
  }
  rise.update(...ends);
}

function sheetRows(leg, course) {
  const footRows = Math.min(leg.footRows, Math.floor(course / footLength * leg.footRows));
  const legRows = Math.max(0, Math.floor((course - footLength) / torsoHeight * leg.V));
  // Courses in this range are below the bifurcation and have exactly U quads.
  leg.footKnit.geometry.setDrawRange(0, footRows * leg.U * 6);
  leg.cloth.geometry.setDrawRange(0, legRows * leg.U * 6);
  leg.footKnit.visible = footRows > 0;
  leg.cloth.visible = legRows > 0;
  return legRows ? footLength + legRows / leg.V * torsoHeight : footRows / leg.footRows * footLength;
}

function rollSurface(leg, progress, grip) {
  const geometry = leg.calfRoll.geometry;
  const { position, normal, uv, layers } = geometry.attributes;
  const course = atProgress(progress);
  const takeUp = Math.sqrt(1 - progress);
  const yarnWeight = Math.sqrt(clamp(knitUniforms.denier.value / 35, .18, 2));
  const spread = Math.min(.16 + (.15 + .048 * yarnWeight) * takeUp, course * .84);
  const begin = sheetRows(leg, Math.max(0, course - spread));
  const distance = course - begin;
  const bulk = (.014 + .034 * takeUp) * (.58 + .42 * yarnWeight)
    * (.34 + .66 * smooth(.02, .26, course));
  const hold = grip ? clamp(grip.strength ?? 1, 0, 1) : 0;
  let finger = 0;
  if (hold) {
    ringCenter(leg, course, center);
    posedPoint(center, leg.side);
    body.worldToLocal(grabLocal.copy(grip.point)).sub(center);
    finger = Math.atan2(grabLocal.x, grabLocal.z);
  }
  // Cloth below the leading roll stays pinned by contact with skin. Excess wale
  // length is taken up in three oblique folds and a rim that turns back inward.
  let splitRow = 0;
  const phase = leg.side * .69 + course * .82;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    if (begin + distance * t < footLength) splitRow = Math.min(rows, j + 1);
    for (let i = 0; i <= columns; i++) {
      const u = i / columns, a = (u - .5) * TAU;
      const pinch = Math.exp(3.9 * (Math.cos(a - finger) - 1)) * hold;
      // A narrow hanging crease dies away on one side of the calf, while the
      // adjacent crease opens up there. The separate waves never make a rigid torus.
      const slant = .12 * Math.sin(a + phase) + .085 * Math.cos(2 * a - phase);
      const root = .25 + slant + .065 * Math.sin(2 * a + .5 * phase);
      const middle = .53 - .10 * Math.cos(a + phase) + .055 * Math.sin(3 * a + phase);
      const hem = .79 + .05 * Math.cos(a - phase);
      const crest = t + .085 * pinch * Math.sin(TAU * t);
      const fall = .5 + .5 * Math.sin(a + phase);
      const fold1 = gauss(crest, root, .042 + .025 * fall) * (.14 + .74 * fall);
      const fold2 = gauss(crest, middle, .059) * (.19 + .71 * (1 - fall));
      const fold3 = gauss(crest, hem, .042 + .023 * fall) * (.23 + .43 * fall);
      const lip = gauss(crest, .935, .072);
      const tuck = .82 + .18 * Math.sin(3 * a + phase);
      const loft = bulk * tuck * (fold1 + fold2 + fold3 + lip * .72) * (1 - .42 * pinch);
      // Courses bunch up on the loaded side and relax in shallower diagonal
      // folds as they travel around the back of the calf.
      const tilt = distance * (.15 * Math.sin(a + phase) - .085 * Math.cos(2 * a)
        + .42 * pinch * (grip?.direction ?? 1));
      const curl = distance * .075 * smooth(.91, 1, t);
      const station = Math.max(0, begin + distance * t + tilt * smooth(.02, .88, t) - curl);
      sample(leg, station, Math.round(u * leg.U), point, skinNormal);
      point.addScaledVector(skinNormal, loft + .0007 * smooth(0, .14, t));
      const k = j * (columns + 1) + i;
      position.setXYZ(k, point.x, point.y, point.z);
      uv.setXY(k, u, (station - footLength + t * t * takeUp * .92) / torsoHeight);
      layers.setX(k, smooth(.045, .31, t) * (.38 + .32 * (fold1 + fold2 + fold3) + .44 * lip));
    }
  }
  geometry.computeVertexNormals();
  // Reconnect the periodic UV seam for grazing light at side/back views.
  for (let j = 0; j <= rows; j++) {
    const a = j * (columns + 1), b = a + columns;
    lower.fromBufferAttribute(normal, a).add(upper.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, lower.x, lower.y, lower.z);
    normal.setXYZ(b, lower.x, lower.y, lower.z);
  }
  for (const attr of [position, normal, uv, layers]) attr.needsUpdate = true;
  const split = splitRow * columns * 6;
  leg.footRoll.geometry.setDrawRange(0, split);
  geometry.setDrawRange(split, geometry.index.count - split);
  leg.footRoll.visible = split > 0;
  leg.calfRoll.visible = split < geometry.index.count;
}

export function setDressingLeg(side, progress, grip = null, phase = 'on') {
  const leg = side < 0 ? legs[0] : legs[1];
  leg.tryOn = { progress, grip, phase: phase === 'idle' ? 'remove' : phase };
  if (progress >= 1 || (progress <= 0 && phase !== 'putOn')) {
    const on = progress >= 1;
    for (const sheet of [leg.cloth, leg.footKnit]) {
      sheet.visible = on;
      sheet.geometry.setDrawRange(0, on ? Infinity : 0);
    }
    leg.calfRoll.visible = leg.footRoll.visible = false;
  } else {
    rollSurface(leg, clamp(progress, 0, 1), grip);
  }
  markDressingShadow(leg);
  connectRise();
}

// Keep thickness changes visible even when the user has released a half-dressed sock.
export function reshapeRolls() {
  for (const leg of legs) {
    if (!leg.calfRoll.visible && !leg.footRoll.visible) continue;
    const { progress, grip } = leg.tryOn;
    rollSurface(leg, progress, grip);
    markDressingShadow(leg);
  }
  connectRise();
}
