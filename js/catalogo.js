// Estado compartido por los tres scripts diferidos, en orden de carga.
// P = pasillo, R = estante, N = nivel. Un nivel nulo indica el estante completo.
const $ = (id) => document.getElementById(id),
  C = $('cv'),
  I = $('info');
let racks = [],
  products = [],
  photos = {};
const colors = ['#D9DFE3', '#A9C8CB', '#B6C6DA', '#D7C3AB', '#C9BED6'],
  names = ['Control logístico', 'Pasillo 1', 'Pasillo 2', 'Pasillo 3', 'Transversal'],
  ref = ['79b', '75b', '76b', '76c', '77b'],
  sides = { I: 'Izquierda', D: 'Derecha', T: 'Fondo' },
  byID = (id) => racks.find((r) => r.id === id),
  fmt = (r) => (r.s === 'T' ? 'Frente transversal' : 'Estante ' + r.e);
const pi = Math.PI,
  { cos, sin, min, max, abs } = Math,
  clamp = (x, a, b) => max(a, min(b, x)),
  sum = (a, b, t = 1) => a.map((v, i) => v + t * b[i]),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  sub = (a, b) => sum(a, b, -1);
let mode = 'iso',
  P = 0,
  R = null,
  N = null,
  yaw,
  pitch,
  target,
  shift,
  span,
  fov,
  eye,
  right,
  up,
  dir,
  W,
  H,
  ratio,
  worldWidth,
  worldHeight,
  ready = false,
  gl,
  items = [],
  program,
  uni = {},
  refIndex = 0,
  failed = false;
// Las fotos de estantes usan rutas directas. Las vistas generales usan claves de photos.
const escapeHTML = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
function photoPath(key) {
  const path = photos[key] ?? key;
  return typeof path === 'string' && /^img\/(?!.*\.\.)[\w ./()-]+\.(jpe?g|webp|png)$/i.test(path)
    ? path
    : '';
}
function source(key) {
  const path = photoPath(key);
  const match = path.match(/^img\/(\d+)[a-z]\.jpg$/);
  return match ? 'PDF · pág. ' + Number(match[1]) : path ? 'Referencia fotográfica' : '';
}
function missingPhoto() {
  const placeholder = document.createElement('div');
  placeholder.className = 'missing';
  placeholder.textContent = 'Foto no disponible';
  placeholder.setAttribute('role', 'status');
  return placeholder;
}
function preview(key, title) {
  const path = photoPath(key);
  const body = $('photoBody');
  $('caption').textContent = title + (source(key).startsWith('PDF') ? ' · ' + source(key) : '');
  body.replaceChildren();
  if (path) {
    const img = new Image();
    img.alt = title;
    img.onerror = () => img.replaceWith(missingPhoto());
    body.append(img);
    img.src = path;
  } else body.append(missingPhoto());
  $('light').showModal();
}
function picture(key, title) {
  const path = photoPath(key);
  if (!path) return missingPhoto().outerHTML;
  return `<button class="ref" data-src="${escapeHTML(path)}" aria-label="Ampliar foto de ${escapeHTML(title)}">
    <img loading="lazy" decoding="async" alt="${escapeHTML(title)}">
  </button>`;
}
// Al desplazarse por el panel o escribir se descartan miniaturas ya sustituidas.
const photoObserver = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && target.isConnected) {
        const img = target.querySelector('img');
        if (img && !img.hasAttribute('src')) img.src = target.dataset.src;
        photoObserver.unobserve(target);
      }
    }
  },
  { root: I },
);
new MutationObserver(() => {
  photoObserver.disconnect();
  for (const el of I.querySelectorAll('.ref[data-src]')) photoObserver.observe(el);
}).observe(I, { childList: true, subtree: true });
I.addEventListener(
  'error',
  (event) => {
    const btn = event.target.closest('.ref');
    if (btn) btn.replaceWith(missingPhoto());
  },
  true,
);
I.addEventListener('click', (event) => {
  const btn = event.target.closest('.ref');
  if (btn) preview(btn.dataset.src, btn.querySelector('img').alt);
});
function tiles(p) {
  return ['I', 'D', 'T']
    .map((s) => {
      let a = racks.filter((r) => r.s === s && r.p === p);
      return !a.length
        ? ''
        : '<div class="tiles" style="--c:' +
            colors[p] +
            '"><span>' +
            { I: 'Izq.', D: 'Der.', T: '' }[s] +
            '</span>' +
            a
              .map(
                (r) =>
                  `<button class="${s === 'T' ? 'wide' : ''}" title="${r.id} · ${escapeHTML(r.title)}" onclick="focusRack('${r.id}')">${s === 'T' ? 'Frente del fondo · N1–N5' : r.e}</button>`,
              )
              .join('') +
            '</div>';
    })
    .join('');
}
const help = `<details class="help">
    <summary>Medidas y criterios del modelo</summary>
    <p>Interior completo de 4,55 × 9,00 m y 2,35 m de alto, incluidos los cuatro escritorios. Prevalecen las medidas confirmadas sobre la anotación aproximada del croquis.</p>
    <p>Se estimaron los anchos, las alturas internas, la posición de muebles y las divisiones. Los productos y bultos ilustran la distribución observada. Las cantidades no representan inventario. La búsqueda utiliza las referencias visibles en las fotos y los rótulos del PDF. Prueba con un producto o un código como P3-D3-N2. El color verde identifica el pasillo, el azul indica el estante y el naranja marca el nivel. Las fotos compartidas pueden corresponder a varios niveles.</p>
    <p>La numeración avanza desde el ingreso hacia el fondo. I y D se leen en ese sentido. P1-I6A y P1-I6B corresponden a dos registros rotulados «estante 6» en el PDF. P4-T corresponde al estante 5 del croquis.</p>
    <p>Fuentes: croquis, fotografías generales, «Video 1 de almacen» y «zonas del almacén», 79 páginas. Los rótulos de colores son ayudas de navegación.</p>
    </details>`;
