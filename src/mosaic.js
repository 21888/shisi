import {
  BufferGeometry, Camera, Float32BufferAttribute, Mesh, NearestFilter, NoBlending,
  Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';

// The mask renders the same geometry with the same camera. Other visible meshes
// write zero and participate in depth testing, so an occluded foot stays hidden.
function makeMaskScene(scene, skirtMeshes, footMeshes) {
  const maskScene = new Scene();
  const proxies = [];
  const skirt = new Set(skirtMeshes);
  const feet = new Set(footMeshes);
  scene.traverse((source) => {
    if (!source.isMesh) return;
    const material = new ShaderMaterial({
      defines: { ...source.material.defines },
      vertexShader: source.material.vertexShader ?? 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      uniforms: {
        ...source.material.uniforms,
        region: { value: new Vector2(Number(skirt.has(source)), Number(feet.has(source))) },
      },
      fragmentShader: 'uniform vec2 region; void main(){ gl_FragColor = vec4(region, 0., 1.); }',
      side: source.material.side,
      blending: NoBlending,
    });
    const proxy = new Mesh(source.geometry, material);
    proxy.frustumCulled = source.frustumCulled;
    proxy.matrixAutoUpdate = false;
    proxy.matrixWorldAutoUpdate = false;
    proxy.matrixWorld = source.matrixWorld;
    maskScene.add(proxy);
    proxies.push({ source, proxy });
  });
  return { maskScene, proxies };
}

const pixelate = `
  uniform sampler2D picture, mask;
  uniform vec2 size, enabled;
  uniform float cell;
  void main() {
    vec2 uv = gl_FragCoord.xy / size;
    vec4 original = texture2D(picture, uv);
    vec2 region = texture2D(mask, uv).rg * enabled;
    if (max(region.x, region.y) < .5) {
      gl_FragColor = original;
      return;
    }
    // Average samples from the same garment. Transparent background and adjacent
    // skin must not create black blocks at the hem or around a narrow heel.
    vec2 tile = floor(gl_FragCoord.xy / cell);
    vec4 total = vec4(0.);
    for (int j = 0; j < 3; ++j) {
      for (int i = 0; i < 3; ++i) {
        vec2 sampleUv = (tile + (vec2(float(i), float(j)) + .5) / 3.) * cell / size;
        vec2 id = texture2D(mask, sampleUv).rg;
        total += texture2D(picture, sampleUv) * step(.5, dot(region, id));
      }
    }
    // A tiny sliver at a cell boundary may fall between all nine samples.
    vec3 dye = total.a > .001 ? total.rgb / total.a : vec3(.35, .32, .32);
    gl_FragColor = vec4(dye * original.a, original.a);
  }
`;

export function createMosaicRenderer({ renderer, scene, camera, skirtMeshes, footMeshes }) {
  const { maskScene, proxies } = makeMaskScene(scene, skirtMeshes, footMeshes);
  const picture = new WebGLRenderTarget(1, 1, {
    samples: Math.min(4, renderer.capabilities.maxSamples),
  });
  const mask = new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter });
  const uniforms = {
    picture: { value: picture.texture }, mask: { value: mask.texture },
    size: { value: new Vector2() }, enabled: { value: new Vector2() }, cell: { value: 1 },
  };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const composite = new Scene();
  const screenCamera = new Camera();
  const material = new ShaderMaterial({
    uniforms, fragmentShader: pixelate,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    blending: NoBlending, depthTest: false, depthWrite: false,
  });
  const triangle = new Mesh(geometry, material);
  triangle.frustumCulled = false;
  composite.add(triangle);

  function render({ skirt = true, feet = true } = {}) {
    if (!skirt && !feet) {
      renderer.render(scene, camera);
      return;
    }
    const size = renderer.getDrawingBufferSize(uniforms.size.value);
    picture.setSize(size.x, size.y);
    mask.setSize(size.x, size.y);
    uniforms.enabled.value.set(Number(skirt), Number(feet));
    const pixelsPerUnit = size.y * camera.zoom / (camera.top - camera.bottom);
    uniforms.cell.value = Math.round(Math.max(8 * renderer.getPixelRatio(), .115 * pixelsPerUnit));
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    for (const { source, proxy } of proxies) {
      proxy.visible = source.visible;
      for (let parent = source.parent; proxy.visible && parent; parent = parent.parent) {
        proxy.visible = parent.visible;
      }
      proxy.renderOrder = source.renderOrder;
    }
    renderer.setRenderTarget(mask);
    renderer.render(maskScene, camera);
    renderer.setRenderTarget(null);
    renderer.render(composite, screenCamera);
  }

  return { render };
}
