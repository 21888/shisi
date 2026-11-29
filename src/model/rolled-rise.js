import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, MathUtils, Mesh, Vector3,
} from 'three';
import { legCenter } from './anatomy.js';
import { smooth } from '../math.js';

const courses = 34;
const wales = 16;
const stride = wales + 1;
const vertexCount = (courses + 1) * stride;
const floorY = -.492;
const leftAnkle = legCenter(0, -1);
const rightAnkle = legCenter(0, 1);
const lerp = MathUtils.lerp;

function makeEdge() {
  return { front: new Vector3(), back: new Vector3() };
}

// When a toe slips out, its empty half comes to rest against the other side of
// the garment. Ease the transfer over the last toe courses, before contact ends.
function releasedEdge(target, end, support, side) {
  const release = end.phase === 'remove' ? 1 - smooth(0, .065, end.progress) : 0;
  for (const rail of ['front', 'back']) {
    const loose = target[rail].copy(support[rail]);
    loose.x += side * (.10 + (rail === 'front' ? .025 : 0));
    loose.y = Math.max(floorY + .02, loose.y - .52 + (rail === 'front' ? -.04 : .04));
    loose.z += rail === 'front' ? .052 : .02;
    loose.lerp(end[rail], 1 - release);
  }
}

function overFoot(x, y, z, ankle) {
  const forward = z - ankle.z;
  return y < .065 && forward > -.29 && forward < .90 && Math.abs(x - ankle.x) < .27;
}

