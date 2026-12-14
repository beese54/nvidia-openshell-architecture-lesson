// The room under pressure: the page's hero figure.
//
//   const fig = createPressure(host, { risks, parts, agent, initial, onShow, onCommit, note, maxHeight });
//
// The room is drawn end-on: the agent in the middle and one band for each layer around it, layer 1
// nearest the agent. The risks stand on a ring around the room. A thin line runs from every risk
// to the agent at all times: nothing on this figure is sealed. The risk being read is drawn as a
// ribbon that narrows inside each band that answers it and still reaches the middle.
//
// Everything is worked out from the data: the number of bands from `parts`, the marks from
// `risks`, the narrowing from each risk's `layers` and `verdict`. One SVG unit is one CSS pixel,
// and the layout is worked out again whenever the host's width changes.

import { esc, clamp, pad2 } from './lib.js';

const NS = 'http://www.w3.org/2000/svg';
const K = 0.6; // corner radius of the outermost band, as a share of its half-size
let serial = 0;

function svg(name, attrs, parent) {
  const el = document.createElementNS(NS, name);
  if (attrs) for (const key in attrs) el.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(el);
  return el;
}
const f1 = (v) => v.toFixed(1);

// The bands are true offsets of one another, as walls built around walls are: the outermost has
// the roundest corners and each band inside it has a corner smaller by the distance between them.
const corner = (hs, HS) => Math.max(HS * 0.06, K * HS - (HS - hs));

