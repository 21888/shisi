import { MathUtils, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { getCuffContact, getDressingAnchor, setDressingLeg } from './model/dressing.js';
import { poseGlove } from './scene/glove.js';
import { legs } from './model/stockings.js';
import { skirt } from './model/skirt.js';
import { reactToPull, setPoseLoad } from './model/pose.js';

const sides = [-1, 1];
const indexOf = (side) => side === -1 ? 0 : 1;
const steps = 48;

export function createDressingControl({ canvas, camera, initialStocking, invalidate, onChange, onWear }) {
  let committed = initialStocking;
  let committedCoverage = [1, 1];
  let current = initialStocking;
  let target = initialStocking;
  let phase = 'idle';
  let side = -1;
  let drag = null;
  let hoverSide = null;
  function clearHover() {
    if (hoverSide === null) return;
    hoverSide = null;
    canvas.style.cursor = '';
    invalidate();
  }
  const coverage = [1, 1];
  const ray = new Raycaster();
  const mouse = new Vector2();
  const anchor = new Vector3();
  const screen = new Vector3();
  const plane = new Plane();
  const gripPoint = new Vector3();
  const contact = new Vector3();
  const viewAxis = new Vector3();
  const skinSide = new Map();
  for (const leg of legs) {
    skinSide.set(leg.skin, leg.side);
    skinSide.set(leg.footSkin, leg.side);
  }
  const surfaces = [...skinSide.keys(), skirt];
  let hintKey = '';
  let lastHint = null;

  function getState() {
    return { phase, current, target, progress: [...coverage], side, dragging: drag !== null };
  }
  const notify = () => onChange(getState());
  const progressOf = (which) => coverage[indexOf(which)];
  const pending = (which) => phase === 'idle' || progressOf(which) !== (phase === 'remove' ? 0 : 1);

  function settleGrip() {
    clearHover();
    if (!drag) return;
    canvas.style.cursor = '';
    const which = drag.side;
    drag = null;
    setPoseLoad(which, 0);
    setDressingLeg(which, progressOf(which), null, phase);
  }

  function showBoth() {
    for (const which of sides) setDressingLeg(which, progressOf(which), null, phase);
  }
  function wear(index) {
    if (current === index) return;
    current = index;
    onWear(index);
  }
  function advance() {
    if (phase === 'idle' || pending(side)) return;
    settleGrip();
    if (pending(-side)) {
      side = -side;
      return;
    }
    if (phase === 'remove') {
      phase = 'putOn';
      side = -1;
      wear(target);
    } else {
      phase = 'idle';
      committed = current;
    }
    showBoth();
  }

  function select(index) {
    if (index === target) return;
    settleGrip();
    if (phase === 'idle') committedCoverage = [...coverage];
    target = index;
    // Retarget the pair still in hand. If it is partly on, it must first come
    // off again. A pair still gathered at both toes can be exchanged there.
    if (index === current) {
      phase = 'putOn';
    } else if (coverage.every(p => p === 0)) {
      phase = 'putOn';
      wear(index);
    } else {
      phase = 'remove';
    }
    advance();
    showBoth();
    notify();
  }

  function cancel() {
    if (phase === 'idle') return;
    settleGrip();
    phase = 'idle';
    target = committed;
    coverage.splice(0, 2, ...committedCoverage);
    wear(committed);
    showBoth();
    notify();
  }

  function project(which, progress, bounds) {
    getDressingAnchor(which, progress, anchor);
    screen.copy(anchor).project(camera);
    return { x: (screen.x + 1) * bounds.width / 2, y: (1 - screen.y) * bounds.height / 2 };
  }
  function cast(x, y, bounds) {
    mouse.set(2 * x / bounds.width - 1, 1 - 2 * y / bounds.height);
    ray.setFromCamera(mouse, camera);
  }

  function getHint() {
    if (drag) return null;
    const bounds = canvas.getBoundingClientRect();
    const candidates = [side, -side].filter(pending).map(which => ({
      ...project(which, progressOf(which), bounds), side: which,
    }));
    const pixels = bounds.height * camera.zoom / (camera.top - camera.bottom);
    const key = [phase, side, bounds.width, bounds.height, pixels, camera.position.x, camera.position.z,
      ...candidates.flatMap(p => [p.side, Math.round(p.x * 2), Math.round(p.y * 2)])].join(',');
    if (key === hintKey) return lastHint;
    hintKey = key;
    lastHint = null;
    // A frontal marker can land on the *other* leg after an orbit. Sample
    // the visible width of each cuff, then choose a point the same hit test
    // used by pointerdown will actually accept.
    for (const candidate of candidates) {
      for (const [offsetX, offsetY] of [[0,0],[-.14,0],[.14,0],[0,.09],[-.20,.04],[.20,.04],[0,-.07]]) {
        const x = candidate.x + offsetX * pixels;
        const y = candidate.y + offsetY * pixels;
        if (x < 0 || x > bounds.width || y < 0 || y > bounds.height) continue;
        const hit = pick({ clientX: x + bounds.left, clientY: y + bounds.top, pointerType: 'mouse' }, true);
        if (hit?.side === candidate.side) {
          lastHint = {x, y, side: candidate.side};
          return lastHint;
        }
      }
    }
    return null;
  }

  function pick(event, precise) {
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const pixels = bounds.height * camera.zoom / (camera.top - camera.bottom);
    const slop = event.pointerType === 'touch' ? 13 : 7;
    const hits = [];
    for (const which of sides.filter(pending)) {
      const progress = progressOf(which);
      const p = project(which, progress, bounds);
      const dx = Math.abs(p.x - x);
      const dy = Math.abs(p.y - y);
      // The projected centre is inside the limb. Include the radius of the
      // cuff, and a small allowance for a fingertip or the raised cloth lip.
      const radius = .22 + .19 * progress;
      if (dx > pixels * radius + slop || dy > pixels * .15 + slop) continue;
      hits.push({ side: which, dx, dy, distance: Math.hypot(dx, dy * 1.5) });
    }
    if (!hits.length) return null;
    hits.sort((a,b) => a.distance - b.distance);
    if (!precise) return hits[0];
    cast(x, y, bounds);
    const nearest = ray.intersectObjects(surfaces, false)[0];
    if (nearest) {
      const hit = hits.find(entry => entry.side === skinSide.get(nearest.object));
      return hit ? { ...hit, point: nearest.point } : null;
    }
    // A projecting cuff can lie just outside the skin mesh.
    return hits.find(hit => hit.distance <= pixels * .15 + slop) ?? null;
  }

  function begin(event) {
    const hit = pick(event, true);
    if (!hit) return false;
    side = hit.side;
    const bounds = canvas.getBoundingClientRect();
    const path = [];
    for (let step = 0; step <= steps; step++) path.push(project(side, step / steps, bounds));
    // With the toes pointing into the camera, several foot courses project
    // almost onto one line. Give each course a small, monotone drag interval.
    for (let i = 1; i < path.length; i++) path[i].y = Math.min(path[i].y, path[i - 1].y - .6);
    const step = progressOf(side) * steps;
    const lo = Math.floor(step);
    const base = path[lo];
    const next = path[Math.min(lo + 1, steps)];
    drag = {
      direction: progressOf(side) === 1 || phase === 'remove' ? -1 : 1,
      side, bounds, path, downX: event.clientX, downY: event.clientY,
      x: MathUtils.lerp(base.x, next.x, step - lo),
      y: MathUtils.lerp(base.y, next.y, step - lo),
    };
    getDressingAnchor(side, progressOf(side), anchor);
    camera.getWorldDirection(viewAxis);
    plane.setFromNormalAndCoplanarPoint(viewAxis, hit.point ?? anchor);
    if (hit.point) gripPoint.copy(hit.point);
    else ray.ray.intersectPlane(plane, gripPoint);
    setPoseLoad(side, .30, progressOf(side));
    setDressingLeg(side, progressOf(side), { point: gripPoint, strength: .32, direction: drag.direction }, phase);
    notify();
    return true;
  }

  function progressAt(dx, dy) {
    const { path, x, y } = drag;
    const wantedY = y + dy;
    // Near the toe the material travels horizontally in a side view. Follow
    // that rail for a horizontal pull; an up/down pull works from every view.
    if (progressOf(side) < .35 && Math.abs(dx) > 1.4 * Math.abs(dy)) {
      let best = Infinity;
      let progress = progressOf(side);
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const tx = b.x - a.x, ty = b.y - a.y;
        const t = MathUtils.clamp(((x + dx - a.x) * tx + (wantedY - a.y) * ty) / (tx * tx + ty * ty), 0, 1);
        const d = Math.hypot(a.x + tx * t - x - dx, a.y + ty * t - wantedY);
        if (d < best) {
          best = d;
          progress = (i - 1 + t) / steps;
        }
      }
      return progress;
    }
    for (let i = 1; i < path.length; i++) {
      if (wantedY >= path[i].y) {
        const t = MathUtils.clamp((path[i - 1].y - wantedY) / (path[i - 1].y - path[i].y), 0, 1);
        return (i - 1 + t) / steps;
      }
    }
    return 1;
  }

  function move(event) {
    if (!drag) return;
    const prev = progressOf(side);
    const next = progressAt(event.clientX - drag.downX, event.clientY - drag.downY);

    const { bounds } = drag;
    cast(event.clientX - bounds.left, event.clientY - bounds.top, bounds);
    ray.ray.intersectPlane(plane, gripPoint);
    invalidate();
    if (next === prev) return;
    drag.direction = Math.sign(next - prev);
    coverage[indexOf(side)] = next;
    reactToPull(side);
    setPoseLoad(side, .38 + .5 * (1 - next), next);
    setDressingLeg(side, next, { point: gripPoint, strength: .85, direction: Math.sign(next - prev) }, phase);
    advance();
    notify();
  }

  function end() {
    if (!drag) return;
    settleGrip();
    notify();
  }
  function key(event) {
    if (phase === 'idle' || drag || event.altKey || event.ctrlKey || event.metaKey) return false;
    if (event.key === 'Escape') {
      cancel();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const chosen = event.key === 'ArrowLeft' ? -1 : 1;
      if (pending(chosen)) side = chosen;
      notify();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const delta = event.key === 'ArrowUp' ? .10 : -.10;
      const i = indexOf(side);
      const previous = coverage[i];
      coverage[i] = MathUtils.clamp(Math.round((coverage[i] + delta) * 1000) / 1000, 0, 1);
      if (coverage[i] !== previous) reactToPull(side);
      setDressingLeg(side, coverage[i], null, phase);
      advance();
      notify();
    } else return false;
    return true;
  }

  return {
    select, cancel, getState, getHint, begin, move, end, key,
    clearHover,
    updateGlove(dt) {
      const which = drag?.side ?? hoverSide;
      return poseGlove(dt, which === null ? null : getCuffContact(which, gripPoint, contact), which,
        !!drag, drag?.direction ?? (phase === 'remove' || progressOf(which) === 1 ? -1 : 1));
    },
    hover(event) {
      const hit = pick(event, true);
      if (!hit) return clearHover();
      hoverSide = hit.side;
      if (hit.point) gripPoint.copy(hit.point);
      else {
        getDressingAnchor(hit.side, progressOf(hit.side), anchor);
        plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(viewAxis), anchor);
        ray.ray.intersectPlane(plane, gripPoint);
      }
      canvas.style.cursor = 'none';
      invalidate();
    },
    dispose() { settleGrip(); },
  };
}