function home(m = 'iso') {
  setPanel(true);
  clearTimeout(searchTimer);
  hits = [];
  query = '';
  current = -1;
  priorMode = m;
  mode = m;
  R = null;
  P = 0;
  N = null;
  I.innerHTML = `<div id="intro">
    <div class="kicker">Ubicaciones</div>
    <h2>Explorar el almacén</h2>
    <p>Busca un producto para resaltar su ubicación en 3D.</p>
    </div>
    <div id="finder">
    <input id="product" type="search" autocomplete="off" class="search" placeholder="Producto o código" aria-label="Buscar producto o código" enterkeyhint="search" oninput="queueSearch(this)" onkeydown="keySearch(event)">
    <button id="clearQuery" hidden aria-label="Limpiar búsqueda" onclick="findInput('')">×</button>
    </div>
    <div id="quick">
    <button onclick="findInput('Focos LED')">Focos LED</button>
    <button onclick="findInput('WD-40')">WD-40</button>
    <button onclick="findInput('Radios')">Radios</button>
    </div>
    <div id="results" aria-live="polite">
    </div>
    <div id="list">${[1, 2, 3, 4].map((p) => `<div class="menu" style="--c:${colors[p]}"><button class="aisle" onclick="tour(${p})"><i class="dot"></i>${p == 4 ? 'Pasillo 4 · Transversal' : names[p]}<em>Recorrer →</em></button>${tiles(p)}</div>`).join('')}<button class="result" onclick="tour(0)">Ingreso y control logístico →</button><button class="result" onclick="preview('sketch','Croquis original')">Ver croquis original ↗</button>${help}</div>`;
  I.scrollTop = 0;
  resetView();
}
let hits = [],
  current = -1,
  query = '',
  priorMode = 'iso';
const clean = (t) =>
    String(t)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim(),
  compact = (t) => clean(t).replace(/ /g, ''),
  lvText = (ls) => ls.map((n) => 'N' + n).join(' / '),
  isFinding = () => ['find', 'findPlan', 'findRack'].includes(mode),
  selected = () => hits[current];
