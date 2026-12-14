// The ring of risks around the room: the threat map's figure, borrowed from concept C
// (guide/concepts/c/js/ring.js) and changed where the scoring sheet faulted it.
//
//   const ring = createRing(host, { risks, parts, agent, initial, maxHeight, onShow, label });
//   ring.commit(id)      pick a risk (as a click would)
//   ring.rebuild()       draw again, e.g. when the space for it changes
//
// The room is drawn end-on: the agent in the middle and one band for each layer around it, layer 1
// nearest the agent. The risks stand on a ring around the room. A thin dotted line runs from every
// risk to the agent at all times: nothing on this figure is sealed. The risk being read is drawn
// as a ribbon that narrows inside each band that answers it, and only there, and always reaches
// the agent: no verdict on this map is "the room stops it".
//
// What changed from concept C:
//   - The layer names are not set inside the bands, where they had to be 9 to 12px. They are a
//     legend above the ring, 14px or more, and a leader line runs from each name into its band.
//     The names of the layers that answer the risk being read are inked with their bands.
//   - No monospaced text and no pale grey: every word is in the body face, in ink.
//   - The ribbon's end is never narrower than END_MIN, so the line visibly reaches the agent.
//   - The marks sit a little low on the ring, which leaves the top clear for the leaders.
//
// One SVG unit is one CSS pixel. Everything is worked out from the data: the number of bands
// from `parts`, the marks from `risks`, the narrowing from each risk's `layers` and `verdict`.
// The layout is worked out again whenever the host's width changes, and once the fonts arrive.

import { esc, pad2 } from './markup.js';

const NS = 'http://www.w3.org/2000/svg';
const K = 0.6; // corner radius of the outermost band, as a share of its half-size
const END_MIN = 2.4; // the narrowest the ribbon gets, where it meets the agent
const ROW = 26; // height of one row of the legend
const LEAD_ROOM = 34; // the strip between the legend and the ring where the leaders turn
let serial = 0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const f1 = (v) => v.toFixed(1);
function svg(name, attrs, parent) {
  const el = document.createElementNS(NS, name);
  if (attrs) for (const key in attrs) el.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(el);
  return el;
}

// The bands are true offsets of one another, as walls built around walls are: the outermost has
// the roundest corners and each band inside it has a corner smaller by the distance between them.
const corner = (hs, HS) => Math.max(HS * 0.06, K * HS - (HS - hs));

function square(cx, cy, hs, HS) {
  const c = corner(hs, HS);
  return `M${f1(cx - hs + c)},${f1(cy - hs)}H${f1(cx + hs - c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx + hs)},${f1(cy - hs + c)}V${f1(cy + hs - c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx + hs - c)},${f1(cy + hs)}H${f1(cx - hs + c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx - hs)},${f1(cy + hs - c)}V${f1(cy - hs + c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx - hs + c)},${f1(cy - hs)}Z`;
}
// How far from the centre the edge of a band lies, along the direction (ux, uy).
export function reach(hs, ux, uy, HS) {
  const c = corner(hs, HS);
  const ax = Math.abs(ux);
  const ay = Math.abs(uy);
  const inside = (d) => {
    const x = ax * d;
    const y = ay * d;
    if (x > hs || y > hs) return false;
    const qx = x - (hs - c);
    const qy = y - (hs - c);
    return qx > 0 && qy > 0 ? qx * qx + qy * qy <= c * c : true;
  };
  let lo = 0;
  let hi = hs * 1.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}
// The height of a band's upper edge above the centre, at a sideways distance dx from it.
function topAt(hs, dx, HS) {
  const c = corner(hs, HS);
  const x = Math.abs(dx);
  if (x <= hs - c) return hs;
  const q = x - (hs - c);
  return hs - c + Math.sqrt(Math.max(0, c * c - q * q));
}

