import * as THREE from 'three';
import { TAU, curveSlopes, gauss, sampleCurve, smooth } from '../math.js';
import { legCenter, legPoint, stanceHeight, torsoHeight } from './anatomy.js';
import { grid } from './geometry.js';

// Longitudinal sections from the toe tips to the ankle. The instep and the
// sole have separate rails: the heel stays under the tibia, while the dorsum
// sweeps forwards without a ledge where the skin joins the shank.
const sections = [
  // t, half breadth, dorsal y/z, plantar y/z (z measured from ankle centre)
  [0.00, .166, -.439, .793, -.439, .793],
  [0.025,.175, -.409, .778, -.462, .777],
  [0.07, .180, -.397, .752, -.483, .750],
  [0.15, .191, -.372, .688, -.49, .683],
  [0.25, .203, -.344, .588, -.495, .575],
  [0.39, .181, -.315, .444, -.484, .407],
  [0.52, .153, -.255, .315, -.483, .207],
  [0.64, .132, -.192, .245, -.495, .005],
  [0.73, .134, -.137, .207, -.498, -.120],
  [0.81, .141, -.091, .185, -.421, -.202],
  [0.90, .147, -.043, .172, -.265, -.211],
  [0.96, .15, -.014, .17, -.098, -.18],
  [1.00, .15, 0, .17, 0, -.17],
];
const slopes = curveSlopes(sections);
// The toe envelope recedes toward the lateral border, with shallow clefts
// under a single continuous layer of knit.
const toeLine = [
  [-1, -.068], [-.79, .003], [-.65, .012], [-.38, -.007],
  [-.14, -.001], [.065, -.027], [.23, -.026], [.39, -.052],
  [.53, -.054], [.66, -.087], [.79, -.087], [1, -.150],
];
const toeSlopes = curveSlopes(toeLine);

function footGeometry(side, gap, columns) {
  const ankle = legCenter(0, side), ankleY = stanceHeight(0, side);
  const rows = 64;
  const rings = Array.from({ length: rows + 1 }, (_, j) =>
    [1, 2, 3, 4, 5].map(k => sampleCurve(sections, slopes, j / rows, k)),
  );
  const geometry = grid(columns, rows, (u, v) => {
    if (v === 1) return legPoint(u, 0, side);
    const [width, topY, topZ, soleY, soleZ] = rings[Math.round(v * rows)];
    const angle = (u - .5) * TAU, s = Math.sin(angle), c = Math.cos(angle);
    const lateral = s * side, toe = 1 - smooth(.06, .37, v);
    const forward = (1 + c) / 2;
    const upper = Math.max(0, c);
    const lower = Math.max(0, -c);
    const arch = gauss(v, .47, .15) * smooth(-.06, .91, -lateral);
    // The first metatarsal is broader than the fifth, with a longer big toe.
    const forefoot = gauss(v, .25, .23);
    let x = s * (width + .009 * forefoot * Math.max(0, -lateral));
    x -= side * .018 * toe;
    let z = THREE.MathUtils.lerp(soleZ, topZ, forward);
    z += toe * sampleCurve(toeLine, toeSlopes, lateral, 1);
    // A planted ball and heel have a flatter underside than their dorsal arc.
    const contact = .65 * gauss(v, .24, .16) + .56 * gauss(v, .70, .12);
    const soleBlend = forward * (1 - contact * (1 - forward));
    let y = THREE.MathUtils.lerp(soleY, topY, soleBlend);
    y += .077 * arch * (.25 + .75 * lower);
    // Broad toe pads give the knit a soft crown over each digit. The big toe
    // carries more volume, while the lateral toes taper towards the floor.
    const pads = .024 * gauss(lateral, -.68, .31) + .018 * gauss(lateral, -.15, .21)
      + .014 * gauss(lateral, .23, .16) + .010 * gauss(lateral, .53, .13)
      + .007 * gauss(lateral, .80, .11);
    y += toe * (.005 - .012 * lateral) + pads * gauss(v, .085, .088)
      * upper * smooth(0, .035, v);
    // Lateral ankle prominence sits below the medial malleolus.
    x += s * (.016 * gauss(v, .875, .070) * Math.max(0, lateral)
      + .011 * gauss(v, .951, .055) * Math.max(0, -lateral)) * (1 - smooth(.965, 1, v));
    // Rotate the foot around the planted ball: a small heel rise should not
    // leave the forefoot hovering above the floor in the relaxed stance.
    const heelRise = ankleY * (1 - smooth(.30, .85, v));
    const turnOut = (side > 0 ? .18 : -.085) * (1 - smooth(.54, .96, v));
    const point = new THREE.Vector3(
      ankle.x + x * Math.cos(turnOut) + z * Math.sin(turnOut),
      ankleY + y - heelRise,
      ankle.z + z * Math.cos(turnOut) - x * Math.sin(turnOut),
    );
    // Meet the measured ankle rim and its near-vertical tangent exactly.
    const rim = legPoint(u, 0, side);
    point.x += (rim.x - ankle.x - .15 * s) * smooth(.85, 1, v);
    point.z += (rim.z - ankle.z - .17 * c) * smooth(.85, 1, v);
    return point;
  });

  const { position, normal, uv } = geometry.attributes;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  // Dorsal and plantar faces share a rounded front edge across the toe tips.
  for (let i = 0; i <= columns; i++) {
    const twin = ((columns * 1.5 - i) % columns + columns) % columns;
    a.fromBufferAttribute(normal, i).add(b.fromBufferAttribute(normal, twin)).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    normal.setXYZ(twin, a.x, a.y, a.z);
  }
  for (let i = 0; i < position.count; i++) {
    if (gap) {
      if (i >= position.count - columns - 1) a.copy(legPoint(uv.getX(i), 0, side, gap));
      else a.fromBufferAttribute(position, i).addScaledVector(b.fromBufferAttribute(normal, i), gap);
      position.setXYZ(i, a.x, a.y, a.z);
    }
    uv.setY(i, (uv.getY(i) - 1) * 1.12 / torsoHeight);
  }
  return geometry;
}

export { footGeometry };
