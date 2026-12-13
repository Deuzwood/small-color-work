import {
  WCAG_LEVELS, APCA_LEVELS, APCA,
  wcagLuminance, wcagRatio, apcaY, apcaContrast,
  wcagTipping, apcaTipping, rgbToHex, hexToRgb,
} from './contrast.js';

/* -------------------------------------------------------------- Constants */

const COLORS = {
  base: { white: [255, 255, 255], black: [0, 0, 0] },
  primary: { red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255] },
  secondary: { yellow: [255, 255, 0], magenta: [255, 0, 255], cyan: [0, 255, 255] },
  tertiary: { orange: [255, 165, 0], purple: [128, 0, 128], brown: [165, 42, 42] },
  all: {
    red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255],
    yellow: [255, 255, 0], magenta: [255, 0, 255], cyan: [0, 255, 255],
    orange: [255, 165, 0], purple: [128, 0, 128], brown: [165, 42, 42],
  },
};

const VIEWS = {
  bg: { legend: () => [] },
  'wcag-best': { legend: (fgs) => fgs.map((f) => [f.hex, `${f.name} text is best (WCAG 2.2)`]) },
  'apca-best': { legend: (fgs) => fgs.map((f) => [f.hex, `${f.name} text is best (APCA)`]) },
  'wcag-level': { legend: () => WCAG_LEVELS.map((l) => [l.color, l.label]) },
  'apca-level': { legend: () => APCA_LEVELS.map((l) => [l.color, l.label]) },
  diff: { legend: () => [[AGREE, 'Both models pick the same text colour'], [DISAGREE, 'WCAG 2.2 and APCA disagree']] },
};
const AGREE = '#dfe4ec';
const DISAGREE = '#ff6700';

const $ = (sel) => document.querySelector(sel);
const fmt = new Intl.NumberFormat('en-US');
const pct = (part, total) => ((part / total) * 100).toFixed(2) + ' %';

const ui = {
  set: $('#colorType'), step: $('#colorStep'), view: $('#view'), slice: $('#slice'),
  preview: $('[data-color-type]'), legend: $('#legend'),
  wrap: $('#canvasWrap'), canvas: $('#viz'), hover: $('#hoverBox'), tooltip: $('#tooltip'),
  status: $('#status'), cellInfo: $('#cellInfo'), back: $('#backToAll'), caption: $('#vizCaption'),
  wcag: $('#wcagStats'), apca: $('#apcaStats'), agreement: $('#agreement'), timing: $('#timing'),
  tipping: $('#tippingCharts'), probe: $('#probe'), probeOut: $('#probeOut'), tippingSummary: $('#tippingSummary'),
};

const state = { set: 'base', step: 32, view: 'bg', slice: -1 };
let current = null; // { key, fgs, result, layout, images }
let cursor = null; // keyboard position { r, g, b } in grid indices
const keyOf = () => `${state.set}|${state.step}`;

/* ------------------------------------------------------------ URL state */

function readUrl() {
  const p = new URLSearchParams(location.search);
  if (Object.hasOwn(COLORS, p.get('set') ?? '')) state.set = p.get('set');
  if ([...ui.step.options].some((o) => o.value === p.get('step'))) state.step = +p.get('step');
  if (Object.hasOwn(VIEWS, p.get('view') ?? '')) state.view = p.get('view');
  // Checked again against the grid size once it is known (renderSliceOptions).
  const slice = p.get('slice');
  state.slice = slice !== null && /^\d+$/.test(slice) ? +slice : -1;
  ui.set.value = state.set;
  ui.step.value = String(state.step);
  ui.view.value = state.view;
}

function writeUrl() {
  const p = new URLSearchParams({ set: state.set, step: state.step, view: state.view });
  if (state.slice >= 0) p.set('slice', state.slice);
  history.replaceState(null, '', '?' + p);
}

/* --------------------------------------------------------------- Worker */

const cache = new Map();
let worker = null, busy = null, jobId = 0;