// Primero códigos de ubicación. Para los textos se ordenan los resultados por relevancia.
function lookup(value) {
  let q = clean(value),
    short = compact(q);
  if (!short) return [];
  let tokens = q
    .split(' ')
    .filter((t) => !['del', 'de', 'la', 'las', 'los', 'el', 'para', 'y'].includes(t));
  function rank(title, alias) {
    let main = clean(title),
      text = clean(title + ' ' + alias),
      words = text.split(' ');
    if (compact(main) === short) return 100;
    if (compact(main).startsWith(short)) return 97;
    if (main.split(' ').some((w) => w === short)) return 92;
    if (short.length > 2 && compact(main).includes(short)) return 87;
    if (short.length > 2 && compact(alias).includes(short)) return 80;
    if (!tokens.length) return 0;
    let result = 70;
    for (let t of tokens) {
      let st = t;
      if (t.endsWith('res') || t.endsWith('les') || t.endsWith('nes')) st = t.slice(0, -2);
      else if (t.length > 3) st = t.replace(/s$/, '');
      const alts = [st, t, t.length > 4 ? t.replace(/es$/, '') : t];
      let good = words.filter((w) =>
        alts.some(
          (a) =>
            w === a ||
            (w.startsWith(a) && a.length >= 2) ||
            (w.length >= 4 && a.startsWith(w) && a.length - w.length <= 2),
        ),
      );
      if (!good.length) return 0;
      if (!good.some((w) => main.split(' ').includes(w))) result -= 8;
      if (!good.includes(t)) result -= 3;
    }
    return Math.max(25, result);
  }
  const loc = short.match(/^p([1-4])([idt])?(\d+[ab]?)?(?:n(\d+))?$/);
  if (loc)
    return racks
      .filter(
        (r) =>
          r.p === Number(loc[1]) &&
          (!loc[2] || loc[2] === r.s.toLowerCase()) &&
          (!loc[3] || r.e.toLowerCase() === loc[3] || (loc[3] === '6' && r.e.startsWith('6'))),
      )
      .flatMap((r) => {
        let n = loc[4] === undefined ? null : Number(loc[4]);
        if (n !== null && !r.levels.includes(n)) return [];
        let list = products.filter((a) => a.id === r.id && (n == null || a.ls.includes(n)));
        let label =
          n == null
            ? r.title
            : list.length
              ? list.map((a) => a.title).join(' · ')
              : r.id === 'P2-I3' && n < 3
                ? 'Vacío según el PDF'
                : 'Ubicación por código';
        return [
          {
            id: r.id,
            ls: n == null ? [] : [n],
            title: label,
            photo: n == null ? r.refs[0]?.[0] : r.refs[r.levels.indexOf(n)]?.[0],
            code: true,
          },
        ];
      });
  let a = products
    .map((v, i) => ({
      ...v,
      score:
        v.sku && compact(v.sku) === short
          ? 110
          : rank(v.title, [v.alias, v.sku].filter(Boolean).join(' ')),
      i,
    }))
    .filter((v) => v.score > 0);
  for (let r of racks) {
    let score = rank(r.title, fmt(r) + ' pasillo ' + r.p + ' ' + sides[r.s]);
    if (score && !a.some((x) => x.id === r.id))
      a.push({
        id: r.id,
        title: r.title,
        photo: r.refs[0]?.[0],
        ls: [],
        score: Math.min(score, 22),
        fallback: true,
      });
  }
  a.sort((x, y) => y.score - x.score || x.ls.length - y.ls.length);
  let seen = new Set();
  return a.filter((v) => {
    let key = v.id + '-' + v.ls.join();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function findInput(v) {
  $('product').value = v;
  search(v);
}
function search(v) {
  clearTimeout(searchTimer);
  if (!isFinding() && ['plan', 'iso'].includes(mode)) priorMode = mode;
  query = v.trim();
  hits = lookup(query);
  current = -1;
  $('list').hidden = !!query;
  $('intro').hidden = !!query;
  $('quick').hidden = !!query;
  $('clearQuery').hidden = !query;
  if (hits.length) {
    showMatch(0);
    return;
  }
  mode = priorMode;
  N = null;
  R = null;
  P = 0;
  $('results').innerHTML = query
    ? '<div class="help"><b>Sin coincidencias</b><p>Prueba con otro nombre o con el código de ubicación. La búsqueda cubre los productos identificados en las fotos y el PDF.</p></div>'
    : '';
  resetView();
}
function keySearch(e) {
  if (e.isComposing) return;
  if (e.key === 'Enter' && query !== e.target.value.trim()) search(e.target.value);
  if (e.key === 'Escape') {
    e.preventDefault();
    findInput('');
    return;
  }
  if (!hits.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    showMatch(current + (e.key === 'ArrowDown' ? 1 : -1));
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    e.target.blur();
    viewResult('find');
  }
}
function showMatch(i) {
  if (!hits.length) return;
  current = (i + hits.length) % hits.length;
  let h = selected(),
    r = byID(h.id);
  mode = 'find';
  R = r;
  P = r.p;
  N = h.ls[0] ?? null;
  let tags = h.ls.length ? lvText(h.ls) : 'Estante completo';
  let why =
    h.ls.length > 1
      ? 'La foto agrupa estos niveles. Verifica la posición en la imagen.'
      : h.ls.length === 0
        ? h.code
          ? 'Seleccionaste el estante completo.'
          : 'Nivel sin identificar. Se resalta el estante completo.'
        : !h.code && r.levels.filter((k, j) => r.refs[j].includes(h.photo)).length > 1
          ? 'Nivel estimado por la posición en una foto compartida.'
          : h.code
            ? 'Consulta por código de ubicación.'
            : 'Ubicación según el registro fotográfico.';
  let side = r.p === 4 ? 'Transversal · Fondo' : 'Lado ' + (r.s === 'I' ? 'izquierdo' : 'derecho');
  $('results').innerHTML =
    `<div class="row navhits"><span>${current + 1} de ${hits.length} ${hits.length === 1 ? 'resultado' : 'resultados'}</span><div ${hits.length === 1 ? 'hidden' : ''}><button aria-label="Anterior" onclick="showMatch(current-1)">‹</button> <button aria-label="Siguiente" onclick="showMatch(current+1)">›</button></div></div>
 <div class="chosen"><h3>${escapeHTML(h.title)}</h3><div class="route"><b>Pasillo ${P}</b><b>${r.s === 'T' ? 'Frente T' : r.s + r.e}</b>${h.ls.length ? '<b>' + tags + '</b>' : ''}</div>
 <div class="sub">${side} · ${r.s === 'T' ? 'Estante 5 del croquis' : 'Estante ' + r.e}</div>
 <div class="sub">${why}${r.e.includes('6A') || r.e.includes('6B') ? ' El PDF repite el estante 6.' : ''}</div></div>
 <div class="prev resultsbuttons"><button id="hitWide" onclick="viewResult('find')">Ver en 3D</button><button id="hitClose" onclick="viewResult('findRack')">Ver estante</button></div>
 <div class="row phototitle"><b>${h.id} · ${tags}</b><small>${source(h.photo)}</small></div>
 ${picture(h.photo, h.id + ' · ' + tags)}
 <button class="result" onclick="inspectHit()">Explorar niveles y fotos →</button>
 ${hits.length > 1 ? '<div class="kicker section">Otras coincidencias</div>' : ''}
 ${hits.map((v, k) => (k === current ? '' : `<button class="result match" onclick="showMatch(${k})"><b>${v.id} · ${lvText(v.ls) || 'Estante completo'}</b><br><span>${escapeHTML(v.title)}</span></button>`)).join('')}
 <div class="help">Referencias del 12/12/2026. La búsqueda no indica existencias actuales.</div>`;
  I.scrollTop = 0;
  resetView();
}

function viewResult(m) {
  if (!selected()) return;
  mode = m;
  resetView();
}
function inspectHit() {
  let old = current,
    v = query,
    h = selected();
  focusRack(h.id, h.ls.length === 1 ? h.ls[0] : null);
  let backBtn = I.querySelector('.back');
  backBtn.textContent = '← Volver a los resultados';
  backBtn.onclick = () => {
    home();
    findInput(v);
    showMatch(old);
  };
}
function changeMode(which) {
  if (isFinding()) viewResult(which === 'plan' ? 'findPlan' : 'find');
  else home(which);
}
function finderUI() {
  let finding = isFinding(),
    m = mode;
  $('guide').hidden = !finding;
  $('marks').innerHTML = '';
  if (failed) flatLocator();
  if (!finding) return;
  let h = selected();
  $('guide').innerHTML =
    '<span>Pasillo ' +
    P +
    '</span><span>' +
    R.id +
    '</span>' +
    (h.ls.length ? '<span>' + lvText(h.ls) + '</span>' : '<span>Estante completo</span>');
  $('hitWide').classList.toggle('active', m === 'find');
  $('hitClose').classList.toggle('active', m === 'findRack');
  $('hint').textContent = failed
    ? 'Vista de respaldo · WebGL 2 no disponible'
    : m === 'findRack'
      ? 'Arrastra para girar el estante'
      : m === 'findPlan'
        ? 'Vista superior · Arrastra para desplazar'
        : 'El estante se muestra a través de los demás';
}
// Las marcas SVG se proyectan con la misma cámara que las mallas.
function markers() {
  let h = selected(),
    r = R,
    plan = mode === 'findPlan',
    detail = mode === 'findRack',
    pad = 10;
  let svg = '',
    label = '',
    ns = h.ls;
  const proj = (v) => project(v).map((x) => +x.toFixed(2));
  function shape(vs, fill, stroke, width, opacity = 0.18) {
    svg +=
      '<polygon points="' +
      vs.map((v) => proj(v).join(',')).join(' ') +
      '" fill="' +
      fill +
      '" fill-opacity="' +
      opacity +
      '" stroke="' +
      stroke +
      '" stroke-linejoin="round" stroke-width="' +
      width +
      '"/>';
  }
  let a = (r.angle * pi) / 180,
    c = cos(a),
    s = sin(a),
    w = r.w / 2,
    d = r.d / 2;
  function pt(x, y, z) {
    return [r.x + c * x + s * z, y, r.z - s * x + c * z];
  }
  function front(y, b) {
    return [pt(-w, y, d), pt(w, y, d), pt(w, b, d), pt(-w, b, d)];
  }
  function top(y) {
    return [pt(-w, y, -d), pt(w, y, -d), pt(w, y, d), pt(-w, y, d)];
  }
  if (!detail) {
    let X = [0, 0.755, 2.275, 3.795][P] || 2.275,
      z0 = P === 4 ? 0.49 : 0.81,
      z1 = P === 4 ? 1.15 : [0, 7.2, 7.12, 6.5][P],
      x0 = P === 4 ? 0.44 : X - 0.31,
      x1 = P === 4 ? 4.11 : X + 0.31;
    shape(
      [
        [x0, 0.02, z0],
        [x1, 0.02, z0],
        [x1, 0.02, z1],
        [x0, 0.02, z1],
      ],
      '#ADD3C9',
      '#456D63',
      1.6,
      0.39,
    );
    let ends =
      P === 4
        ? [
            [x0, 0.04, 0.82],
            [x1, 0.04, 0.82],
          ]
        : [
            [X, 0.04, z0],
            [X, 0.04, z1],
          ];
    let [u, v] = ends.map(proj);
    svg +=
      '<path d="M' +
      u.join(' ') +
      ' L' +
      v.join(' ') +
      '" stroke="#ffffff" stroke-width="2" stroke-dasharray="5 5" fill="none"/>';
    shape(top(r.h), '#B6C6DA', '#536D8D', 2, 0.42);
    if (!plan) shape(front(0.03, r.h), '#B6C6DA', '#536D8D', 1.6, 0.09);
  }
  if (!plan)
    for (let n of ns) {
      let [low, high] = r.bounds[n],
        f = front(low, high);
      shape(f, '#EFC39C', '#fff', detail ? 5 : 3, 0.07);
      shape(f, '#EFC39C', '#8B5831', detail ? 3 : 2, 0.17);
    }
  if ($('tags').checked) {
    let cy = ns.length
      ? ns.reduce((val, n) => val + (r.bounds[n][0] + r.bounds[n][1]) / 2, 0) / ns.length
      : r.h / 2;
    let [x, y] = proj(plan ? [r.x, r.h, r.z] : pt(0, cy, d));
    let txt = detail && ns.length ? lvText(ns) : r.id + (ns.length ? ' · ' + lvText(ns) : ''),
      bw = txt.length * 7.3 + 22;
    if (x >= 0 && x <= W && y >= 0 && y <= H) {
      let dx = x < W / 2 ? 1 : -1,
        offset = detail ? max(65, (w * W) / worldWidth) : 64;
      let lx = clamp(x + dx * (bw / 2 + offset), bw / 2 + pad, W - bw / 2 - pad),
        ly = clamp(y + (detail ? 0 : -36), 62, H - 88);
      if (abs(lx - x) < bw / 2 + 20) ly = clamp(y > H / 2 ? y - 60 : y + 60, 62, H - 90);
      let col = ns.length ? '#8B5831' : '#536D8D',
        fill = ns.length ? '#EFC39C' : '#B6C6DA';
      svg +=
        '<path d="M' +
        x +
        ' ' +
        y +
        ' L' +
        lx +
        ' ' +
        ly +
        '" stroke="white" stroke-width="4"/><path d="M' +
        x +
        ' ' +
        y +
        ' L' +
        lx +
        ' ' +
        ly +
        '" stroke="' +
        col +
        '" stroke-width="1.7"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="4.5" fill="' +
        col +
        '" stroke="white" stroke-width="2"/><rect x="' +
        (lx - bw / 2) +
        '" y="' +
        (ly - 14) +
        '" width="' +
        bw +
        '" height="28" rx="4" fill="' +
        fill +
        '" stroke="' +
        col +
        '"/><text x="' +
        lx +
        '" y="' +
        (ly + 4) +
        '" fill="#1f1f1f" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="12">' +
        txt +
        '</text>';
    }
  }
  $('marks').innerHTML = svg;
}
// Plano y alzado independientes de WebGL.
function flatLocator() {
  let active = isFinding();
  $('still').hidden = active;
  $('status').hidden = active;
  $('marks').innerHTML = '';
  if (!active) return;
  let r = R,
    h = selected(),
    ns = h.ls,
    markup = '<rect width="650" height="460" fill="#f2f6fa" rx="12"/>';
  function b(x, y, w, ht, fill) {
    markup +=
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      ht +
      '" fill="' +
      fill +
      '" rx="1"/>';
  }
  function t(x, y, text, co = '#18334b', size = 16) {
    markup +=
      '<text x="' +
      x +
      '" y="' +
      y +
      '" fill="' +
      co +
      '" font-size="' +
      size +
      '" font-family="Arial" text-anchor="middle" font-weight="bold">' +
      text +
      '</text>';
  }
  const s = 39,
    x = 66,
    z = 60;
  b(x, z, 4.55 * s, 9 * s, '#dbe4e9');
  for (let v of racks) {
    let w = (v.p === 4 ? v.w : v.d) * s,
      ht = (v.p === 4 ? v.d : v.w) * s;
    b(
      x + v.x * s - w / 2,
      z + v.z * s - ht / 2,
      w - 1,
      ht - 1,
      v.id === r.id ? '#1d5fb1' : '#a1b1bf',
    );
  }
  if (P === 4) b(x + 16, z + 18, 145, 26, '#00a98b');
  else
    b(
      x + ([0, 0.755, 2.275, 3.795][P] - 0.31) * s,
      z + 33,
      0.62 * s,
      (P === 3 ? 5.68 : 6.2) * s,
      '#00a98b',
    );
  t(155, 44, 'Pasillo ' + P);
  t(95, 434, 'Ingreso', '#445c6f', 14);
  t(458, 44, r.id + '  ·  ' + (lvText(ns) || 'Estante completo'));
  let w = Math.min(264, Math.max(128, r.w * 150)),
    u = 458 - w / 2;
  b(u, 60, w, 350, '#1856a6');
  for (let [n, bounds] of Object.entries(r.bounds)) {
    let top = 409 - (347 * bounds[1]) / r.h,
      ht = (347 * (bounds[1] - bounds[0])) / r.h;
    b(u + 5, top + 2, w - 10, ht - 3, ns.includes(+n) ? '#ff952d' : '#d2e3f8');
    if (r.levels.length) t(458, top + ht * 0.5 + 5, 'N' + n);
  }
  t(458, 434, 'Vista frontal', '#445c6f', 14);
  $('marks').innerHTML =
    '<svg x="0" y="13%" width="100%" height="68%" viewBox="0 0 650 460">' + markup + '</svg>';
  $('hint').textContent = 'Vista de respaldo · WebGL 2 no disponible';
}
const back = '<button class="back" onclick="window.home()">← Todas las ubicaciones</button>';
const officeViews = {
  entry: 'Foto de entrada',
  office3: 'Ventana',
  office1: 'Auxiliar',
  office0: 'Plumillas',
  office4: 'Cabecera',
  office2: 'Herramientas',
  '78b': 'Estante de acceso',
  '78c': 'Ingreso',
  '79b': 'Oficina',
  '79c': 'Depósito auxiliar',
};
let entryDetail = false;
function entryCamera() {
  if (mode !== 'tour' || P !== 0) tour(0);
  entryDetail = true;
  yaw = 2.93;
  pitch = -0.035;
  fov = 1.61;
  $('travel').hidden = true;
  $('from').textContent = 'Detalle del acceso';
  $('to').textContent = '';
  updateViewControls();
  draw();
}
function tour(p) {
  setPanel(true);
  entryDetail = false;
  $('travel').hidden = false;
  mode = 'tour';
  R = null;
  N = null;
  P = p;
  $('travel').value = 0;
  I.innerHTML =
    back +
    `<h2>${p == 4 ? 'Pasillo 4 · Transversal' : names[p]}</h2><p>${['Ingreso, escritorios de asistentes, impresora, encargada de logística, almacenero y zona auxiliar.', 'Tuercas, cables, iluminación y repuestos.', 'Accesorios, fundas y bobinas.', 'Alarmas, ceras, aerosoles y tapasoles.', 'Estante del fondo con radios, amplificadores, bocinas y otros productos de audio.'][p]}</p>
 <div class="tiles" style="--c:#D9DFE3">${[0, 1, 2, 3, 4].map((k) => `<button class="${k == p ? 'active' : ''}" onclick="tour(${k})">${k ? 'P' + k : 'Ingreso'}</button>`).join('')}</div>
 ${p ? '<div class="section kicker">Elegir estante</div>' + tiles(p) : ''}
 <div class="section kicker">Referencia fotográfica</div>
 ${
   p
     ? picture(ref[p], names[p]) + '<small>' + source(ref[p]) + '</small>'
     : picture('office5', 'Control logístico') +
       `
   <div class="prev" style="flex-wrap:wrap">
     <button onclick="entryCamera()">Ver puerta y señales</button>
     ${Object.entries(officeViews)
       .map(([key, title]) => `<button onclick="preview('${key}','${title}')">${title}</button>`)
       .join('')}
   </div>`
 }
 <p class="section">Arrastra para mirar a los lados. Mueve el control inferior para avanzar o retroceder.</p>` +
    help;
  $('from').textContent = p == 4 ? 'P1' : p ? 'Inicio' : 'Ingreso';
  $('to').textContent = p == 4 ? 'P3' : p ? 'Fondo' : 'Auxiliar';
  I.scrollTop = 0;
  resetView();
}
// Una sola miniatura por estante, nivel o resultado seleccionado.
function focusRack(id, level = null) {
  setPanel(true);
  let r = byID(id);
  R = r;
  P = r.p;
  mode = 'rack';
  N = null;
  let i = racks.indexOf(r),
    count = r.levels.length;
  I.innerHTML =
    back +
    `<div class="kicker" >${names[P]} · ${sides[r.s]}</div><h2>${r.id} · ${fmt(r)}</h2><p>${escapeHTML(r.title)}</p>
 <div class="prev"><button onclick="focusRack('${racks[(i + racks.length - 1) % racks.length].id}')">‹ Anterior</button><button onclick="focusRack('${racks[(i + 1) % racks.length].id}')">Siguiente ›</button></div>
 ${count ? '<div class="kicker">Resaltar nivel</div><div class="tiles" id="lvl" style="--c:' + colors[P] + '"><button style="width:52px" onclick="choose(null)">Todo</button>' + r.levels.map((n) => '<button onclick="choose(' + n + ')">N' + n + '</button>').join('') + '</div>' : ''}
 <div class="refs" id="refs"></div><div class="prev"><button class="primary" onclick="locate()">Ubicar en planta</button><button onclick="tour(${P})">Recorrer</button></div>
 ${r.note ? '<p class="help">' + r.note + '</p>' : ''}<p>La foto es la referencia para identificar el contenido. La carga en 3D es ilustrativa.</p>`;
  I.scrollTop = 0;
  choose(level);
  resetView();
}
function choose(n) {
  N = n;
  refIndex = 0;
  let r = R;
  if (!r) return;
  if ($('lvl'))
    Array.from($('lvl').children).forEach((b, i) =>
      b.classList.toggle('active', n == null ? i === 0 : r.levels[i - 1] === n),
    );
  gallery(0);
  if (ready && target) requestDraw();
}
function gallery(step) {
  let a = N == null ? [...new Set(R.refs.flat())] : R.refs[R.levels.indexOf(N)];
  if (!a?.length) {
    $('refs').replaceChildren(missingPhoto());
    return;
  }
  refIndex = (refIndex + step + a.length) % a.length;
  let n = a[refIndex],
    l = R.levels
      .filter((v, i) => R.refs[i].includes(n))
      .map((k) => 'N' + k)
      .join(' / '),
    label = R.id + (l ? ' · ' + l : '');
  $('refs').innerHTML =
    `<div class="row"><small><b>${l || 'Vista del estante'}</b> · ${source(n)}</small><small>${refIndex + 1} de ${a.length}</small></div>${picture(n, label)}${a.length > 1 ? '<div class="row"><button onclick="gallery(-1)">‹ Foto</button><button onclick="gallery(1)">Foto ›</button></div>' : ''}`;
}
function locate() {
  mode = 'locate';
  resetView();
}
// Conservar la preferencia de cada capa al pasar por una vista que la excluye.
function setLayerState(id, available, forced = false) {
  const input = $(id),
    label = input.parentElement;
  if (!available && !input.disabled) input.dataset.previous = String(input.checked);
  if (available && input.disabled) input.checked = input.dataset.previous === 'true';
  if (!available) input.checked = forced;
  input.disabled = !available;
  label.classList.toggle('is-unavailable', !available);
  label.title = available
    ? ''
    : forced
      ? 'Visible durante el recorrido'
      : 'No disponible en esta vista';
}
function updateViewControls() {
  const active =
    mode === 'tour' ? 'tour' : ['plan', 'locate', 'findPlan'].includes(mode) ? 'plan' : 'iso';
  for (const id of ['iso', 'plan', 'tour']) {
    $(id).classList.toggle('active', active === id);
    $(id).setAttribute('aria-pressed', String(active === id));
  }
  const isolated = mode === 'rack' || mode === 'findRack';
  $('iso').title = isolated ? 'Volver a la vista 3D general' : 'Vista 3D';
  setLayerState('loose', !isolated && !isFinding());
  setLayerState('roof', mode === 'iso', mode === 'tour' && !(P === 0 && entryDetail));
}
function resetView() {
  shift = [0, 0];
  span = 1;
  fov = 1.15;
  yaw = 0.836;
  pitch = 0.933;
  target = [2.275, 1, 4.5];
  // Centrar en la posición real, conservando los estantes vecinos como referencia.
  if (mode === 'find') {
    yaw = R.s === 'I' ? 1.12 : R.s === 'D' ? -1.12 : 0.28;
    pitch = 0.48;
    const bounds = selected().ls.map((n) => R.bounds[n]);
    const mid = bounds.length
      ? bounds.reduce((sum, [lo, hi]) => sum + (lo + hi) / 2, 0) / bounds.length
      : R.h / 2;
    target = [R.x, (0.75 * R.h) / 2 + 0.25 * mid, R.z];
  }
  if (mode === 'plan' || mode === 'locate' || mode === 'findPlan') {
    yaw = 0;
    pitch = pi / 2;
  }
  if (mode === 'rack' || mode === 'findRack') {
    yaw = (R.angle * pi) / 180 + 0.16;
    pitch = 0.105;
    target = [R.x, R.h / 2, R.z];
  }
  if (mode === 'tour' && P === 0 && entryDetail) {
    yaw = 2.93;
    pitch = -0.035;
    fov = 1.61;
  } else if (mode === 'tour') {
    yaw = P === 4 ? -pi / 2 : P === 0 ? -2.24 : 0;
    pitch = P === 0 ? 0.075 : 0.17;
    fov = P === 0 ? 1.6 : 1.29;
  }
  $('walker').hidden = mode !== 'tour';
  updateViewControls();
  $('hint').textContent =
    mode === 'rack'
      ? 'Estante · ' + R.id + ' · Arrastra para girar'
      : mode === 'tour'
        ? 'Arrastra para mirar · Desliza para avanzar'
        : mode === 'locate'
          ? 'Toca el rótulo para volver al estante'
          : mode === 'plan'
            ? 'Selecciona un estante en planta'
            : 'Arrastra para girar · Rueda para acercar';
  finderUI();
  if (R && !isFinding()) {
    let b = I.querySelector('.primary');
    b.textContent = mode === 'locate' ? 'Ver estante' : 'Ubicar en planta';
    b.onclick =
      mode === 'locate'
        ? () => {
            mode = 'rack';
            resetView();
          }
        : locate;
  }
  draw();
}
function zoom(k) {
  if (mode === 'tour') fov = clamp(fov * k, 0.46, 1.85);
  else span = clamp(span * k, 0.16, 3);
  draw();
}
