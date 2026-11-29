import { MathUtils, Vector3 } from 'three';
import { camera, modelBounds, setViewAngle } from './model/mannequin.js';

const elevation = Math.PI / 45;
const cosPitch = Math.cos(elevation);
const sinPitch = Math.sin(elevation);
const turn = Math.PI * 2;

export function createView({ canvas, onResize, onChange }) {
  // Frame above the navel. Allow for the near edge of the waist rim and
  // the forward reach of the toes as they project onto the tilted camera.
  const frameTop = (modelBounds.top - 0.105) * cosPitch;
  const soleLine = modelBounds.bottom * cosPitch - 0.2 * sinPitch;
  const fittedHeight = (frameTop - soleLine) / 0.95;
  const focus = new Vector3();
  const pointers = new Map();
  const listeners = new AbortController();
  let width = 1;
  let height = 1;
  let fullHeight = 1;
  let zoom = 1;
  let angle = 0;
  let panX = 0;
  let panY = 0;
  let dressing = null;
  let clothPointer = null;

  function update() {
    dressing?.clearHover();
    const span = fullHeight / zoom;
    const aspect = width / height;
    const travel = (fullHeight - span) / 2;
    const xLimit = Math.min(travel * aspect, 0.95);
    panX = MathUtils.clamp(panX, -xLimit, xLimit);
    panY = MathUtils.clamp(panY, -travel, travel);
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const focusHeight = (frameTop - fullHeight / 2 + panY) / cosPitch;
    focus.set(cos * panX, focusHeight, -sin * panX);
    camera.position.set(sin * 8 * cosPitch, 8 * sinPitch, cos * 8 * cosPitch).add(focus);
    camera.lookAt(focus);
    camera.left = -span * aspect / 2;
    camera.right = -camera.left;
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    setViewAngle(angle);
    onChange({ zoom, angle });
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    fullHeight = Math.max(fittedHeight, 2.4 * height / width);
    onResize(width, height, Math.min(window.devicePixelRatio || 1, 2));
    update();
  }

  function setZoom(value) {
    zoom = MathUtils.clamp(value, 1, 3);
    update();
  }

  function setAngle(value) {
    angle = MathUtils.euclideanModulo(value, turn);
    update();
  }

  function reset() {
    zoom = 1;
    angle = panX = panY = 0;
    update();
  }

  // Preserve the point beneath the cursor or finger midpoint when the scale changes.
  function zoomAt(factor, previous, current) {
    const rect = canvas.getBoundingClientRect();
    const oldPixel = fullHeight / (zoom * height);
    zoom = MathUtils.clamp(zoom * factor, 1, 3);
    const newPixel = fullHeight / (zoom * height);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    panX += (previous.x - cx) * oldPixel - (current.x - cx) * newPixel;
    panY += (cy - previous.y) * oldPixel - (cy - current.y) * newPixel;
    update();
  }

  function on(type, listener, options = {}) {
    canvas.addEventListener(type, listener, { ...options, signal: listeners.signal });
  }

  on('wheel', (event) => {
    event.preventDefault();
    if (clothPointer !== null) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const point = { x: event.clientX, y: event.clientY };
    zoomAt(Math.exp(-event.deltaY * unit * 0.0018), point, point);
  }, { passive: false });

  on('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    dressing?.clearHover();
    if (pointers.size === 0 && dressing?.begin(event)) {
      clothPointer = event.pointerId;
    } else if (clothPointer !== null) {
      // Keep both contact positions for the pinch. The cuff stays where the
      // first finger left it, even when the browser later cancels a contact.
      dressing.end();
      clothPointer = null;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = clothPointer !== null ? 'none' : 'grabbing';
  });

  on('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      if (!pointers.size && event.pointerType === 'mouse') dressing?.hover(event);
      return;
    }
    const current = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, current);
    if (clothPointer === event.pointerId) {
      dressing.move(event);
      return;
    }
    if (pointers.size === 1) {
      angle = MathUtils.euclideanModulo(angle - (current.x - previous.x) * turn / Math.max(340, width * 0.88), turn);
      panY += (current.y - previous.y) * fullHeight / (zoom * height);
      update();
      return;
    }
    const other = [...pointers.values()].find((point) => point !== current);
    const distance = (point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
    const midpoint = (point) => ({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 });
    zoomAt(distance(current) / distance(previous), midpoint(previous), midpoint(current));
  });

  function endDrag(event) {
    if (clothPointer === event.pointerId) {
      dressing.end();
      clothPointer = null;
    }
    pointers.delete(event.pointerId);
    if (!pointers.size) canvas.style.cursor = '';
  }
  on('pointerleave', () => dressing?.clearHover());
  on('pointerup', endDrag);
  on('pointercancel', endDrag);
  on('lostpointercapture', endDrag);
  on('keydown', (event) => {
    if (dressing?.key(event)) {
      event.preventDefault();
      return;
    }
    switch (event.key) {
      case 'ArrowLeft': setAngle(angle - Math.PI / 12); break;
      case 'ArrowRight': setAngle(angle + Math.PI / 12); break;
      case '+': case '=': case 'ArrowUp': setZoom(zoom * 1.2); break;
      case '-': case 'ArrowDown': setZoom(zoom / 1.2); break;
      case 'Home': reset(); break;
      default: return;
    }
    event.preventDefault();
  });

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    camera, setAngle, setZoom, reset,
    setDressingControl(control) { dressing = control; },
    dispose() {
      dressing?.end();
      observer.disconnect();
      listeners.abort();
      for (const id of pointers.keys()) {
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      }
      pointers.clear();
      canvas.style.cursor = '';
    },
  };
}