// Stops the running job, if any: its promise rejects with 'cancelled'.
function cancelRunning() {
  if (!busy) return;
  const job = busy;
  busy = null;
  worker.terminate();
  worker = null;
  job.reject(new Error('cancelled'));
}

function compute(set, step) {
  const key = `${set}|${step}`;
  // Any newer request (cached or not) cancels the running one.
  cancelRunning();
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (!worker) worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    busy = { reject };
    worker.onmessage = (e) => {
      if (e.data.type === 'progress') { setStatus(`Computing… ${Math.round(e.data.value * 100)} %`); return; }
      if (e.data.id !== id) return;
      busy = null;
      const result = e.data.result;
      // Keep a few results; a large grid (32 MB of codes at step 1) evicts the other large ones.
      if (result.n >= 128) for (const [k, v] of cache) if (v.n >= 128) cache.delete(k);
      cache.set(key, result);
      if (cache.size > 6) cache.delete(cache.keys().next().value);
      resolve(result);
    };
    worker.onerror = (e) => {
      // A failed worker (e.g. the module did not load) is not reused.
      busy = null;
      worker.terminate();
      worker = null;
      reject(new Error(e.message || 'the worker failed'));
    };
    worker.postMessage({ id, step, foregrounds: Object.values(COLORS[set]) });
  });
}

// The status element stays in the accessibility tree so that changes are announced.
function setStatus(text) {
  ui.status.textContent = text;
}

/* ------------------------------------------------------------ Rendering */

function foregrounds(set) {
  return Object.entries(COLORS[set]).map(([name, rgb]) => ({ name, rgb, hex: rgbToHex(rgb) }));
}

// Slices: one N x N square per red value (rows = green, columns = blue).
function layoutFor(n) {
  const cols = Math.ceil(Math.sqrt(n));
  return { n, cols, rows: Math.ceil(n / cols) };
}

function hexToPixel(hex) {
  const v = parseInt(hex.slice(1), 16);
  // ImageData is RGBA in memory: as a little-endian Uint32 that is 0xAABBGGRR.
  return (0xff << 24 | (v & 255) << 16 | ((v >> 8) & 255) << 8 | (v >> 16)) >>> 0;
}

