import * as THREE from 'three';
import { TAU, smooth } from '../math.js';
import { grid } from '../model/geometry.js';
import { camera, scene } from './renderer.js';

// Loft a continuous, tapered glove around the pinch. Its local origin is the
// contact between the thumb pad and index pad, and +X points towards the wrist.
const glove = new THREE.Group();
scene.add(glove);
glove.visible = false;
const knitCanvas = document.createElement('canvas');
knitCanvas.width = knitCanvas.height = 64;
const knitPen = knitCanvas.getContext('2d');
knitPen.fillStyle = '#888';
knitPen.fillRect(0, 0, 64, 64);
knitPen.lineWidth = 1.5;
knitPen.strokeStyle = '#bababa';
for (let y = -8; y < 72; y += 8)
  for (let x = -8; x < 72; x += 8) {
    knitPen.beginPath();
    knitPen.moveTo(x, y);
    knitPen.quadraticCurveTo(x + 1, y + 4, x + 4, y + 6);
    knitPen.quadraticCurveTo(x + 7, y + 4, x + 8, y);
    knitPen.stroke();
  }
const knit = new THREE.CanvasTexture(knitCanvas);
knit.wrapS = knit.wrapT = THREE.RepeatWrapping;
knit.repeat.set(3, 5);
const gloveMat = new THREE.MeshStandardMaterial({
  color: 0xe2dcd0,
  roughness: 0.92,
  bumpMap: knit,
  bumpScale: 0.0008,
});
const cuffMat = new THREE.MeshStandardMaterial({
  color: 0xbab8ac,
  roughness: 1,
  bumpMap: knit,
  bumpScale: 0.001,
});
scene.add(new THREE.HemisphereLight(0xfff5e6, 0x617075, 1.28));
const taskLight = new THREE.DirectionalLight(0xfff4e6, 1.9);
taskLight.position.set(-3, 4, 4);
scene.add(taskLight);
const handJoints = [];
function gloveSection(rows, material, parent, depthScale) {
  const path = new THREE.CatmullRomCurve3(rows.map((r) => new THREE.Vector3(r[0], r[1], r[2])));
  const geometry = grid(20, (rows.length - 1) * 5, (u, v) => {
    const p = path.getPoint(v),
      t = path.getTangent(v);
    const across = new THREE.Vector3(0, 0, 1).cross(t).normalize(),
      depth = t.clone().cross(across);
    const phase = v * (rows.length - 1),
      j = Math.min(rows.length - 2, Math.floor(phase)),
      f = phase - j;
    const radius = THREE.MathUtils.lerp(rows[j][3], rows[j + 1][3], f * f * (3 - 2 * f));
    return p
      .addScaledVector(across, radius * Math.cos(TAU * u))
      .addScaledVector(depth, radius * depthScale * Math.sin(TAU * u));
  });
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
}
gloveSection(
  [
    [0.154, 0.025, 0.012, 0.005],
    [0.188, 0.025, 0.012, 0.061],
    [0.24, 0.018, 0.02, 0.084],
    [0.304, 0.006, 0.03, 0.078],
    [0.355, -0.004, 0.039, 0.063],
    [0.409, -0.012, 0.045, 0.053],
  ],
  gloveMat,
  glove,
  0.69,
);
function finger(rows, spread) {
  const root = new THREE.Vector3(...rows[0].slice(0, 3)),
    joint = new THREE.Group();
  joint.position.copy(root);
  glove.add(joint);
  handJoints.push({ joint, spread });
  gloveSection(
    rows.map(([x, y, z, r]) => [x - root.x, y - root.y, z - root.z, r]),
    gloveMat,
    joint,
    0.84,
  );
}
// Rounded knuckles, narrowed distal phalanges and soft pads follow the cloth.
finger(
  [
    [0.24, 0.03, 0.019, 0.039],
    [0.158, 0.065, 0.01, 0.031],
    [0.103, 0.071, 0.009, 0.027],
    [0.048, 0.041, 0.004, 0.021],
    [0.012, 0.017, 0, 0.016],
    [0, 0.01, 0, 0.003],
  ],
  -0.22,
);
finger(
  [
    [0.27, -0.012, 0.031, 0.043],
    [0.196, -0.045, 0.044, 0.034],
    [0.117, -0.058, 0.039, 0.03],
    [0.067, -0.043, 0.02, 0.023],
    [0.019, -0.015, 0.004, 0.017],
    [0.001, -0.009, 0, 0.003],
  ],
  0.25,
);
finger(
  [
    [0.24, 0.064, -0.005, 0.03],
    [0.175, 0.102, -0.012, 0.027],
    [0.115, 0.091, -0.019, 0.023],
    [0.089, 0.056, -0.015, 0.017],
    [0.105, 0.036, -0.007, 0.003],
  ],
  -0.14,
);
finger(
  [
    [0.268, 0.061, -0.035, 0.029],
    [0.217, 0.099, -0.046, 0.025],
    [0.169, 0.087, -0.058, 0.021],
    [0.15, 0.055, -0.048, 0.017],
    [0.168, 0.042, -0.032, 0.003],
  ],
  -0.11,
);
finger(
  [
    [0.292, 0.045, -0.052, 0.022],
    [0.257, 0.077, -0.067, 0.02],
    [0.218, 0.069, -0.077, 0.017],
    [0.211, 0.045, -0.067, 0.014],
    [0.226, 0.039, -0.052, 0.003],
  ],
  -0.09,
);
// The rolled cuff has a dark knit lining and a recessed opening at the wrist.
const cuffAxis = new THREE.Vector3(1, -0.14, 0.12).normalize();
const cuffRings = [
  [0.063, 0],
  [0.066, 0.004],
  [0.061, 0.042],
  [0.064, 0.047],
  [0.064, 0.052],
  [0.059, 0.055],
  [0.053, 0.052],
  [0.051, 0.04],
];
const cuff = new THREE.Mesh(
  new THREE.LatheGeometry(
    cuffRings.map(([r, v]) => new THREE.Vector2(r, v)),
    40,
  ),
  cuffMat,
);
cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cuffAxis);
cuff.position.set(0.354, -0.002, 0.038);
glove.add(cuff);
const lining = new THREE.Mesh(
  new THREE.CircleGeometry(0.053, 40),
  new THREE.MeshStandardMaterial({ color: 0x575750, roughness: 1, side: THREE.DoubleSide }),
);
lining.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), cuffAxis);
lining.position.copy(cuff.position).addScaledVector(cuffAxis, 0.038);
glove.add(lining);
const seamMat = new THREE.MeshStandardMaterial({ color: 0xbcb4a1, roughness: 1 });
for (const y of [-0.022, 0, 0.022]) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.217, 0.022 + y, 0.069),
    new THREE.Vector3(0.25, 0.02 + y, 0.079),
    new THREE.Vector3(0.288, 0.014 + y, 0.081),
    new THREE.Vector3(0.322, 0.008 + y * 0.76, 0.08),
  ]);
  glove.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0016, 5, false), seamMat));
}
const wrist = new THREE.Euler(0, 0, 0, 'ZYX');
let opening = 1;
let size = 0;

export function poseGlove(dt, contact, side, held, direction) {
  if (!contact && !glove.visible) return false;
  const target = held ? 0 : 1;
  opening = THREE.MathUtils.damp(opening, target, 30, dt);
  if (Math.abs(opening - target) < .005) opening = target;
  if (contact) {
    glove.position.copy(contact);
    wrist.set(.55, -.52 * side, direction * side * .18);
    glove.quaternion.setFromEuler(wrist).premultiply(camera.quaternion);
    size = 1;
  } else {
    size = Math.max(0, size - dt / .16);
  }
  for (const { joint, spread } of handJoints) joint.rotation.z = spread * opening;
  glove.scale.set((contact ? side : Math.sign(glove.scale.x)) * size, size, size);
  glove.visible = size > 0;
  return opening !== target || (!contact && size > 0);
}
