// Un toque puede seleccionar solo si nunca superó el umbral ni hubo un segundo dedo.
const pointers = new Map();
let gesture = null,
  frame = 0,
  searchTimer;
const stage = $('stage'),
  main = document.querySelector('main');
function setPanel(open) {
  main.classList.toggle('folded', !open);
  $('panelToggle').setAttribute('aria-expanded', String(open));
  $('panelToggle').textContent = open ? 'Ocultar panel' : 'Ver panel';
}
$('panelToggle').onclick = () => setPanel(main.classList.contains('folded'));
function queueSearch(input) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (input.isConnected) search(input.value);
  }, 180);
}
function requestDraw() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
}
function fingerDistance() {
  const [a, b] = pointers.values();
  return Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
}
function point(e) {
  return { x: e.clientX, y: e.clientY };
}
function onSurface(e) {
  return e.target === C || e.target.closest('.pin');
}
stage.addEventListener('contextmenu', (e) => {
  if (onSurface(e)) e.preventDefault();
});
stage.addEventListener('pointerdown', (e) => {
  if (!ready || !onSurface(e) || e.button === 1) return;
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, point(e));
  if (pointers.size === 1) {
    gesture = {
      start: point(e),
      last: point(e),
      pin: e.target.closest('.pin'),
      threshold: e.pointerType === 'mouse' ? 4 : 9,
      drag: false,
      multi: false,
      alternate: e.button === 2 || e.shiftKey,
    };
  } else {
    gesture.multi = true;
    gesture.distance = fingerDistance();
    gesture.scale = mode === 'tour' ? fov : span;
  }
});
stage.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const current = point(e);
  pointers.set(e.pointerId, current);
  if (gesture.multi) {
    if (pointers.size !== 2) return;
    const value = (gesture.scale * gesture.distance) / fingerDistance();
    if (mode === 'tour') fov = clamp(value, 0.46, 1.85);
    else span = clamp(value, 0.16, 3);
    requestDraw();
    return;
  }
  const dx = current.x - gesture.last.x,
    dy = current.y - gesture.last.y;
  if (!gesture.drag && Math.hypot(dx, dy) < gesture.threshold) return;
  gesture.drag = true;
  gesture.last = current;
  if (mode === 'tour') {
    yaw -= dx * 0.005;
    pitch = clamp(pitch + dy * 0.005, -1.4, 1.4);
  } else if (['locate', 'plan', 'findPlan'].includes(mode) || gesture.alternate) {
    shift[0] -= (dx / W) * worldWidth;
    shift[1] += (dy / H) * worldHeight;
  } else {
    yaw -= dx * 0.008;
    pitch = clamp(pitch + dy * 0.008, -0.08, 1.57);
  }
  requestDraw();
});
function finishGesture(e) {
  if (!pointers.delete(e.pointerId)) return;
  const g = gesture;
  if (pointers.size) {
    if (pointers.size === 2) {
      g.distance = fingerDistance();
      g.scale = mode === 'tour' ? fov : span;
    }
    return;
  }
  gesture = null;
  if (e.type !== 'pointerup' || g.multi || g.drag || g.alternate || !ready) return;
  if (Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) >= g.threshold) return;
  const rect = C.getBoundingClientRect();
  if (g.pin) g.pin.click();
  else hit(g.start.x - rect.left, g.start.y - rect.top);
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  stage.addEventListener(type, finishGesture);
window.addEventListener('blur', () => {
  pointers.clear();
  gesture = null;
});
stage.addEventListener(
  'wheel',
  (e) => {
    if (!ready || !onSurface(e)) return;
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY, -170, 170) * 0.0014));
  },
  { passive: false },
);
document.onkeydown = (e) => {
  if ($('light').open || e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') home();
  if (isFinding() && hits.length > 1 && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault();
    showMatch(current + (e.key === 'ArrowDown' ? 1 : -1));
  }
  if (mode === 'tour') {
    let s = $('travel');
    if (e.key === 'ArrowUp') s.value = +s.value + 3;
    if (e.key === 'ArrowDown') s.value = +s.value - 3;
    if (e.key === 'ArrowLeft') yaw += 0.09;
    if (e.key === 'ArrowRight') yaw -= 0.09;
    draw();
  }
};
for (let id of ['cargo', 'loose', 'roof', 'tags']) $(id).onchange = draw;
// El catálogo queda operativo mientras se descarga y prepara el modelo.
async function start() {
  try {
    const response = await fetch('./data.json');
    if (!response.ok) throw Error('Catálogo HTTP ' + response.status);
    const data = await response.json();
    racks = data.racks;
    products = data.products;
    photos = data.photos ?? {};
    if (!Array.isArray(racks) || !racks.length || !Array.isArray(products))
      throw Error('Catálogo incompleto');
    for (const product of products) {
      const r = byID(product.id);
      if (!r || !Array.isArray(product.ls) || product.ls.some((n) => !r.levels.includes(n)))
        throw Error('Ubicación incorrecta en ' + product.title);
    }
    home();
    document.querySelector('.bar').hidden = false;
    document.querySelector('.bottom').hidden = false;
  } catch (err) {
    console.error(err);
    $('status').textContent =
      location.protocol === 'file:'
        ? 'Abre el visor en GitHub Pages o con un servidor local.'
        : 'No se pudo leer data.json. Revisa el archivo y vuelve a intentar.';
    I.innerHTML =
      '<h2>Catálogo no disponible</h2><button onclick="location.reload()">Reintentar</button>';
    return;
  }
  try {
    await init();
  } catch (err) {
    console.error(err);
    failed = true;
    ready = false;
    C.hidden = true;
    $('status').textContent =
      'Vista de respaldo · El 3D no está disponible. Puedes buscar ubicaciones.';
    $('status').classList.add('error');
    $('still').onerror = () => {
      $('still').hidden = true;
    };
    if (photoPath('still')) $('still').src = photoPath('still');
    document.querySelector('.bottom').hidden = true;
    document.querySelector('.actions').hidden = true;
    flatLocator();
  }
}
new ResizeObserver(requestDraw).observe(C);
start();