// Off-screen image with one pixel per background, built once per view.
function nativeImage(view) {
  if (current.images[view]) return current.images[view];
  // A 4096 x 4096 image is 64 MB: for large grids, keep only the current view.
  if (current.result.n >= 128) current.images = {};
  const { n, levels, codes } = current.result;
  const { cols, rows } = current.layout;
  const width = cols * n, height = rows * n;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const px = new Uint32Array(img.data.buffer);
  const fgPx = current.fgs.map((f) => hexToPixel(f.hex));
  const wLevelPx = WCAG_LEVELS.map((l) => hexToPixel(l.color));
  const aLevelPx = APCA_LEVELS.map((l) => hexToPixel(l.color));
  const agree = hexToPixel(AGREE), disagree = hexToPixel(DISAGREE);

  let i = 0;
  for (let r = 0; r < n; r++) {
    const ox = (r % cols) * n, oy = Math.floor(r / cols) * n;
    for (let g = 0; g < n; g++) {
      let p = (oy + g) * width + ox;
      for (let b = 0; b < n; b++, i++, p++) {
        const c = codes[i];
        switch (view) {
          case 'bg': px[p] = (0xff << 24 | levels[b] << 16 | levels[g] << 8 | levels[r]) >>> 0; break;
          case 'wcag-best': px[p] = fgPx[c & 15]; break;
          case 'apca-best': px[p] = fgPx[(c >> 8) & 15]; break;
          case 'wcag-level': px[p] = wLevelPx[(c >> 4) & 15]; break;
          case 'apca-level': px[p] = aLevelPx[(c >> 12) & 15]; break;
          default: px[p] = (c & 15) === ((c >> 8) & 15) ? agree : disagree;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return (current.images[view] = canvas);
}

// Geometry of the drawn slices, in CSS pixels.
function geometry() {
  const { n, cols, rows } = current.layout;
  const width = ui.wrap.clientWidth;
  const titleH = 18;
  if (state.slice >= 0) {
    const cell = width / n;
    return { cell, titleH, gap: 0, width, height: titleH + n * cell, slices: [{ r: state.slice, x: 0, y: titleH }] };
  }
  const gap = n <= 16 ? 10 : 6;
  const cell = (width - gap * (cols - 1)) / (cols * n);
  const size = n * cell;
  const slices = [];
  for (let r = 0; r < n; r++) {
    slices.push({ r, x: (r % cols) * (size + gap), y: Math.floor(r / cols) * (size + gap + titleH) + titleH });
  }
  return { cell, titleH, gap, width, height: rows * (size + titleH) + (rows - 1) * gap, slices };
}

function draw() {
  if (!current) return;
  const geo = (current.geo = geometry());
  const { n, levels } = current.result;
  const { cols } = current.layout;
  const dpr = window.devicePixelRatio || 1;
  const canvas = ui.canvas;
  canvas.width = Math.round(geo.width * dpr);
  canvas.height = Math.round(geo.height * dpr);
  canvas.style.height = geo.height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, geo.width, geo.height);
  ctx.imageSmoothingEnabled = geo.cell * dpr < 1;

  const img = nativeImage(state.view);
  const size = n * geo.cell;
  ctx.font = '12px Arial, Helvetica, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const s of geo.slices) {
    const sx = (s.r % cols) * n, sy = Math.floor(s.r / cols) * n;
    ctx.drawImage(img, sx, sy, n, n, s.x, s.y, size, size);
    ctx.fillStyle = '#004e98';
    ctx.fillText(`R ${levels[s.r]}`, s.x, s.y - 5);
  }
  if (state.view === 'bg' && geo.cell >= 44) drawLabels(ctx, geo);

  ui.back.hidden = state.slice < 0;
  ui.caption.textContent = state.slice >= 0
    ? `Red = ${levels[state.slice]}. Rows: green from 0 to ${levels[n - 1]}, columns: blue from 0 to ${levels[n - 1]}.`
    : `${n} squares, one per red value. In each square, rows are green and columns are blue. Click a square to zoom in, or use the keyboard (arrows, Page Up / Page Down, Enter).`;
}

function drawLabels(ctx, geo) {
  const { n, levels, codes } = current.result;
  const c = geo.cell;
  const fontSize = Math.max(8, Math.min(15, c / 6));
  const long = c >= 120;
  ctx.textAlign = 'center';
  ctx.font = `${fontSize}px Arial, Helvetica, sans-serif`;
  for (const s of geo.slices) {
    for (let g = 0; g < n; g++) {
      for (let b = 0; b < n; b++) {
        const rgb = [levels[s.r], levels[g], levels[b]];
        const code = codes[(s.r * n + g) * n + b];
        const d = details(rgb, code);
        const cx = s.x + (b + 0.5) * c, cy = s.y + (g + 0.5) * c;
        ctx.fillStyle = d.wcag.fg.hex;
        ctx.fillText(rgbToHex(rgb), cx, cy - fontSize * 0.6);
        ctx.fillText(`${long ? 'WCAG ' : ''}${d.wcag.ratio.toFixed(2)} ${WCAG_LEVELS[d.wcag.level].key}`, cx, cy + fontSize * 0.6);
        ctx.fillStyle = d.apca.fg.hex;
        ctx.fillText(`${long ? 'APCA ' : ''}Lc ${d.apca.lc.toFixed(1)}`, cx, cy + fontSize * 1.8);
      }
    }
  }
}

// Exact values for one background, using the best foregrounds found by the worker.
function details(rgb, code) {
  const wFg = current.fgs[code & 15], aFg = current.fgs[(code >> 8) & 15];
  return {
    L: wcagLuminance(rgb),
    Y: apcaY(rgb),
    wcag: { fg: wFg, ratio: wcagRatio(wcagLuminance(rgb), wcagLuminance(wFg.rgb)), level: (code >> 4) & 15 },
    apca: { fg: aFg, lc: Math.abs(apcaContrast(apcaY(aFg.rgb), apcaY(rgb))), level: (code >> 12) & 15 },
  };
}

/* ------------------------------------------------------ Hover & zoom */

function cellAt(event) {
  if (!current?.geo) return null;
  const rect = ui.canvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  const { cell } = current.geo;
  const size = current.result.n * cell;
  for (const s of current.geo.slices) {
    if (x >= s.x && x < s.x + size && y >= s.y && y < s.y + size) {
      const b = Math.floor((x - s.x) / cell), g = Math.floor((y - s.y) / cell);
      return { slice: s, r: s.r, g, b, x, y };
    }
  }
  return null;
}

function onMove(event) {
  const hit = cellAt(event);
  if (!hit) { hideHover(); return; }
  showCell(hit.slice, hit.g, hit.b, hit.x, hit.y);
}

// Highlights one cell and shows its details next to (x, y), in canvas CSS pixels.
// Returns the same details as plain text, for screen readers.
function showCell(slice, g, b, x, y) {
  const { n, levels, codes } = current.result;
  const { cell } = current.geo;
  const rgb = [levels[slice.r], levels[g], levels[b]];
  const d = details(rgb, codes[(slice.r * n + g) * n + b]);
  const hex = rgbToHex(rgb);

  const box = ui.hover.style;
  box.display = 'block';
  box.left = slice.x + b * cell + 'px';
  box.top = slice.y + g * cell + 'px';
  box.width = box.height = Math.max(cell, 3) + 'px';

  ui.tooltip.innerHTML = `
    <div class="tt-sample" style="background:${hex}">
      <span style="color:${d.wcag.fg.hex}">WCAG</span>
      <span style="color:${d.apca.fg.hex}">APCA</span>
    </div>
    <strong>${hex}</strong> <span class="muted">rgb(${rgb.join(', ')})</span>
    <dl>
      <dt>WCAG 2.2</dt><dd>${d.wcag.fg.name} text · ${d.wcag.ratio.toFixed(2)}:1 · ${WCAG_LEVELS[d.wcag.level].key}<br><span class="muted">L = ${d.L.toFixed(4)}</span></dd>
      <dt>APCA</dt><dd>${d.apca.fg.name} text · Lc ${d.apca.lc.toFixed(1)} · ${APCA_LEVELS[d.apca.level].key}<br><span class="muted">Y = ${d.Y.toFixed(4)}</span></dd>
    </dl>
    ${d.wcag.fg !== d.apca.fg ? '<p class="tt-diff">The two models disagree</p>' : ''}
    ${state.slice < 0 ? '<p class="muted">Click (or press Enter) to zoom on this square</p>' : ''}`;
  const tt = ui.tooltip.style;
  tt.display = 'block';
  const wrapW = ui.wrap.clientWidth;
  const left = x + 16 + 260 > wrapW ? x - 16 - 260 : x + 16;
  tt.left = Math.max(0, left) + 'px';
  tt.top = y + 16 + 'px';

  return `${hex}, rgb ${rgb.join(', ')}. WCAG 2.2: ${d.wcag.fg.name} text, ${d.wcag.ratio.toFixed(2)} to 1, ${WCAG_LEVELS[d.wcag.level].key}. ` +
    `APCA: ${d.apca.fg.name} text, Lc ${d.apca.lc.toFixed(1)}, ${APCA_LEVELS[d.apca.level].key}.` +
    (d.wcag.fg !== d.apca.fg ? ' The two models disagree.' : '');
}

// Keyboard: arrows move in a square, Page Up / Page Down change the red value,
// Enter zooms on the square, Escape goes back to all squares.
function showCursor() {
  if (!current?.geo || !cursor) return;
  const slice = current.geo.slices.find((s) => s.r === cursor.r);
  if (!slice) return;
  const { cell } = current.geo;
  ui.cellInfo.textContent = showCell(slice, cursor.g, cursor.b, slice.x + (cursor.b + 0.5) * cell, slice.y + (cursor.g + 0.5) * cell);
  ui.hover.scrollIntoView({ block: 'nearest' });
}

function onKey(event) {
  if (!current) return;
  const n = current.result.n;
  if (!cursor || cursor.r >= n || cursor.g >= n || cursor.b >= n) cursor = { r: Math.max(state.slice, 0), g: 0, b: 0 };
  const moves = { ArrowLeft: [0, 0, -1], ArrowRight: [0, 0, 1], ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0], PageUp: [-1, 0, 0], PageDown: [1, 0, 0] };
  const clamp = (v) => Math.min(n - 1, Math.max(0, v));
  if (moves[event.key]) {
    const [dr, dg, db] = moves[event.key];
    cursor = { r: clamp(cursor.r + dr), g: clamp(cursor.g + dg), b: clamp(cursor.b + db) };
    if (state.slice >= 0 && cursor.r !== state.slice) setSlice(cursor.r);
  } else if (event.key === 'Enter' && state.slice < 0) {
    setSlice(cursor.r);
  } else {
    return;
  }
  event.preventDefault();
  showCursor();
}

function hideHover() {
  ui.hover.style.display = 'none';
  ui.tooltip.style.display = 'none';
}

function setSlice(r) {
  state.slice = r;
  ui.slice.value = String(r);
  if (r >= 0 && cursor) cursor.r = r;
  writeUrl();
  hideHover();
  draw();
}

/* ------------------------------------------------------------- Report */

function rangeBar(min, max, lo, hi) {
  const a = ((min - lo) / (hi - lo)) * 100, b = ((max - lo) / (hi - lo)) * 100;
  return `<div class="range" role="img" aria-label="from ${min.toFixed(2)} to ${max.toFixed(2)}">
    <span>${lo}</span><div class="range-track"><div class="range-fill" style="left:${a}%;width:${b - a}%"></div></div><span>${hi}</span></div>`;
}

function distribution(items, total) {
  const shown = items.filter((it) => it.count > 0);
  const bar = shown.map((it) => `<span style="flex:${it.count};background:${it.color}" title="${it.label}: ${pct(it.count, total)}"></span>`).join('');
  const list = items.map((it) => `<li class="${it.count ? '' : 'muted'}"><span class="swatch" style="background:${it.color}"></span>${it.label}<span class="num">${fmt.format(it.count)} <small>(${pct(it.count, total)})</small></span></li>`).join('');
  return `<div class="stack">${bar}</div><ul class="dist">${list}</ul>`;
}

function renderStats() {
  const { stats, total } = current.result;
  const fgs = current.fgs;
  const bestItems = (counts) => fgs.map((f, i) => ({ color: f.hex, label: f.name, count: counts[i] }));

  ui.wcag.innerHTML = `
    <h3>WCAG 2.2 <small>contrast ratio</small></h3>
    ${rangeBar(stats.wcag.min, stats.wcag.max, 1, 21)}
    <p class="text-center">Best ratio from <strong>${stats.wcag.min.toFixed(2)}</strong> to <strong>${stats.wcag.max.toFixed(2)}</strong></p>
    <h4>Compliance</h4>
    ${distribution(WCAG_LEVELS.map((l, i) => ({ color: l.color, label: l.label, count: stats.wcag.levels[i] })), total)}
    <h4>Best text colour</h4>
    ${distribution(bestItems(stats.wcag.best), total)}`;

  ui.apca.innerHTML = `
    <h3>APCA <small>${APCA.version}</small></h3>
    ${rangeBar(stats.apca.min, stats.apca.max, 0, 108)}
    <p class="text-center">Best |Lc| from <strong>${stats.apca.min.toFixed(1)}</strong> to <strong>${stats.apca.max.toFixed(1)}</strong></p>
    <h4>Conformance (Bronze, simple mode)</h4>
    ${distribution(APCA_LEVELS.map((l, i) => ({ color: l.color, label: l.label, count: stats.apca.levels[i] })), total)}
    <h4>Best text colour</h4>
    ${distribution(bestItems(stats.apca.best), total)}`;

  const { same, different } = stats.agreement;
  ui.agreement.innerHTML = `WCAG 2.2 and APCA pick the <strong>same</strong> text colour for ${fmt.format(same)} backgrounds (${pct(same, total)})
    and a <strong>different</strong> one for ${fmt.format(different)} (${pct(different, total)}).
    <a href="#" data-view="diff">Show where they disagree</a>.`;
  ui.timing.textContent = `${fmt.format(total)} of 16,777,216 colours computed in ${Math.round(stats.ms)} ms (in a Web Worker).`;
}

function renderLegend() {
  const items = VIEWS[state.view].legend(current ? current.fgs : foregrounds(state.set));
  ui.legend.innerHTML = items.map(([color, label]) => `<li><span class="swatch" style="background:${color}"></span>${label}</li>`).join('');
}

function renderPreview() {
  ui.preview.innerHTML = foregrounds(state.set)
    .map((f) => `<span title="${f.name} ${f.hex}" style="background:${f.hex}"></span>`).join('');
}

function renderSliceOptions() {
  const { n, levels } = current.result;
  ui.slice.innerHTML = '<option value="-1">All squares</option>' +
    Array.from({ length: n }, (_, r) => `<option value="${r}">Red = ${levels[r]}</option>`).join('');
  if (!Number.isInteger(state.slice) || state.slice >= n) state.slice = -1;
  ui.slice.value = String(state.slice);
  writeUrl();
}

/* -------------------------------------------------------- Tipping point */

const SVG_NS = 'http://www.w3.org/2000/svg';

function extremes(fgs, lum) {
  let d = 0, l = 0;
  fgs.forEach((f, i) => {
    if (lum(f.rgb) < lum(fgs[d].rgb)) d = i;
    if (lum(f.rgb) > lum(fgs[l].rgb)) l = i;
  });
  return { dark: fgs[d], light: fgs[l] };
}

// Largest grey level that still takes the light text, for a given tipping value.
function greyThreshold(lum, tip) {
  let g = 0;
  while (g < 255 && lum([g + 1, g + 1, g + 1]) < tip) g++;
  return g;
}

function chart({ title, xLabel, yMax, yScale, curves, refs, tip, probe }) {
  const W = 480, H = 270, m = { l: 44, r: 12, t: 28, b: 36 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const X = (x) => m.l + x * pw;
  const Y = (v) => m.t + ph - yScale(v) * ph;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}" xmlns="${SVG_NS}">
    <text x="${m.l}" y="16" class="chart-title">${title}</text>
    <rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" class="chart-bg"/>`;
  for (const r of refs) {
    s += `<line x1="${X(0)}" x2="${X(1)}" y1="${Y(r.v)}" y2="${Y(r.v)}" class="chart-ref"/>
      <text x="${m.l - 4}" y="${Y(r.v) + 4}" text-anchor="end" class="chart-tick">${r.label}</text>`;
  }
  for (let t = 0; t <= 1.0001; t += 0.25) {
    s += `<text x="${X(t)}" y="${H - m.b + 14}" text-anchor="middle" class="chart-tick">${t}</text>`;
  }
  s += `<text x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle" class="chart-tick">${xLabel}</text>`;
  for (const c of curves) {
    const pts = [];
    for (let i = 0; i <= 300; i++) { const x = i / 300; pts.push(`${X(x).toFixed(1)},${Y(Math.min(c.f(x), yMax)).toFixed(1)}`); }
    s += `<polyline points="${pts.join(' ')}" class="chart-curve" style="stroke:${c.color}"/>
      <text x="${X(c.labelX)}" y="${Y(Math.min(c.f(c.labelX), yMax)) - 6}" class="chart-label" style="fill:${c.color}" text-anchor="middle">${c.label}</text>`;
  }
  s += `<line x1="${X(tip.x)}" x2="${X(tip.x)}" y1="${m.t}" y2="${m.t + ph}" class="chart-tip"/>
    <circle cx="${X(tip.x)}" cy="${Y(tip.v)}" r="4" class="chart-tip-dot"/>
    <text x="${X(tip.x) + 6}" y="${m.t + 12}" class="chart-tip-label">${tip.label}</text>`;
  if (probe) {
    s += `<line x1="${X(probe.x)}" x2="${X(probe.x)}" y1="${m.t}" y2="${m.t + ph}" class="chart-probe"/>
      <circle cx="${X(probe.x)}" cy="${Y(Math.min(probe.v, yMax))}" r="6" style="fill:${probe.hex}" class="chart-probe-dot"/>`;
  }
  return s + '</svg>';
}

function renderTipping() {
  const fgs = foregrounds(state.set);
  const probeRgb = hexToRgb(ui.probe.value);

  // WCAG 2.2
  const w = extremes(fgs, wcagLuminance);
  const lD = wcagLuminance(w.dark.rgb), lL = wcagLuminance(w.light.rgb);
  const wt = wcagTipping(lD, lL);
  const logS = (v) => Math.log(v) / Math.log(21);
  const pL = wcagLuminance(probeRgb);
  const pW = Math.max(wcagRatio(pL, lD), wcagRatio(pL, lL));

  // APCA
  const a = extremes(fgs, apcaY);
  const yD = apcaY(a.dark.rgb), yL = apcaY(a.light.rgb);
  const at = apcaTipping(yD, yL);
  const lcD = (y) => Math.abs(apcaContrast(yD, y)), lcL = (y) => Math.abs(apcaContrast(yL, y));
  const pY = apcaY(probeRgb);
  const pA = Math.max(lcD(pY), lcL(pY));

  const outline = (hex) => (wcagLuminance(hexToRgb(hex)) > 0.8 ? '#8a99ad' : hex);
  ui.tipping.innerHTML = chart({
    title: 'WCAG 2.2: contrast ratio (log scale)', xLabel: 'background relative luminance L', yMax: 21, yScale: logS,
    curves: [
      { f: (x) => wcagRatio(x, lD), color: outline(w.dark.hex), label: `${w.dark.name} text`, labelX: 0.85 },
      { f: (x) => wcagRatio(x, lL), color: outline(w.light.hex), label: `${w.light.name} text`, labelX: 0.08 },
    ],
    refs: [{ v: 1, label: '1' }, { v: 3, label: '3' }, { v: 4.5, label: '4.5' }, { v: 7, label: '7' }, { v: 21, label: '21' }],
    tip: { x: wt.l, v: wt.ratio, label: `L* = ${wt.l.toFixed(4)}, ${wt.ratio.toFixed(2)}:1` },
    probe: { x: pL, v: pW, hex: ui.probe.value },
  }) + chart({
    title: `APCA: |Lc| (${APCA.version})`, xLabel: 'background APCA luminance Y', yMax: 110, yScale: (v) => v / 110,
    curves: [
      { f: lcD, color: outline(a.dark.hex), label: `${a.dark.name} text`, labelX: 0.85 },
      { f: lcL, color: outline(a.light.hex), label: `${a.light.name} text`, labelX: 0.1 },
    ],
    refs: [0, 15, 30, 45, 60, 75, 90].map((v) => ({ v, label: String(v) })),
    tip: { x: at.y, v: at.lc, label: `Y* = ${at.y.toFixed(4)}, Lc ${at.lc.toFixed(1)}` },
    probe: { x: pY, v: pA, hex: ui.probe.value },
  });

  const gW = greyThreshold(wcagLuminance, wt.l), gA = greyThreshold(apcaY, at.y);
  const grey = (g) => rgbToHex([g, g, g]);
  ui.tippingSummary.innerHTML = `
    <li><strong>WCAG 2.2</strong>: ${w.light.name} text below <var>L*</var> = √((${lD.toFixed(4)} + 0.05)(${lL.toFixed(4)} + 0.05)) − 0.05 = <strong>${wt.l.toFixed(4)}</strong>, ${w.dark.name} text above.
      The worst case is exactly at the switch: <strong>${wt.ratio.toFixed(4)}:1</strong>. On greys, the switch is between
      <code>${grey(gW)}</code> and <code>${grey(gW + 1)}</code>.</li>
    <li><strong>APCA</strong>: ${a.light.name} text below <var>Y*</var> = <strong>${at.y.toFixed(4)}</strong>, ${a.dark.name} text above (found numerically).
      The worst case is <strong>Lc ${at.lc.toFixed(1)}</strong>. On greys, the switch is between
      <code>${grey(gA)}</code> and <code>${grey(gA + 1)}</code>.</li>`;

  const wBest = wcagRatio(pL, lD) > wcagRatio(pL, lL) ? w.dark : w.light;
  const aBest = lcD(pY) > lcL(pY) ? a.dark : a.light;
  ui.probeOut.innerHTML = `<span class="probe-sample" style="background:${ui.probe.value}">
      <span style="color:${wBest.hex}">WCAG</span> <span style="color:${aBest.hex}">APCA</span></span>
    L = ${pL.toFixed(4)} → ${wBest.name} text, ${pW.toFixed(2)}:1 ·
    Y = ${pY.toFixed(4)} → ${aBest.name} text, Lc ${pA.toFixed(1)}`;
}

/* ------------------------------------------------------------ Wiring */

async function update() {
  writeUrl();
  renderPreview();
  renderTipping();
  const key = keyOf();
  if (current?.key === key) { cancelRunning(); setStatus(''); renderLegend(); draw(); return; }
  setStatus('Computing…');
  try {
    const result = await compute(state.set, state.step);
    if (key !== keyOf()) return; // the settings changed while computing
    cursor = null;
    current = { key, fgs: foregrounds(state.set), result, layout: layoutFor(result.n), images: {} };
    renderSliceOptions();
    renderStats();
    renderLegend();
    draw();
    setStatus('');
  } catch (e) {
    if (e.message !== 'cancelled') { setStatus('Error: ' + e.message); console.error(e); }
  }
}

ui.set.addEventListener('change', () => { state.set = ui.set.value; update(); });
ui.step.addEventListener('change', () => { state.step = +ui.step.value; state.slice = -1; update(); });
ui.view.addEventListener('change', () => { state.view = ui.view.value; writeUrl(); renderLegend(); draw(); });
ui.slice.addEventListener('change', () => setSlice(+ui.slice.value));
ui.back.addEventListener('click', () => setSlice(-1));
ui.canvas.addEventListener('mousemove', onMove);
ui.canvas.addEventListener('mouseleave', hideHover);
ui.canvas.addEventListener('keydown', onKey);
ui.canvas.addEventListener('focus', () => { if (current) { cursor ??= { r: Math.max(state.slice, 0), g: 0, b: 0 }; showCursor(); } });
ui.canvas.addEventListener('blur', hideHover);
ui.canvas.addEventListener('click', (e) => { const hit = cellAt(e); if (hit && state.slice < 0) setSlice(hit.r); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.slice >= 0) setSlice(-1); });
ui.probe.addEventListener('input', renderTipping);
document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-view]');
  if (!link) return;
  e.preventDefault();
  state.view = ui.view.value = link.dataset.view;
  writeUrl(); renderLegend(); draw();
  ui.wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
let resizeTimer;
const redraw = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(draw, 100); };
new ResizeObserver(redraw).observe(ui.wrap);
// Moving the window to a screen with another pixel density does not resize it: watch the density too.
(function watchDpr() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { redraw(); watchDpr(); }, { once: true });
})();

readUrl();
update();