// The rise hangs between the inside courses of the two legs. It remains a
// single folded sheet with an elastic edge, even when one side is much higher.
export function createRolledRise(cuffMaterial) {
  const geometry = new BufferGeometry();
  const footGeometry = new BufferGeometry();
  const sizes = { position: 3, normal: 3, uv: 2, layers: 1, restWale: 3, riseWeave: 3, bendMix: 1 };
  for (const [name, size] of Object.entries(sizes)) {
    const attribute = new BufferAttribute(new Float32Array(vertexCount * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    footGeometry.setAttribute(name, attribute);
  }

  const indices = new Uint16Array(courses * wales * 6);
  let count = 0;
  for (let i = 0; i < courses; i++) {
    for (let j = 0; j < wales; j++) {
      const a = i * stride + j;
      indices.set([a, a + 1, a + stride + 1, a, a + stride + 1, a + stride], count);
      count += 6;
    }
  }
  const normalFaces = new BufferAttribute(indices, 1);
  const bodyFaces = new BufferAttribute(new Uint16Array(count), 1).setUsage(DynamicDrawUsage);
  const footFaces = new BufferAttribute(new Uint16Array(count), 1).setUsage(DynamicDrawUsage);
  geometry.setIndex(bodyFaces);
  footGeometry.setIndex(footFaces);

  const material = cuffMaterial.clone();
  material.uniforms = cuffMaterial.uniforms;
  material.vertexShader = 'attribute float bendMix;\n' + material.vertexShader.replace(
    'step(0., poseSide==0. ? position.x : poseSide)',
    'bendMix',
  );
  const mesh = new Mesh(geometry, material);
  const footMesh = new Mesh(footGeometry, material);
  for (const part of [mesh, footMesh]) {
    part.visible = false;
    part.frustumCulled = false;
    part.renderOrder = 3;
  }

  const a = makeEdge(), b = makeEdge();
  const start = new Vector3(), end = new Vector3(), p = new Vector3();
  const footVertices = new Uint8Array(vertexCount);

  function update(left, right) {
    const removed = left.phase === 'remove' && right.phase === 'remove' &&
      left.progress === 0 && right.progress === 0;
    if (removed || (left.progress === 1 && right.progress === 1)) {
      mesh.visible = footMesh.visible = false;
      return;
    }
    releasedEdge(a, left, right, -1);
    releasedEdge(b, right, left, 1);
    const spanX = (b.front.x + b.back.x - a.front.x - a.back.x) * .5;
    const spanY = (b.front.y + b.back.y - a.front.y - a.back.y) * .5;
    const spanZ = (b.front.z + b.back.z - a.front.z - a.back.z) * .5;
    const length = Math.max(.1, Math.hypot(spanX, spanY, spanZ));
    const fall = .14 + .14 / (1 + 2.2 * Math.abs(spanY));
    const breadth = .115 + .06 * Math.abs(spanY) / length;
    const sagDirectionX = spanY / length;
    const sagDirectionY = -Math.abs(spanX) / length;
    const { position, uv, layers, bendMix } = geometry.attributes;
    const looseLeft = left.phase === 'remove' ? 1 - smooth(0, .065, left.progress) : 0;
    const looseRight = right.phase === 'remove' ? 1 - smooth(0, .065, right.progress) : 0;

    for (let i = 0; i <= courses; i++) {
      const t = i / courses;
      const curtain = 4 * t * (1 - t);
      for (let j = 0; j <= wales; j++) {
        const v = j / wales;
        const across = v * 2 - 1;
        start.lerpVectors(a.front, a.back, v);
        end.lerpVectors(b.front, b.back, v);
        p.lerpVectors(start, end, t);
        // Unequal suspension at the two selvages exposes a swath of folded
        // nylon in front view. The small diagonal corrugations die at the seams.
        const depth = fall + .105 * v + .025 * Math.sin(t * 3.2 + v * 1.9);
        const fold = Math.sin(v * 11.4 + t * 4.4 + .62 * Math.sin(t * 5.1)) *
          (.010 + .014 * Math.sin(Math.PI * v));
        const fan = curtain * (breadth * across + fold * .54);
        p.x += fan * sagDirectionX;
        p.y += fan * sagDirectionY - curtain * depth;
        p.z += curtain * (-.075 * across + fold + .026 * Math.sin(5 * t));
        if (p.y < floorY) {
          // Cloth that has reached the floor fans out instead of penetrating it.
          p.z += (floorY - p.y) * (.28 + .43 * v);
          const foldsAtFloor = .024 + .030 * Math.sin(v * 12.4 + 3.6 * t) ** 2;
          p.y = floorY + foldsAtFloor * curtain * smooth(0, .065, floorY - p.y);
        }
        const index = i * stride + j;
        position.setXYZ(index, p.x, p.y, p.z);
        uv.setXY(index, .39 + .37 * v, .74 + .235 * t + .03 * Math.sin(Math.PI * t) * across);
        const edge = Math.exp(-Math.min(v, 1 - v) * 29);
        layers.setX(index, .06 + .22 * edge + .10 * (1 - curtain));
        bendMix.setX(index, lerp(looseLeft, 1 - looseRight, t));
        footVertices[index] = Number(overFoot(p.x, p.y, p.z, leftAnkle) || overFoot(p.x, p.y, p.z, rightAnkle));
      }
    }

    geometry.setIndex(normalFaces);
    geometry.computeVertexNormals();
    geometry.setIndex(bodyFaces);
    let bodyCount = 0, footCount = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (footVertices[a] || footVertices[b] || footVertices[c]) {
        footFaces.array[footCount++] = a;
        footFaces.array[footCount++] = b;
        footFaces.array[footCount++] = c;
      } else {
        bodyFaces.array[bodyCount++] = a;
        bodyFaces.array[bodyCount++] = b;
        bodyFaces.array[bodyCount++] = c;
      }
    }
    for (const attribute of [position, uv, layers, bendMix, bodyFaces, footFaces]) attribute.needsUpdate = true;
    geometry.setDrawRange(0, bodyCount);
    footGeometry.setDrawRange(0, footCount);
    mesh.visible = bodyCount > 0;
    footMesh.visible = footCount > 0;
  }
  return { mesh, footMesh, update };
}