export function createRing(host, opts) {
  const risks = opts.risks;
  const parts = opts.parts;
  const N = parts.length;
  const uid = ++serial;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const st = { committed: opts.initial || risks[0].id, shown: null, W: 0, raf: 0, relayout: 0, dead: false };
  let L = null;
  let E = null;

  host.classList.add('rg');
  const fig = document.createElement('div');
  fig.className = 'rg-fig';
  host.appendChild(fig);

  const riskById = (id) => risks.find((r) => r.id === id) || risks[0];
  const numOf = (r) => pad2(risks.indexOf(r) + 1);

  // The legend: one name per layer, measured in the page's own font. The names keep the order of
  // the layers from left to right, in as few staggered rows as fit the width (one, two or three).
  // A leader drops from each name, clear of every name in the rows below it, and then runs
  // straight to a point inside its band; since names and points share one order, no two leaders
  // cross.
  function legend(W) {
    const keys = parts.map((p) => {
      const k = document.createElement('span');
      k.className = 'rg-key';
      k.dataset.part = p.id;
      k.innerHTML = `<b class="rg-key-n">${p.n}</b>${esc(p.name)}`;
      return k;
    });
    const box = document.createElement('div');
    box.className = 'rg-keys';
    box.append(...keys);
    fig.appendChild(box);
    const w = keys.map((k) => Math.ceil(k.getBoundingClientRect().width));
    let best = null;
    for (let rows = 1; rows <= 3 && !best; rows++) {
      const row = (k) => k % rows;
      const x = [];
      for (let k = 0; k < N; k++) {
        let lo = w[k] / 2;
        for (let j = 0; j < k; j++) {
          if (row(j) === row(k)) lo = Math.max(lo, x[j] + w[j] / 2 + 10 + w[k] / 2); // side by side in one row
          else if (row(j) < row(k)) lo = Math.max(lo, x[j] + 5 + w[k] / 2); // j's leader passes left of k
          else lo = Math.max(lo, x[j] + w[j] / 2 + 5); // k's leader passes right of j
        }
        x.push(lo);
      }
      const extent = x[N - 1] + w[N - 1] / 2;
      if (extent <= W || rows === 3) best = { rows, x, extent };
    }
    // spread what room is left evenly between the names (every gap only grows)
    const spare = Math.max(0, W - best.extent);
    const xs = best.x.map((v, k) => v + (spare * k) / Math.max(1, N - 1));
    return { box, keys, widths: w, xs, rows: best.rows, h: best.rows * ROW };
  }

  function layout(W, lg) {
    const narrow = W < 560;
    const badge = narrow ? 34 : 32;
    const labelW = narrow ? 0 : clamp(W * 0.2, 118, 156);
    const maxH = (opts.maxHeight && opts.maxHeight()) || 640;
    const top = lg.h + 14 + LEAD_ROOM;
    let R = narrow ? (W - badge - 6) / 2 : (W - 2 * (labelW + badge / 2 + 10)) / 2;
    R = clamp(Math.min(R, (maxH - top - 10) / 2), 96, 300);
    const cx = W / 2;
    const cy = top + R;
    const nL = Math.ceil(risks.length / 2);
    const marks = risks.map((r, i) => {
      const left = i < nL;
      const m = left ? nL : risks.length - nL;
      const j = left ? i : i - nL;
      // 88 degrees of ring on each side, centred 8 degrees below the middle
      const deg = (m > 1 ? (j - (m - 1) / 2) * (88 / (m - 1)) : 0) + 8;
      const phi = (deg * Math.PI) / 180;
      const ux = (left ? -1 : 1) * Math.cos(phi);
      const uy = Math.sin(phi);
      return { id: r.id, left, ux, uy, x: cx + ux * R, y: cy + uy * R };
    });
    // The room is as large as it can be while every mark still stands clear of it.
    let lo = 20;
    let hi = R;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (marks.every((m) => reach(mid, m.ux, m.uy, mid) <= R - badge / 2 - 10)) lo = mid;
      else hi = mid;
    }
    const hs = lo;
    const a = Math.max(hs * 0.3, 28);
    const t = (hs - a) / N;
    const bottom = Math.max(cy + R + 6, ...marks.map((m) => m.y + badge / 2 + 4));
    return { W, H: Math.ceil(bottom), narrow, badge, labelW, R, cx, cy, hs, a, t, marks, top, w0: clamp(R * 0.05, 7, 12) };
  }

  function build() {
    if (st.dead) return;
    const W = Math.round(host.clientWidth);
    if (W < 200) return;
    st.W = W;
    fig.replaceChildren();
    const lg = legend(W);
    L = layout(W, lg);
    fig.style.height = L.H + 'px';
    const root = svg('svg', { class: 'rg-svg', viewBox: `0 0 ${L.W} ${L.H}`, width: L.W, height: L.H, 'aria-hidden': 'true', focusable: 'false' }, fig);
    fig.insertBefore(root, lg.box);
    const e = { root, bands: [], keys: new Map(), leads: new Map(), rays: new Map(), marks: new Map() };

    svg('circle', { class: 'rg-ring', cx: f1(L.cx), cy: f1(L.cy), r: f1(L.R) }, root);
    const room = svg('g', { class: 'rg-room' }, root);
    const hsOf = (i) => L.a + i * L.t; // the outer edge of band i (0 is the agent)
    for (let i = N; i >= 1; i--) {
      const u = N > 1 ? (i - 1) / (N - 1) : 0;
      e.bands[i] = svg('path', { class: 'rg-band', d: square(L.cx, L.cy, hsOf(i), L.hs), 'data-part': parts[i - 1].id, style: `--pt:${(24 * Math.pow(1 - u, 1.15)).toFixed(1)}%` }, room);
    }
    e.agent = svg('path', { class: 'rg-agent', d: square(L.cx, L.cy, L.a, L.hs) }, room);
    const words = String(opts.agent || 'The agent').split(/\s+/);
    const afs = clamp(L.a * 0.36, 14, 16);
    words.forEach((w, k) => {
      const tx = svg('text', { class: 'rg-agent-t', x: f1(L.cx), y: f1(L.cy + (k - (words.length - 1) / 2) * afs * 1.1 + afs * 0.35), 'text-anchor': 'middle', 'font-size': f1(afs) }, room);
      tx.textContent = w;
    });

    // The legend's leaders. Each drops from its name, turns along a level of its own in the strip
    // between the names and the ring, and drops again into its band, so it never crosses a risk
    // or its name. Points inside the bands run left to right in the order of the names, and a
    // leader that has further to go sideways turns lower, so no two leaders cross.
    const leads = svg('g', { class: 'rg-leads' }, root);
    const span = [-0.55 * L.a, 0.55 * hsOf(N - 1)];
    const pxs = parts.map((p, k) => L.cx + span[0] + ((span[1] - span[0]) * k) / Math.max(1, N - 1));
    const toRight = parts.map((p, k) => pxs[k] - lg.xs[k] > 1);
    const toLeft = parts.map((p, k) => lg.xs[k] - pxs[k] > 1);
    const level = parts.map(() => 0);
    let nR = 0;
    parts.forEach((p, k) => toRight[k] && nR++);
    let seen = 0;
    parts.forEach((p, k) => {
      if (toRight[k]) level[k] = nR - 1 - seen++; // the leftmost has furthest to go
    });
    let nL = 0;
    for (let k = 0; k < N; k++) if (toLeft[k]) level[k] = nL++; // the rightmost has furthest to go
    const deepest = Math.max(1, nR, nL);
    const step = Math.min(7, (LEAD_ROOM - 4) / deepest);
    parts.forEach((p, k) => {
      const i = k + 1;
      const row = k % lg.rows;
      const kx = lg.xs[k];
      const key = lg.keys[k];
      key.style.left = f1(kx - lg.widths[k] / 2) + 'px';
      key.style.top = f1(row * ROW) + 'px';
      const px = pxs[k];
      const dx = px - L.cx;
      const py = L.cy - (topAt(hsOf(i), dx, L.hs) + topAt(hsOf(i - 1), dx, L.hs)) / 2;
      const y0 = row * ROW + ROW - 3;
      const knee = lg.h + 8 + level[k] * step;
      const d = toRight[k] || toLeft[k] ? `M${f1(kx)},${f1(y0)}V${f1(knee)}H${f1(px)}V${f1(py)}` : `M${f1(kx)},${f1(y0)}V${f1(py)}`;
      const ln = svg('path', { class: 'rg-lead', 'data-part': p.id, d }, leads);
      svg('circle', { class: 'rg-lead-dot', 'data-part': p.id, cx: f1(px), cy: f1(py), r: 2.6 }, leads);
      e.keys.set(p.id, key);
      e.leads.set(p.id, ln);
    });

    // Drawn over the bands: every risk's line reaches the agent, whichever one is being read.
    const rays = svg('g', { class: 'rg-rays' }, root);
    for (const m of L.marks) {
      const d0 = reach(L.a, m.ux, m.uy, L.hs);
      e.rays.set(m.id, svg('line', { class: 'rg-ray', x1: f1(m.x - m.ux * (L.badge / 2 + 3)), y1: f1(m.y - m.uy * (L.badge / 2 + 3)), x2: f1(L.cx + m.ux * d0), y2: f1(L.cy + m.uy * d0) }, rays));
    }
    e.ribbon = svg('polygon', { class: 'rg-ribbon' }, root);
    e.halo = svg('circle', { class: 'rg-halo', r: 0 }, root);
    e.dot = svg('circle', { class: 'rg-dot', r: 0 }, root);

    const box = document.createElement('div');
    box.className = 'rg-marks';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', opts.label || 'The risks');
    fig.appendChild(box);
    risks.forEach((r, i) => {
      const m = L.marks[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rg-mark ' + (m.left ? 'is-left' : 'is-right');
      b.dataset.risk = r.id;
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', `Risk ${i + 1} of ${risks.length}: ${r.short || r.title}`);
      b.innerHTML = `<span class="rg-n" aria-hidden="true">${numOf(r)}</span>${L.narrow ? '' : `<span class="rg-t" aria-hidden="true">${esc(r.short || r.title)}</span>`}`;
      b.style.top = f1(m.y) + 'px';
      if (m.left) {
        b.style.right = f1(L.W - m.x - L.badge / 2) + 'px';
        b.style.maxWidth = f1(m.x + L.badge / 2) + 'px';
      } else {
        b.style.left = f1(m.x - L.badge / 2) + 'px';
        b.style.maxWidth = f1(L.W - m.x + L.badge / 2) + 'px';
      }
      b.style.setProperty('--badge', L.badge + 'px');
      b.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && show(r.id, true));
      b.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && st.shown !== st.committed && show(st.committed, false));
      b.addEventListener('click', () => commit(r.id));
      b.addEventListener('focus', () => commit(r.id));
      b.addEventListener('keydown', (ev) => {
        let j = i;
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') j = (i + 1) % risks.length;
        else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') j = (i - 1 + risks.length) % risks.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = risks.length - 1;
        else return;
        ev.preventDefault();
        commit(risks[j].id, true);
      });
      box.appendChild(b);
      e.marks.set(r.id, b);
    });
    host.classList.toggle('rg--narrow', L.narrow);
    host.dataset.rows = String(lg.rows);
    E = e;
    const id = st.shown || st.committed;
    st.shown = null;
    show(id, false, true);
  }

  // The ribbon's width as it crosses each band, outermost first: it narrows only inside a band
  // that answers the risk. Returned for the drawing and written on the figure for the self-test.
  function widths(risk) {
    const answers = new Set(risk.layers || []);
    const k = parts.filter((p) => answers.has(p.id)).length;
    const end = Math.max(END_MIN, risk.verdict === 'limits' ? L.w0 * 0.28 : risk.verdict === 'not-its-job' ? L.w0 * 0.86 : 0);
    const drop = k ? (L.w0 - end) / k : 0;
    let w = L.w0;
    const out = [];
    for (let i = N; i >= 1; i--) {
      const wIn = w;
      if (answers.has(parts[i - 1].id)) w -= drop;
      out.push({ part: parts[i - 1].id, wIn, wOut: w });
    }
    return { out, end: w, k };
  }

  // The ribbon for one risk, drawn in as far as `u` (0 at the ring, 1 at the agent).
  function ribbon(risk, u) {
    const m = L.marks[risks.indexOf(risk)];
    const W8 = widths(risk);
    const s0 = L.R - L.badge / 2 - 4;
    const stops = [[s0, L.w0], [reach(L.a + N * L.t, m.ux, m.uy, L.hs), L.w0]];
    W8.out.forEach((b, j) => stops.push([reach(L.a + (N - 1 - j) * L.t, m.ux, m.uy, L.hs), b.wOut]));
    const sEnd = stops[stops.length - 1][0];
    const sU = s0 - u * (s0 - sEnd);
    const pts = [];
    for (let j = 0; j < stops.length; j++) {
      const [s, wd] = stops[j];
      if (s >= sU) {
        pts.push([s, wd]);
        continue;
      }
      const [ps, pw] = stops[j - 1];
      pts.push([sU, pw + ((wd - pw) * (ps - sU)) / (ps - s || 1)]);
      break;
    }
    const at = (s, off) => `${f1(L.cx + m.ux * s - m.uy * off)},${f1(L.cy + m.uy * s + m.ux * off)}`;
    const side = (sign) => pts.map(([s, wd]) => at(s, (sign * wd) / 2));
    E.ribbon.setAttribute('points', [...side(1), ...side(-1).reverse()].join(' '));
    const done = u >= 1;
    E.ribbon.dataset.risk = risk.id;
    E.ribbon.dataset.done = String(done);
    E.ribbon.dataset.widths = JSON.stringify(W8.out.map((b) => [b.part, +b.wIn.toFixed(2), +b.wOut.toFixed(2)]));
    E.ribbon.dataset.end = `${f1(L.cx + m.ux * sEnd)},${f1(L.cy + m.uy * sEnd)}`;
    const r = done ? Math.max(3.4, W8.end / 2 + 1.8) : 0;
    for (const c of [E.dot, E.halo]) {
      c.setAttribute('cx', f1(L.cx + m.ux * sEnd));
      c.setAttribute('cy', f1(L.cy + m.uy * sEnd));
    }
    E.dot.setAttribute('r', f1(r));
    E.halo.setAttribute('r', f1(r * 2.1));
    // A band, its leader and its name are inked once the ribbon has reached the band.
    const answers = new Set(risk.layers || []);
    for (let i = 1; i <= N; i++) {
      const id = parts[i - 1].id;
      const on = answers.has(id) && sU <= reach(L.a + i * L.t, m.ux, m.uy, L.hs) + 0.5;
      E.bands[i].classList.toggle('is-answer', on);
      E.keys.get(id).classList.toggle('is-answer', answers.has(id));
      E.leads.get(id).classList.toggle('is-answer', answers.has(id));
    }
  }

  function show(id, animate, force) {
    if (!E || (!force && id === st.shown)) return;
    const risk = riskById(id);
    st.shown = risk.id;
    cancelAnimationFrame(st.raf);
    for (const [rid, b] of E.marks) {
      b.setAttribute('aria-pressed', String(rid === st.committed));
      b.classList.toggle('is-shown', rid === risk.id);
      b.tabIndex = rid === st.committed ? 0 : -1;
    }
    for (const [rid, ln] of E.rays) ln.classList.toggle('is-shown', rid === risk.id);
    if (!animate || reduce.matches) ribbon(risk, 1);
    else {
      const t0 = performance.now();
      const step = (now) => {
        const u = clamp((now - t0) / 560, 0, 1);
        ribbon(risk, 1 - Math.pow(1 - u, 2.2));
        if (u < 1 && !st.dead) st.raf = requestAnimationFrame(step);
      };
      ribbon(risk, 0);
      st.raf = requestAnimationFrame(step);
    }
    if (typeof opts.onShow === 'function') opts.onShow(risk, risk.id === st.committed, widths(risk).k);
  }

  function commit(id, focus) {
    const changed = id !== st.committed;
    st.committed = id;
    if (E) {
      show(id, changed, true);
      if (focus) E.marks.get(id).focus({ preventScroll: true });
    }
  }

  const ro = new ResizeObserver(() => {
    const w = Math.round(host.clientWidth);
    if (w < 200 || Math.abs(w - st.W) < 1 || st.relayout) return;
    st.relayout = requestAnimationFrame(() => {
      st.relayout = 0;
      build();
    });
  });
  ro.observe(host);
  build();
  // the legend is measured in the page's font: measure again once it has arrived
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => !st.dead && build());

  return {
    commit,
    rebuild: build,
    get committed() {
      return st.committed;
    },
  };
}