function square(cx, cy, hs, HS) {
  const c = corner(hs, HS);
  return `M${f1(cx - hs + c)},${f1(cy - hs)}H${f1(cx + hs - c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx + hs)},${f1(cy - hs + c)}V${f1(cy + hs - c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx + hs - c)},${f1(cy + hs)}H${f1(cx - hs + c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx - hs)},${f1(cy + hs - c)}V${f1(cy - hs + c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx - hs + c)},${f1(cy - hs)}Z`;
}
// The upper half of a band, left to right, for the name that runs along it.
function overTop(cx, cy, hs, HS) {
  const c = corner(hs, HS);
  return `M${f1(cx - hs)},${f1(cy)}V${f1(cy - hs + c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx - hs + c)},${f1(cy - hs)}H${f1(cx + hs - c)}A${f1(c)},${f1(c)} 0 0 1 ${f1(cx + hs)},${f1(cy - hs + c)}V${f1(cy)}`;
}
// How far from the centre the edge of a band lies, along the direction (ux, uy).
function reach(hs, ux, uy, HS) {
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
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

// A small still of the room with one band inked, for cards.
export function roomGlyph(n, count, size = 56) {
  const c = size / 2;
  const hs = size / 2 - 1.5;
  const a = hs * 0.24;
  const t = (hs - a) / count;
  let out = '';
  for (let i = count; i >= 1; i--) out += `<path class="glyph-band${i === n ? ' is-on' : ''}" d="${square(c, c, a + i * t, hs)}"/>`;
  out += `<path class="glyph-agent" d="${square(c, c, a, hs)}"/>`;
  return `<svg class="glyph" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true" focusable="false">${out}</svg>`;
}

export function createPressure(host, opts) {
  const risks = opts.risks;
  const parts = opts.parts;
  const N = parts.length;
  const uid = ++serial;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const st = { committed: opts.initial || risks[0].id, shown: null, W: 0, raf: 0, relayout: 0, dead: false };
  let L = null;
  let E = null;

  host.classList.add('press');
  const fig = document.createElement('div');
  fig.className = 'press-fig';
  host.appendChild(fig);

  const riskById = (id) => risks.find((r) => r.id === id) || risks[0];
  const numOf = (r) => pad2(risks.indexOf(r) + 1);

  function layout(W) {
    const narrow = W < 600;
    const badge = narrow ? 32 : 30;
    const labelW = narrow ? 0 : clamp(W * 0.18, 112, 150);
    const maxH = (opts.maxHeight && opts.maxHeight()) || 660;
    let R = narrow ? (W - badge - 4) / 2 : (W - 2 * (labelW + badge / 2 + 8)) / 2;
    R = clamp(Math.min(R, (maxH - 12) / 2), 110, 300);
    const cx = W / 2;
    const cy = R + 6;
    const nL = Math.ceil(risks.length / 2);
    const marks = risks.map((r, i) => {
      const left = i < nL;
      const m = left ? nL : risks.length - nL;
      const j = left ? i : i - nL;
      const phi = ((m > 1 ? (j - (m - 1) / 2) * (92 / (m - 1)) : 0) * Math.PI) / 180;
      const ux = (left ? -1 : 1) * Math.cos(phi);
      const uy = Math.sin(phi);
      return { id: r.id, left, ux, uy, x: cx + ux * R, y: cy + uy * R };
    });
    // The room is as large as it can be while every mark still stands clear of it.
    let lo = 20;
    let hi = R;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (marks.every((m) => reach(mid, m.ux, m.uy, mid) <= R - badge / 2 - 9)) lo = mid;
      else hi = mid;
    }
    const hs = lo;
    const a = Math.max(hs * 0.3, 26);
    const t = (hs - a) / N;
    return { W, H: Math.ceil(2 * R + 12), narrow, badge, labelW, R, cx, cy, hs, a, t, marks, fs: clamp(t * 0.74, 0, 12.5), w0: clamp(R * 0.044, 6.5, 11) };
  }

  function build() {
    if (st.dead) return;
    const W = Math.round(host.clientWidth);
    if (W < 200) return;
    st.W = W;
    L = layout(W);
    fig.replaceChildren();
    fig.style.height = L.H + 'px';
    const root = svg('svg', { class: 'press-svg', viewBox: `0 0 ${L.W} ${L.H}`, width: L.W, height: L.H, 'aria-hidden': 'true', focusable: 'false' }, fig);
    const defs = svg('defs', null, root);
    const e = { root, bands: [], names: [], rays: new Map(), marks: new Map() };

    svg('circle', { class: 'press-ring', cx: f1(L.cx), cy: f1(L.cy), r: f1(L.R) }, root);
    const room = svg('g', { class: 'press-room' }, root);
    for (let i = N; i >= 1; i--) {
      const hs = L.a + i * L.t;
      const u = N > 1 ? (i - 1) / (N - 1) : 0;
      e.bands[i] = svg('path', { class: 'press-band', d: square(L.cx, L.cy, hs, L.hs), 'data-part': parts[i - 1].id, style: `--pt:${(26 * Math.pow(1 - u, 1.15)).toFixed(1)}%` }, room);
    }
    // The names run along the top of each band, where no risk's line passes.
    if (L.fs >= 9) {
      for (let i = 1; i <= N; i++) {
        const id = `press-n${uid}-${i}`;
        svg('path', { id, d: overTop(L.cx, L.cy, L.a + (i - 1) * L.t + (L.t - L.fs * 0.72) / 2, L.hs) }, defs);
        const text = svg('text', { class: 'press-name', 'font-size': f1(L.fs), 'data-part': parts[i - 1].id }, room);
        const tp = svg('textPath', { href: `#${id}`, startOffset: '50%', 'text-anchor': 'middle' }, text);
        tp.textContent = `${parts[i - 1].n ?? i} ${parts[i - 1].name}`.toUpperCase();
        e.names[i] = text;
      }
    }
    svg('path', { class: 'press-agent', d: square(L.cx, L.cy, L.a, L.hs) }, room);
    const words = String(opts.agent || 'The agent').split(/\s+/);
    const afs = clamp((L.a * 1.5) / Math.max(...words.map((w) => w.length)) / 0.62, 8, 13);
    words.forEach((w, k) => {
      const tx = svg('text', { class: 'press-agent-t', x: f1(L.cx), y: f1(L.cy + (k - (words.length - 1) / 2) * afs * 1.08 + afs * 0.35), 'text-anchor': 'middle', 'font-size': f1(afs) }, room);
      tx.textContent = w;
    });
    // Drawn over the bands: every risk's line reaches the agent, whichever one is being read.
    const rays = svg('g', { class: 'press-rays' }, root);
    for (const m of L.marks) {
      const d0 = reach(L.a, m.ux, m.uy, L.hs);
      e.rays.set(m.id, svg('line', { class: 'press-ray', x1: f1(m.x - m.ux * (L.badge / 2 + 3)), y1: f1(m.y - m.uy * (L.badge / 2 + 3)), x2: f1(L.cx + m.ux * d0), y2: f1(L.cy + m.uy * d0) }, rays));
    }
    e.ribbon = svg('polygon', { class: 'press-ribbon' }, root);
    e.halo = svg('circle', { class: 'press-halo', r: 0 }, root);
    e.dot = svg('circle', { class: 'press-dot', r: 0 }, root);
    // Two short lines follow the ring: a count along the top, our own note along the bottom.
    const arc = (id, r, top) => svg('path', { id, d: `M${f1(L.cx - r)},${f1(L.cy)}A${f1(r)},${f1(r)} 0 0 ${top ? 1 : 0} ${f1(L.cx + r)},${f1(L.cy)}` }, defs);
    const along = (cls, id, size) => {
      const text = svg('text', { class: cls, 'font-size': size }, root);
      return svg('textPath', { href: `#${id}`, startOffset: '50%', 'text-anchor': 'middle' }, text);
    };
    arc(`press-ct${uid}`, L.R - 17, true);
    arc(`press-hd${uid}`, L.R - 9, false);
    e.count = along('press-count', `press-ct${uid}`, L.narrow ? 10 : 11.5);
    e.hand = along('press-hand', `press-hd${uid}`, f1(clamp(L.R * 0.1, 17, 22)));

    const box = document.createElement('div');
    box.className = 'press-marks';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', opts.label || 'The risks');
    fig.appendChild(box);
    risks.forEach((r, i) => {
      const m = L.marks[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'press-mark ' + (m.left ? 'is-left' : 'is-right');
      b.dataset.risk = r.id;
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = `<span class="press-n">${numOf(r)}</span><span class="press-t">${r.title.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ')}</span>`;
      b.style.top = f1(m.y) + 'px';
      if (m.left) {
        b.style.right = f1(L.W - m.x - L.badge / 2) + 'px';
        b.style.maxWidth = f1(m.x + L.badge / 2 - 2) + 'px';
      } else {
        b.style.left = f1(m.x - L.badge / 2) + 'px';
        b.style.maxWidth = f1(L.W - m.x + L.badge / 2 - 2) + 'px';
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
    host.classList.toggle('press--narrow', L.narrow);
    E = e;
    const id = st.shown || st.committed;
    st.shown = null;
    show(id, false, true);
  }

  // The ribbon for one risk, drawn in as far as `u` (0 at the ring, 1 at the agent).
  function ribbon(risk, u) {
    const m = L.marks[risks.indexOf(risk)];
    const answers = new Set(risk.layers || []);
    const k = parts.filter((p) => answers.has(p.id)).length;
    const end = risk.verdict === 'contains' ? 0 : risk.verdict === 'limits' ? Math.max(2.2, L.w0 * 0.28) : L.w0 * 0.86;
    const drop = k ? (L.w0 - end) / k : 0;
    const s0 = L.R - L.badge / 2 - 4;
    const stops = [[s0, L.w0]];
    let w = L.w0;
    stops.push([reach(L.a + N * L.t, m.ux, m.uy, L.hs), w]);
    for (let i = N; i >= 1; i--) {
      if (answers.has(parts[i - 1].id)) w -= drop;
      stops.push([reach(L.a + (i - 1) * L.t, m.ux, m.uy, L.hs), w]);
    }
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
    const r = done && end > 0 ? Math.max(3.4, end / 2 + 1.8) : 0;
    for (const c of [E.dot, E.halo]) {
      c.setAttribute('cx', f1(L.cx + m.ux * sEnd));
      c.setAttribute('cy', f1(L.cy + m.uy * sEnd));
    }
    E.dot.setAttribute('r', f1(r));
    E.halo.setAttribute('r', f1(r * 2.1));
    // A band is inked once the ribbon has reached it.
    for (let i = 1; i <= N; i++) {
      const on = answers.has(parts[i - 1].id) && sU <= reach(L.a + i * L.t, m.ux, m.uy, L.hs) + 0.5;
      for (const el of [E.bands[i], E.names[i]]) {
        if (!el) continue;
        el.classList.toggle('is-answer', on);
        el.classList.toggle('is-quiet', !on);
      }
    }
    return k;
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
    const k = parts.filter((p) => (risk.layers || []).includes(p.id)).length;
    E.count.textContent = (opts.count ? opts.count(k, N, risk) : `${k} of ${N} layers answer it`).toUpperCase();
    E.hand.textContent = opts.note ? opts.note(risk) : '';
    if (!animate || reduce.matches) ribbon(risk, 1);
    else {
      const t0 = performance.now();
      const step = (now) => {
        const u = clamp((now - t0) / 620, 0, 1);
        ribbon(risk, 1 - Math.pow(1 - u, 2.2));
        if (u < 1 && !st.dead) st.raf = requestAnimationFrame(step);
      };
      ribbon(risk, 0);
      st.raf = requestAnimationFrame(step);
    }
    if (typeof opts.onShow === 'function') opts.onShow(risk, risk.id === st.committed);
  }

  function commit(id, focus) {
    const changed = id !== st.committed;
    st.committed = id;
    if (E) {
      show(id, changed, true);
      if (focus) E.marks.get(id).focus({ preventScroll: true });
    }
    if (changed && typeof opts.onCommit === 'function') opts.onCommit(riskById(id));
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

  return {
    commit,
    rebuild: build,
    replay: () => E && show(st.committed, true, true),
    get committed() {
      return st.committed;
    },
    destroy() {
      st.dead = true;
      cancelAnimationFrame(st.raf);
      cancelAnimationFrame(st.relayout);
      ro.disconnect();
      host.replaceChildren();
    },
  };
}
