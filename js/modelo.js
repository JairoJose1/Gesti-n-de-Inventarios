// Lector del GLB de Ricar con geometría en coordenadas globales y un atlas de rótulos.
async function init() {
  gl = C.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: false });
  if (!gl) throw Error('WebGL 2');
  // GitHub Pages puede servir los bytes gzip o entregarlos ya descomprimidos.
  const response = await fetch('./modelo.glb.gz');
  if (!response.ok) throw Error('Modelo HTTP ' + response.status);
  let buf = await response.arrayBuffer();
  if (new DataView(buf).getUint16(0) === 0x1f8b) {
    buf = await new Response(
      new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
  }
  if (new DataView(buf).getUint32(0, true) !== 0x46546c67) throw Error('GLB inválido');
  const jslen = new DataView(buf).getUint32(12, true),
    g = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jslen))),
    base = 28 + jslen;
  function view(i) {
    const v = g.bufferViews[i];
    return new Uint8Array(buf, base + v.byteOffset, v.byteLength);
  }
  function shader(type, src) {
    let s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  program = gl.createProgram();
  gl.attachShader(
    program,
    shader(
      gl.VERTEX_SHADER,
      `#version 300 es
 layout(location=0) in vec3 pos;layout(location=1) in vec3 normal;layout(location=2) in vec4 color;layout(location=3) in vec2 tex;
 uniform vec3 eye,dir,up,right;uniform vec2 scale;uniform float perspective;
 out vec2 uv;out vec3 tint,norm,world;
 void main(){
 vec3 v=pos-eye;float z=dot(dir,v);vec2 xy=vec2(dot(v,right),dot(v,up))*scale;
 if(perspective>0.5)gl_Position=vec4(xy,z*1.00334-.05008,z);
 else gl_Position=vec4(xy,z/16.-1.,1.);
 uv=tex;tint=color.rgb;norm=normal;world=pos;
 }`,
    ),
  );
  gl.attachShader(
    program,
    shader(
      gl.FRAGMENT_SHADER,
      `#version 300 es
 precision highp float;
 in vec2 uv;in vec3 tint,norm,world;uniform sampler2D atlas;uniform float highlight,ground,indoor;out vec4 outColor;
 void main(){
 vec3 n=normalize(norm);
 float light=.91+.09*max(0.,n.y)+.032*n.x+.023*n.z;
 vec3 alb=pow(tint,vec3(.45455))*texture(atlas,uv).rgb;
 vec3 c=mix(vec3(1.),alb*light,ground>.5?.54:1.);
 if(highlight>2.5)c=mix(c,vec3(.94,.765,.612),.87);
 else if(highlight>1.5)c=mix(c,vec3(.714,.776,.855),.82);
 else if(highlight>0.)c=mix(c,vec3(1.,.40,.075),highlight);
 if(highlight<0.)c=mix(c,vec3(.81,.85,.88),-highlight);
 outColor=vec4(c,1.0);
 }`,
    ),
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Shader');
  gl.useProgram(program);
  for (let k of [
    'eye',
    'dir',
    'up',
    'right',
    'scale',
    'perspective',
    'ground',
    'highlight',
    'indoor',
  ])
    uni[k] = gl.getUniformLocation(program, k);
  let tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  let img = await createImageBitmap(
    new Blob([view(g.images[0].bufferView)], { type: 'image/png' }),
  );
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  img.close();
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (let n of g.nodes)
    if (n.mesh != null) {
      let pr = g.meshes[n.mesh].primitives[0],
        vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      // Las placas sobre las tapas sobresalen 2 mm. Omitir sus caras del búfer
      // de dibujo permite rotularlas en pantalla y conserva las placas frontales.
      if (n.extras?.cat === 'rack' && n.name.endsWith(' · Estructura')) {
        const rack = byID(n.extras.rid);
        const bytes = (i) => view(g.accessors[i].bufferView);
        const coords = bytes(pr.attributes.POSITION);
        const position = new Float32Array(coords.buffer, coords.byteOffset, coords.byteLength / 4);
        const indices = bytes(pr.indices);
        const Type = g.accessors[pr.indices].componentType === 5123 ? Uint16Array : Uint32Array;
        const faces = new Type(indices.buffer, indices.byteOffset, g.accessors[pr.indices].count);
        if (rack)
          for (let j = 0; j < faces.length; j += 3) {
            const a = position[3 * faces[j] + 1],
              b = position[3 * faces[j + 1] + 1],
              c = position[3 * faces[j + 2] + 1];
            const peak = max(a, b, c) - rack.h;
            if (peak > 0.001 && peak < 0.0025 && min(a, b, c) >= rack.h - 0.0001)
              faces[j + 1] = faces[j + 2] = faces[j];
          }
      }
      function bind(i, target) {
        let a = g.accessors[i],
          b = gl.createBuffer();
        gl.bindBuffer(target, b);
        gl.bufferData(target, view(a.bufferView), gl.STATIC_DRAW);
        return a;
      }
      ['POSITION', 'NORMAL', 'COLOR_0', 'TEXCOORD_0'].forEach((k, j) => {
        let a = bind(pr.attributes[k], gl.ARRAY_BUFFER);
        gl.enableVertexAttribArray(j);
        gl.vertexAttribPointer(j, [3, 3, 4, 2][j], a.componentType, !!a.normalized, 0, 0);
      });
      let a = bind(pr.indices, gl.ELEMENT_ARRAY_BUFFER);
      items.push({ ...n.extras, vao, count: a.count, type: a.componentType });
    }
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);
  ready = true;
  $('status').hidden = true;
  draw();
}
function view() {
  W = C.clientWidth;
  H = C.clientHeight;
  ratio = W / H;
  let dpr = min(window.devicePixelRatio || 1, 2);
  if (C.width !== Math.round(W * dpr) || C.height !== Math.round(H * dpr)) {
    C.width = Math.round(W * dpr);
    C.height = Math.round(H * dpr);
  }
  let walk = mode === 'tour',
    rack = mode === 'rack' || mode === 'findRack',
    a = Number($('travel').value) / 100;
  right = [cos(yaw), 0, -sin(yaw)];
  up = [-sin(yaw) * sin(pitch), cos(pitch), -cos(yaw) * sin(pitch)];
  dir = [-sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)];
  if (walk) {
    eye =
      P === 4
        ? [0.765 + 3.04 * a, 1.53, 0.824]
        : P === 0
          ? entryDetail
            ? [1.04, 1.23, 7.49]
            : [1.04 + 2.52 * a, 1.53, 7.2 + 0.53 * a]
          : [
              [0],
              [0.755, 1.53, 7.48 - 6.55 * a],
              [2.275, 1.53, 7.44 - 6.51 * a],
              [3.795, 1.53, 6.31 - 5.38 * a],
            ][P];
    worldHeight = 2 * Math.tan(fov / 2);
    worldWidth = worldHeight * ratio;
  } else {
    let w = rack ? R.w + 0.24 : 4.8,
      l = rack ? R.d + 0.2 : 9.35,
      h = rack ? R.h + 0.08 : 2.62,
      ang = rack ? yaw - (R.angle * pi) / 180 : yaw;
    if (mode === 'find') {
      w = R.w + 1.65;
      l = R.d + 1.1;
      h = R.h + 0.64;
      ang = yaw - (R.angle * pi) / 180;
    }
    let x = abs(cos(ang)) * w + abs(sin(ang)) * l,
      y = abs(sin(pitch)) * (abs(sin(ang)) * w + abs(cos(ang)) * l) + abs(cos(pitch)) * h;
    let pad = isFinding() ? (W < 600 ? 146 : 185) : W < 600 ? 94 : 148;
    worldHeight = max((x / ratio) * 1.08, (y * H) / max(H * 0.55, H - pad)) * span;
    worldWidth = worldHeight * ratio;
    eye = sum(sum(sum(target, right, shift[0]), up, shift[1]), dir, -16);
  }
  gl.viewport(0, 0, C.width, C.height);
  for (let [k, v] of Object.entries({ eye, up, dir, right })) gl.uniform3fv(uni[k], v);
  gl.uniform2f(uni.scale, 2 / worldWidth, 2 / worldHeight);
  gl.uniform1f(uni.perspective, walk ? 1 : 0);
  gl.uniform1f(uni.indoor, walk ? 1 : 0);
}
function project(v) {
  let rel = sub(v, eye),
    q = mode === 'tour' ? dot(rel, dir) : 1;
  return [
    (dot(rel, right) / (worldWidth * q) + 0.5) * W,
    (0.5 - dot(rel, up) / (worldHeight * q)) * H,
  ];
}
function pin(x, y, z, txt, c, click) {
  let [u, v] = project([x, y, z]);
  if (u < 0 || v < 0 || u > W || v > H) return;
  let b = document.createElement('button');
  b.className = 'pin';
  b.style.cssText = 'left:' + u + 'px;top:' + v + 'px;--c:' + colors[c];
  b.textContent = txt;
  b.onclick = click;
  $('pins').append(b);
}
// Proyectar el centro de cada tapa. Los rótulos cercanos al centro tienen
// prioridad si hay poco espacio o si dos estantes coinciden en pantalla.
function rackCodes() {
  const density = W / worldWidth;
  if (
    (density < 105 && span > 0.6) ||
    density < 63 ||
    pitch < 0.23 ||
    (mode === 'iso' && $('roof').checked)
  )
    return;
  const occupied = Array.from($('pins').children, (el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top) + 4,
    hw: el.textContent.length > 4 ? 55 : 22,
    hh: 22,
  }));
  const candidates = [];
  for (const rack of racks) {
    if (mode === 'locate' && rack === R) continue;
    const [x, centerY] = project([rack.x, rack.h + 0.002, rack.z]);
    // Escalonar los códigos de filas contiguas cuando las tapas son estrechas.
    const stagger = mode !== 'iso' && density < 155 && rack.p < 4 && rack.w * density > 58;
    const y = centerY + (stagger ? (rack.s === 'I' ? -14 : 14) : 0);
    const hw = rack.id.length * 3.65 + 7;
    if (x < hw + 4 || x > W - hw - 4 || y < (W < 600 ? 64 : 80) || y > H - (W < 600 ? 58 : 79))
      continue;
    candidates.push({ rack, x, y, hw, hh: 12, priority: Math.hypot(x - W / 2, y - H / 2) });
  }
  const labels = document.createDocumentFragment();
  for (const candidate of candidates.sort((a, b) => a.priority - b.priority)) {
    const { rack, x, y, hw, hh } = candidate;
    if (occupied.some((o) => abs(o.x - x) < hw + o.hw + 3 && abs(o.y - y) < hh + o.hh + 3))
      continue;
    const code = document.createElement('span');
    code.className = 'rack-code';
    code.textContent = rack.id;
    code.style.cssText = 'left:' + x + 'px;top:' + y + 'px;--c:' + colors[rack.p];
    labels.append(code);
    occupied.push(candidate);
  }
  $('pins').append(labels);
}
// En búsqueda se dibuja el estante activo al final para que siempre sea visible.
function draw() {
  if (!ready || failed || !C.clientHeight || !C.clientWidth) return;
  view();
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  let walk = mode === 'tour',
    finding = isFinding(),
    cut = mode === 'rack' || mode === 'findRack',
    plan = mode === 'plan' || mode === 'locate' || mode === 'findPlan',
    walls = { left: dir[0] >= 0, right: dir[0] <= 0, front: dir[2] <= 0, back: dir[2] >= 0 };
  let layer =
    finding && !cut
      ? [...items.filter((o) => o.rid !== R.id), null, ...items.filter((o) => o.rid === R.id)]
      : items;
  for (let o of layer) {
    if (o === null) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      continue;
    }
    let c = o.cat;
    if (walk && P === 0 && entryDetail && c === 'roof') continue;
    if (finding && (c === 'loose' || c === 'roof')) continue;
    if (cut && o.rid !== R.id) continue;
    if ((c === 'stock' && !$('cargo').checked) || (c === 'loose' && !$('loose').checked)) continue;
    if (
      !walk &&
      ((c in walls && (walls[c] || plan)) ||
        c === 'ceiling' ||
        (c === 'roof' && (!$('roof').checked || plan)))
    )
      continue;
    let hl = 0;
    if (finding) {
      if (o.rid !== R.id) hl = c === 'floor' ? -0.38 : -0.84;
      else if (selected().ls.includes(o.level)) hl = 3;
      else if (!cut || !selected().ls.length) hl = 2;
      else hl = o.level < 0 ? 2 : -0.57;
    } else if (mode === 'locate' && o.rid) hl = o.rid === R.id ? 0.67 : -0.63;
    else if (cut && N != null && o.level >= 0)
      hl = o.level === N ? (c === 'rack' ? 0.85 : 0.14) : -0.69;
    gl.uniform1f(uni.highlight, hl);
    gl.uniform1f(uni.ground, c === 'floor' ? 1 : 0);
    gl.bindVertexArray(o.vao);
    gl.drawElements(gl.TRIANGLES, o.count, o.type, 0);
  }
  $('pins').replaceChildren();
  if (finding) {
    markers();
    return;
  }
  if ($('tags').checked) {
    if (mode === 'locate')
      pin(R.x, R.h, R.z, R.id, P, () => {
        mode = 'rack';
        resetView();
      });
    else if (cut && N != null) {
      let b = R.bounds[N],
        a = (R.angle * pi) / 180;
      pin(R.x - cos(a) * R.w * 0.55, (b[0] + b[1]) / 2, R.z + sin(a) * R.w * 0.55, 'N' + N, P, () =>
        choose(null),
      );
    } else if (!walk && !cut) {
      for (let i = 1; i < 4; i++)
        pin([0, 0.755, 2.275, 3.795][i], plan ? 0 : 2.43, plan ? 4.56 : 4.96, 'P' + i, i, () =>
          tour(i),
        );
      pin(2.275, plan ? 0 : 2.47, plan ? 0.78 : 0.71, W < 510 ? 'P4' : 'P4 · Transversal', 4, () =>
        tour(4),
      );
      pin(0.76, 0.36, 8.975, 'Ingreso', 0, () => tour(0));
    }
    if (!walk && !cut) rackCodes();
  }
}
// Intersección del rayo de selección con las cajas de los estantes.
function hit(x, y) {
  let a = worldWidth * (x / W - 0.5),
    b = worldHeight * (0.5 - y / H),
    v = mode === 'tour' ? sum(sum(dir, right, a), up, b) : dir,
    o = mode === 'tour' ? eye : sum(sum(eye, right, a), up, b);
  let best = 1e6,
    r = null;
  for (let t of racks) {
    if ((mode === 'rack' || isFinding()) && R !== t) continue;
    let d = t.p === 4 ? [t.w, t.h, t.d] : [t.d, t.h, t.w],
      center = [t.x, t.h * 0.5, t.z],
      lo = 0,
      hi = 1e4;
    for (let i = 0; i < 3; i++) {
      let l = center[i] - d[i] / 2 - o[i],
        u = l + d[i];
      if (abs(v[i]) < 1e-7) {
        if (l > 0 || u < 0) hi = -1;
        continue;
      }
      lo = max(lo, min(l / v[i], u / v[i]));
      hi = min(hi, max(l / v[i], u / v[i]));
    }
    if (lo <= hi && lo < best) {
      best = lo;
      r = t;
    }
  }
  if (!r) return;
  if (isFinding()) {
    viewResult(mode === 'findRack' ? 'find' : 'findRack');
    return;
  }
  if (mode === 'rack') {
    let height = o[1] + best * v[1],
      n = r.levels.find((k) => height >= r.bounds[k][0] && height <= r.bounds[k][1]);
    choose(n ?? null);
  } else focusRack(r.id);
}
