import { wardrobe, renderer, scene, camera, skirtMeshes, footMeshes, setOutfit, texturesReady } from './model/mannequin.js';
import { createMosaicRenderer } from './mosaic.js';
import { paintSwatch } from './swatch.js';
import { createView } from './view.js';
import { createDressingControl } from './dressing-control.js';
import { advancePose } from './model/pose.js';
import { flushDressingShadows } from './scene/yarn-shadows.js';

const byId = (name) => document.getElementById(name);
const collections = { stocking: wardrobe.stockings, skirt: wardrobe.skirts };

export function startStudio() {
  const canvas = byId('scene');
  const skirtMask = byId('mask-skirt');
  const feetMask = byId('mask-feet');
  const weight = byId('denier');
  const outfit = { stocking: 0, skirt: 0, denier: Number(weight.value) };
  const mosaic = createMosaicRenderer({ renderer, scene, camera, skirtMeshes, footMeshes });
  const stage = canvas.parentElement;
  const studio = document.querySelector('.studio');
  const library = byId('library');
  const openLibrary = byId('open-library');
  const gripHint = byId('grip-hint');
  const cancelDressing = byId('cancel-dressing');
  const findCuff = byId('find-cuff');
  let frame = 0;
  let lastDraw = 0;
  let zoom = 1;
  let dressing;
  let session;

  function updateGripHint() {
    const active = session && !session.dragging && library.hidden;
    const point = active && dressing.getHint();
    gripHint.hidden = !point || point.x < 0 || point.x > canvas.clientWidth || point.y < 0 || point.y > canvas.clientHeight;
    findCuff.hidden = !active || !gripHint.hidden;
    if (gripHint.hidden) return;
    gripHint.style.left = point.x + 'px';
    gripHint.style.top = point.y + 'px';
    const roomOnLeft = point.x > 130;
    const favorLeft = point.x < canvas.clientWidth / 2 || point.x > canvas.clientWidth - 130;
    gripHint.dataset.align = roomOnLeft && favorLeft ? 'left' : 'right';
    const progress = session.progress[point.side === -1 ? 0 : 1];
    const text = session.phase === 'idle'
      ? (progress === 1 ? '捏住袜口向下褪' : progress === 0 ? '从脚尖向上穿' : '上提穿上 · 下拉褪下')
      : session.phase === 'remove'
      ? (progress < 0.18 ? '往脚尖方向褪下' : '捏住这里向下褪')
      : (progress < 0.18 ? '从袜尖向上提' : '捏住卷边向上提');
    const label = byId('grip-direction');
    if (label.textContent !== text) label.textContent = text;
  }

  function draw(now = performance.now()) {
    frame = 0;
    const dt = Math.min((now - lastDraw) / 1000, 1 / 30);
    const moving = advancePose(dt);
    const handMoving = dressing.updateGlove(dt);
    lastDraw = now;
    flushDressingShadows();
    mosaic.render({ skirt: skirtMask.checked, feet: feetMask.checked });
    updateGripHint();
    if (moving || handMoving) invalidate();
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  const view = createView({
    canvas,
    onResize(width, height, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    },
    onChange(state) {
      zoom = state.zoom;
      byId('zoom-value').textContent = Math.round(zoom * 100) + '%';
      byId('zoom-in').disabled = zoom >= 3;
      byId('zoom-out').disabled = zoom <= 1;
      invalidate();
    },
  });
  byId('reset').disabled = false;
  byId('reset').addEventListener('click', view.reset);
  findCuff.addEventListener('click', () => {
    view.reset();
    canvas.focus({ preventScroll: true });
  });
  byId('zoom-in').addEventListener('click', () => view.setZoom(zoom * 1.25));
  byId('zoom-out').addEventListener('click', () => view.setZoom(zoom / 1.25));
  [skirtMask, feetMask].forEach((input) => input.addEventListener('change', invalidate));

  function toggleLibrary(open) {
    library.hidden = !open;
    studio.classList.toggle('panel-open', open);
    openLibrary.setAttribute('aria-expanded', String(open));
    if (open) {
      library.querySelector('[aria-selected=true]').focus({ preventScroll: true });
    } else {
      openLibrary.focus({ preventScroll: true });
    }
    invalidate();
  }
  openLibrary.addEventListener('click', () => toggleLibrary(library.hidden));
  byId('close-library').addEventListener('click', () => toggleLibrary(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !library.hidden) toggleLibrary(false);
  });
  for (const type of ['pointerdown', 'wheel', 'keydown']) {
    canvas.addEventListener(type, () => studio.classList.add('interacted'), { once: true, passive: true });
  }

  const expand = byId('expand');
  if (document.fullscreenEnabled) {
    expand.hidden = false;
    expand.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await studio.requestFullscreen();
      } catch {
        // Embedded previews can decline native fullscreen even with API support.
        expand.hidden = true;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      const label = document.fullscreenElement ? '退出全屏' : '全屏查看';
      expand.setAttribute('aria-label', label);
      expand.title = label;
    });
  }

  function syncSelection() {
    const switching = session && session.phase !== 'idle';
    const selected = switching ? session.target : outfit.stocking;
    byId('active-stocking').textContent = wardrobe.stockings[selected].name;
    byId('active-skirt').textContent = wardrobe.skirts[outfit.skirt].short ?? wardrobe.skirts[outfit.skirt].name;
    const chip = byId('fabric-chip');
    const swatch = byId('stocking-list').children[selected].querySelector('canvas');
    chip.getContext('2d').drawImage(swatch, (swatch.width - swatch.height) / 2, 0, swatch.height, swatch.height, 0, 0, chip.width, chip.height);
    byId('active-denier').textContent = outfit.denier + ' D';
    for (const kind of Object.keys(collections)) {
      Array.from(byId(kind + '-list').children).forEach((button, index) => {
        button.setAttribute('aria-pressed', String(index === (kind === 'stocking' ? selected : outfit.skirt)));
      });
    }
    invalidate();
  }

  function applyOutfit() {
    setOutfit(outfit);
    syncSelection();
  }

  function updateDressing(state) {
    const changed = !session || session.phase !== state.phase || session.target !== state.target;
    session = state;
    if (changed) {
      const active = state.phase !== 'idle';
      studio.dataset.dressingPhase = state.phase;
      cancelDressing.hidden = !active;
      byId('fabric-action').textContent = { idle: '选款换穿', remove: '先逐腿褪下旧袜', putOn: '逐腿提起新袜' }[state.phase];
      canvas.setAttribute('aria-describedby', active ? 'dressing-keys' : 'view-help');
      byId('dressing-keys').textContent = active ? '换穿中。左右方向键选择一条腿，上下方向键提起或褪下丝袜，Escape 取消。' : '';
      byId('dressing-announcement').textContent = active
        ? byId('fabric-action').textContent + '，目标款式为' + wardrobe.stockings[state.target].name
        : '当前穿着' + wardrobe.stockings[outfit.stocking].name;
      syncSelection();
    }
    invalidate();
  }

  function selectTab(selected) {
    for (const kind of Object.keys(collections)) {
      const active = kind === selected;
      const tab = byId(kind + '-tab');
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute('aria-selected', String(active));
      byId(kind + '-panel').hidden = !active;
    }
    byId('sample-count').textContent = collections[selected].length + ' 款可选';
  }

  for (const [kind, styles] of Object.entries(collections)) {
    const tab = byId(kind + '-tab');
    tab.addEventListener('click', () => selectTab(kind));
    tab.addEventListener('keydown', (event) => {
      const other = kind === 'stocking' ? 'skirt' : 'stocking';
      const next = { ArrowLeft: other, ArrowRight: other, Home: 'stocking', End: 'skirt' }[event.key];
      if (!next) return;
      event.preventDefault();
      selectTab(next);
      byId(next + '-tab').focus();
    });
    styles.forEach((style, index) => {
      const sample = document.createElement('button');
      sample.className = 'sample';
      sample.type = 'button';
      sample.innerHTML = '<span class="clipping"><canvas aria-hidden="true"></canvas><span class="checkmark" aria-hidden="true"><svg><use href="#i-check"/></svg></span></span><span class="sample-name"></span>';
      sample.querySelector('.sample-name').textContent = style.short ?? style.name;
      sample.setAttribute('aria-label', style.name);
      paintSwatch(sample.querySelector('canvas'), style, kind, index);
      sample.addEventListener('click', () => {
        if (kind === 'skirt') {
          outfit.skirt = index;
          applyOutfit();
          return;
        }
        const wasIdle = session.phase === 'idle';
        dressing.select(index);
        toggleLibrary(false);
        if (session.phase !== 'idle') {
          if (wasIdle) view.setZoom(1);
          canvas.focus({ preventScroll: true });
          studio.classList.add('interacted');
        }
      });
      byId(kind + '-list').append(sample);
    });
  }
  weight.disabled = false;
  weight.addEventListener('input', () => {
    outfit.denier = Number(weight.value);
    byId('denier-value').innerHTML = outfit.denier + ' <small>D</small>';
    weight.style.setProperty('--fill', (outfit.denier - Number(weight.min)) / (Number(weight.max) - Number(weight.min)) * 100 + '%');
    applyOutfit();
  });
  dressing = createDressingControl({
    canvas, camera, invalidate, initialStocking: outfit.stocking,
    onChange: updateDressing,
    onWear(index) {
      outfit.stocking = index;
      applyOutfit();
    },
  });
  view.setDressingControl(dressing);
  cancelDressing.addEventListener('click', () => {
    dressing.cancel();
    canvas.focus({ preventScroll: true });
  });
  updateDressing(dressing.getState());
  selectTab('stocking');
  applyOutfit();
  // Both region switches take effect in the very first displayed model frame.
  cancelAnimationFrame(frame);
  draw();
  openLibrary.disabled = false;
  document.querySelector('.privacy').disabled = false;
  stage.setAttribute('aria-busy', 'false');
  byId('loading').hidden = true;
  texturesReady.then(invalidate);
  canvas.addEventListener('webglcontextrestored', invalidate);
}
