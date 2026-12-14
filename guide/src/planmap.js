// The plan: the topology of guide/lessons/parts/situation.json, drawn for one set of answers.
//
// Wide (the host is at least GRID_MIN px): every node stands at its `at` on the file's 12-column
// grid. The rows are as tall as their text needs, so nothing is cut, and the lines are routed
// afterwards through the empty cells, from the boxes' measured places.
// Narrow: the grid cannot hold readable names, so the same nodes are nested instead: each zone a
// frame, its nodes inside it in grid order. What is inside the room and what is outside it still
// reads at a glance; the lines are left out and each place says how it is reached.
//
// A node that belongs to a layer carries that layer's number (a black tag), the same number as
// everywhere else on the page.
//
// A tour (opts.tour, from situation.start.path): a "Start here" mark on the first stop, and
// nothing else until the tour is taken. plan.tour(k) then lights stop k alone, with its step
// number in a plain circle (never the slanted black tag of a layer), and dims the rest. A stop
// names one node or alternatives; the first one drawn is used, and a stop with none drawn is left
// out, so the steps always run 1, 2, 3 without a gap. The lit stop survives a redraw.
//
//   const plan = createPlan(host, { numberOf, onPick, tour });
//   plan.update({ res, change, detail, columns });
//   plan.mark({ node } | { layer } | { edge } | null);
//   plan.stops                         [{ id, n, name, say }] for these answers, in tour order
//   plan.tour(k)                       light stop k (0-based); -1 ends the tour; returns the stop

import { esc } from './markup.js';
import { requestPath } from './rules.js';

const NS = 'http://www.w3.org/2000/svg';
export const GRID_MIN = 520; // narrower than this, the plan is drawn as nested tiles
const f1 = (v) => v.toFixed(1);
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W

// "The guard: every connection must ask" is set as a short name and the rest of the line.
export function splitName(name) {
  const m = /^(.*?)([:,])\s+(.*)$/.exec(name || '');
  return m ? { head: m[1], sep: m[2], tail: m[3] } : { head: name || '', sep: '', tail: '' };
}
export const shortName = (name) => splitName(name).head;

// A long word in a narrow box may break, but only at a soft hyphen, near its middle, after a vowel:
// "organi-sation", never "organisati-on".
const VOWEL = /[aeiouy]/i;
export function soft(text) {
  return esc(text).replace(/[A-Za-z]{11,}/g, (w) => {
    const mid = Math.floor(w.length / 2);
    for (let d = 0; d < mid - 3; d++) {
      for (const i of [mid + d, mid - d]) if (VOWEL.test(w[i - 1]) && !VOWEL.test(w[i]) && i > 3 && i < w.length - 3) return w.slice(0, i) + '\u00ad' + w.slice(i);
    }
    return w;
  });
}

function svg(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

export function createPlan(host, opts = {}) {
  let model = null;
  let mode = '';
  let marked = null;
  let grid = null;
  let wires = null;
  let raf = 0;
  let stops = new Map(); // node id -> { id, n, name, say }
  let touring = -1; // the stop lit by the tour, 0-based, or -1
  host.classList.add('plan');

  function findStops() {
    stops = new Map();
    for (const st of opts.tour || []) {
      const id = (st.nodes || []).find((x) => model.res.nodes.get(x)?.visible && !stops.has(x));
      if (id) stops.set(id, { id, n: stops.size + 1, name: st.name, say: st.say || st.name });
    }
    touring = Math.min(touring, stops.size - 1);
  }
  const tourHtml = (n) => (stops.get(n.id)?.n === 1 ? '<span class="tour-start" aria-hidden="true">Start here</span>' : '');

  const badge = (n) => (n.layer && opts.numberOf(n.layer) != null ? `<span class="lb" aria-hidden="true">${opts.numberOf(n.layer)}</span>` : '');
  // a box's second line is shown in plain view only where it is plain words: a box that is
  // neither a layer nor this project's addition (the person, the agent)
  const plainSub = (n) => n.kind === 'box' && !n.layer && !n.ours;
  const subShown = (n) => !!n.sub && (model.detail || plainSub(n));
  // "changed" is said only where the reader can see or be told the difference: a layer (its plate
  // is inked too), a new name, a new place, or a second line that is on show
  const flag = (id) => {
    const c = model.change;
    if (!c) return '';
    if (c.appeared.includes(id)) return 'new';
    if (!c.changed.includes(id)) return '';
    const n = model.res.nodes.get(id);
    const p = c.before.get(id);
    return n.layer || n.name !== p.name || String(n.at) !== String(p.at) || subShown(n) ? 'changed' : '';
  };
  function nameHtml(n) {
    const s = splitName(n.name);
    return `<span class="pn-name"><b>${soft(s.head)}</b>${s.tail ? `<span class="pn-tail">${esc(s.sep)} ${soft(s.tail)}</span>` : ''}</span>`;
  }
  function inner(n, extra = '') {
    const fl = flag(n.id);
    return `${tourHtml(n)}<span class="pn-main">${badge(n)}${nameHtml(n)}</span>${subShown(n) ? `<span class="pn-sub${model.detail ? '' : ' pn-sub--plain'}">${soft(n.sub)}</span>` : ''}${extra}
      ${n.ours ? '<span class="pn-ours">our addition</span>' : ''}${n.gap ? '<span class="pn-gap">the docs do not say</span>' : ''}
      ${fl ? `<span class="pn-flag">${fl}</span>` : ''}`;
  }
  const classes = (n, base) => [base, `pn--${n.kind}`, n.at[2] >= 3 && 'pn--wide', n.layer && 'has-layer', n.ours && 'is-ours', n.gap && 'has-gap', flag(n.id) && 'is-' + flag(n.id), stops.get(n.id)?.n === 1 && 'is-start'].filter(Boolean).join(' ');
  const stopSaid = (n) => (stops.get(n.id)?.n === 1 ? '. Start here' : '');
  const label = (n) => `${n.layer && opts.numberOf(n.layer) != null ? `Layer ${opts.numberOf(n.layer)}. ` : ''}${n.name}${flag(n.id) ? `, ${flag(n.id)} by your last answer` : ''}${stopSaid(n)}`;

  /* ------------------------------------------------------------ the grid */

  function drawGrid() {
    const nodes = [...model.res.nodes.values()].filter((n) => n.visible);
    const rows = Math.max(...nodes.map((n) => n.at[1] + n.at[3]));
    const place = (n) => `grid-column:${n.at[0] + 1}/span ${n.at[2]};grid-row:${n.at[1] + 1}/span ${n.at[3]}`;
    const depth = (n) => {
      let d = 0;
      for (let z = n.zone; z; z = model.res.nodes.get(z)?.zone) d++;
      return d;
    };
    host.innerHTML = `<div class="pg" style="--cols:${model.columns};grid-template-rows:repeat(${rows},minmax(var(--lane),auto))">
      ${nodes.filter((n) => n.kind === 'zone').map((n) => `<div class="pz pz--d${depth(n)}${flag(n.id) ? ' is-' + flag(n.id) : ''}" data-zone="${n.id}" style="${place(n)}">
          <button type="button" class="pz-legend${n.layer ? ' has-layer' : ''}" data-node="${n.id}"${n.layer ? ` data-layer="${n.layer}"` : ''} aria-label="${esc(label(n))}">${badge(n)}<span>${esc(n.name)}</span>${model.detail && n.sub ? `<span class="pn-sub">${esc(n.sub)}</span>` : ''}</button>${flag(n.id) ? `<span class="pn-flag pz-flag">${flag(n.id)}</span>` : ''}
        </div>`).join('')}
      ${nodes.filter((n) => n.kind !== 'zone').map((n) => `<button type="button" class="${classes(n, 'pn')}" data-node="${n.id}"${n.layer ? ` data-layer="${n.layer}"` : ''} style="${place(n)}" aria-label="${esc(label(n))}">${inner(n)}</button>`).join('')}
    </div>`;
    grid = host.firstElementChild;
    grid.dataset.rows = rows;
    fitLegends();
    wires = svg('svg', { class: 'pe', focusable: 'false' }, grid);
    wire();
    drawWires();
  }

  // A zone's name sits on its top border and its first row is kept free of boxes. Where the name
  // runs to a second line, that row is made tall enough to hold it, so a name never covers a box.
  // Where the name on the border would touch a box of the zone above it (a place shown outside,
  // right over the name), it moves down into its zone's free first row instead (is-in).
  function fitLegends() {
    if (mode !== 'grid' || !grid) return;
    const rows = Number(grid.dataset.rows);
    const need = new Array(rows).fill(0);
    const legends = [...grid.querySelectorAll('.pz')].map((z) => ({ n: model.res.nodes.get(z.dataset.zone), lg: z.querySelector('.pz-legend') })).filter((x) => x.n && x.lg);
    const boxes = [...grid.querySelectorAll('.pn')].map((b) => b.getBoundingClientRect());
    const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    for (const { lg } of legends) lg.classList.remove('is-in');
    for (const { lg } of legends) {
      // a name closer than 3 pixels to a box reads as touching it
      const r = lg.getBoundingClientRect();
      const near = { left: r.left - 3, right: r.right + 3, top: r.top - 3, bottom: r.bottom + 3 };
      if (boxes.some((b) => hit(near, b))) lg.classList.add('is-in');
    }
    for (const { n, lg } of legends) need[n.at[1]] = Math.max(need[n.at[1]], lg.classList.contains('is-in') ? lg.offsetHeight + 8 : lg.offsetHeight - 3);
    const next = need.map((v) => (v ? `minmax(max(var(--lane), ${v}px), auto)` : 'minmax(var(--lane), auto)')).join(' ');
    if (grid.style.gridTemplateRows !== next) grid.style.gridTemplateRows = next;
  }

  // Lines are routed through the empty cells of the grid, one after another. A line may only pass
  // through a zone that one of its ends is in, so nothing appears to cross the room by accident.
  function drawWires() {
    if (mode !== 'grid' || !grid || !wires) return;
    const res = model.res;
    const cols = model.columns;
    const W = grid.clientWidth;
    const H = grid.clientHeight;
    const tracks = getComputedStyle(grid).gridTemplateRows.split(/\s+/).map(parseFloat).filter((v) => !Number.isNaN(v));
    const R = tracks.length;
    const rowTop = [0];
    for (const t of tracks) rowTop.push(rowTop[rowTop.length - 1] + t);
    const colW = W / cols;
    const cx = (c) => (c + 0.5) * colW;
    const cy = (r) => (rowTop[r] + rowTop[r + 1]) / 2;
    wires.setAttribute('viewBox', `0 0 ${W} ${H}`);
    wires.setAttribute('width', W);
    wires.setAttribute('height', H);
    wires.replaceChildren();

    const visible = [...res.nodes.values()].filter((n) => n.visible);
    const zones = visible.filter((n) => n.kind === 'zone');
    const things = visible.filter((n) => n.kind !== 'zone');
    const covers = (n, c, r) => c >= n.at[0] && c < n.at[0] + n.at[2] && r >= n.at[1] && r < n.at[1] + n.at[3];
    const zoneAt = (c, r) => {
      let best = null;
      for (const z of zones) if (covers(z, c, r) && (!best || z.at[2] * z.at[3] < best.at[2] * best.at[3])) best = z;
      return best ? best.id : '';
    };
    const chain = (n) => {
      const out = [''];
      for (let z = n.zone; z; z = res.nodes.get(z)?.zone) out.push(z);
      return out;
    };
    const px = new Map();
    for (const b of grid.querySelectorAll('.pn')) px.set(b.dataset.node, { l: b.offsetLeft, t: b.offsetTop, r: b.offsetLeft + b.offsetWidth, b: b.offsetTop + b.offsetHeight });
    const used = new Map();
    const path = requestPath(res);

    function route(e) {
      const A = res.nodes.get(e.from);
      const B = res.nodes.get(e.to);
      const a = px.get(e.from);
      const b = px.get(e.to);
      if (!a || !b) return null;
      // side by side, or one above the other: one short straight line across the gap
      const vOver = [Math.max(a.t, b.t), Math.min(a.b, b.b)];
      const hOver = [Math.max(a.l, b.l), Math.min(a.r, b.r)];
      if (vOver[1] - vOver[0] > 3 && (A.at[0] + A.at[2] === B.at[0] || B.at[0] + B.at[2] === A.at[0])) {
        const y = (vOver[0] + vOver[1]) / 2;
        return A.at[0] < B.at[0] ? [[a.r, y], [b.l, y]] : [[a.l, y], [b.r, y]];
      }
      if (hOver[1] - hOver[0] > 3 && (A.at[1] + A.at[3] === B.at[1] || B.at[1] + B.at[3] === A.at[1])) {
        const x = (hOver[0] + hOver[1]) / 2;
        return A.at[1] < B.at[1] ? [[x, a.b], [x, b.t]] : [[x, a.t], [x, b.b]];
      }
      const ok = new Set([...chain(A), ...chain(B)]);
      const free = (c, r) => c >= 0 && c < cols && r >= 0 && r < R && ok.has(zoneAt(c, r)) && !things.some((n) => covers(n, c, r));
      const beside = (n, c, r) => {
        // the direction of travel that would carry a line from cell (c, r) into node n, or -1
        if (c >= n.at[0] && c < n.at[0] + n.at[2]) {
          if (r === n.at[1] - 1) return 2;
          if (r === n.at[1] + n.at[3]) return 0;
        }
        if (r >= n.at[1] && r < n.at[1] + n.at[3]) {
          if (c === n.at[0] - 1) return 1;
          if (c === n.at[0] + n.at[2]) return 3;
        }
        return -1;
      };
      const key = (c, r, d) => (r * cols + c) * 4 + d;
      const dist = new Map();
      const from = new Map();
      const open = [];
      for (let c = 0; c < cols; c++) for (let r = 0; r < R; r++) {
        const into = beside(A, c, r);
        if (into < 0 || !free(c, r)) continue;
        const d = (into + 2) % 4; // leaving A is the opposite of entering it
        dist.set(key(c, r, d), 1 + (used.get(r * cols + c) || 0) * 0.8);
        open.push([c, r, d]);
      }
      let end = null;
      let best = Infinity;
      while (open.length) {
        let k = 0;
        for (let i = 1; i < open.length; i++) if (dist.get(key(...open[i])) < dist.get(key(...open[k]))) k = i;
        const [c, r, d] = open.splice(k, 1)[0];
        const here = dist.get(key(c, r, d));
        if (here >= best) break;
        const into = beside(B, c, r);
        if (into >= 0) {
          const total = here + (into === d ? 0 : 1.6);
          if (total < best) {
            best = total;
            end = [c, r, d, into];
          }
        }
        for (let nd = 0; nd < 4; nd++) {
          if ((nd + 2) % 4 === d) continue;
          const nc = c + DIRS[nd][0];
          const nr = r + DIRS[nd][1];
          if (!free(nc, nr)) continue;
          const cost = here + 1 + (nd === d ? 0 : 1.6) + (used.get(nr * cols + nc) || 0) * 0.8;
          const kk = key(nc, nr, nd);
          if (cost < (dist.has(kk) ? dist.get(kk) : Infinity)) {
            dist.set(kk, cost);
            from.set(kk, [c, r, d]);
            open.push([nc, nr, nd]);
          }
        }
      }
      if (!end) return [[(a.l + a.r) / 2, (a.t + a.b) / 2], [(b.l + b.r) / 2, (b.t + b.b) / 2]];
      const cells = [];
      for (let s = end.slice(0, 3); s; s = from.get(key(...s))) cells.unshift(s);
      for (const [c, r] of cells) used.set(r * cols + c, (used.get(r * cols + c) || 0) + 1);
      const pts = [];
      const [c0, r0, d0] = cells[0];
      pts.push(d0 === 0 ? [cx(c0), a.t] : d0 === 2 ? [cx(c0), a.b] : d0 === 1 ? [a.r, cy(r0)] : [a.l, cy(r0)]);
      for (const [c, r] of cells) pts.push([cx(c), cy(r)]);
      const [c1, r1, , into] = end;
      pts.push(into === 0 ? [cx(c1), b.b] : into === 2 ? [cx(c1), b.t] : into === 1 ? [b.l, cy(r1)] : [b.r, cy(r1)]);
      // drop the points that lie on a straight run
      return pts.filter((p, i) => i === 0 || i === pts.length - 1 || !((pts[i - 1][0] === p[0] && pts[i + 1][0] === p[0]) || (pts[i - 1][1] === p[1] && pts[i + 1][1] === p[1])));
    }

    // Three lanes in every cell: the request in the middle, OpenShell's own lines to one side,
    // this project's lines to the other, so lines that share a cell do not sit on each other.
    function lane(pts, off) {
      if (!off || pts.length < 2) return pts;
      const n = pts.length;
      const vert = (i, j) => Math.abs(pts[i][0] - pts[j][0]) < 0.5;
      return pts.map((p, i) => {
        if (i === 0) return vert(0, 1) ? [p[0] + off, p[1]] : [p[0], p[1] + off];
        if (i === n - 1) return vert(n - 2, n - 1) ? [p[0] + off, p[1]] : [p[0], p[1] + off];
        return [p[0] + off, p[1] + off];
      });
    }
    const head = (p, q, size = 7) => {
      // an arrow head at q, pointing the way p to q runs
      const dx = Math.sign(q[0] - p[0]);
      const dy = Math.sign(q[1] - p[1]);
      const bx = q[0] - dx * size;
      const by = q[1] - dy * size;
      return `M${f1(q[0])},${f1(q[1])}L${f1(bx - dy * size * 0.5)},${f1(by - dx * size * 0.5)}L${f1(bx + dy * size * 0.5)},${f1(by + dx * size * 0.5)}Z`;
    };

    // the request's own lines are routed first, so they get the straightest runs
    const order = [...res.edges].sort((x, y) => Number(path.has(y.id)) - Number(path.has(x.id)));
    for (const e of order) {
      const raw = route(e);
      if (!raw) continue;
      const req = path.has(e.id);
      const pts = lane(raw, req ? 0 : e.ours ? 5 : -5);
      const n = pts.length;
      const blocked = e.status === 'blocked';
      const A = res.nodes.get(e.from);
      const B = res.nodes.get(e.to);
      const g = svg('g', {
        class: ['pe-edge', `pe--${e.status}`, req && 'is-req', e.ours && 'is-ours', model.change && model.change.edges.has(e.id) && 'is-changed'].filter(Boolean).join(' '),
        'data-edge': e.id, 'data-from': e.from, 'data-to': e.to, tabindex: 0, role: 'button',
        'aria-label': `Line from ${shortName(A.name)} to ${shortName(B.name)}: ${e.label}`,
      }, wires);
      const d = pts.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ',' + f1(p[1])).join('');
      svg('path', { class: 'pe-hit', d }, g);
      svg('path', { class: 'pe-line', d }, g);
      const last = pts[n - 1];
      const prev = pts[n - 2];
      if (blocked) {
        // no way through: the line ends in a cross, short of the place it was going
        const dx = Math.sign(last[0] - prev[0]);
        const dy = Math.sign(last[1] - prev[1]);
        const len = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
        const back = Math.min(9, len / 2);
        const m = [last[0] - dx * back, last[1] - dy * back];
        svg('path', { class: 'pe-cross', d: `M${f1(m[0] - 5)},${f1(m[1] - 5)}L${f1(m[0] + 5)},${f1(m[1] + 5)}M${f1(m[0] - 5)},${f1(m[1] + 5)}L${f1(m[0] + 5)},${f1(m[1] - 5)}` }, g);
      } else {
        svg('path', { class: 'pe-head', d: head(prev, last) }, g);
        if (e.kind === 'two') svg('path', { class: 'pe-head', d: head(pts[1], pts[0]) }, g);
      }
      if (e.key) {
        // a small key where the real key joins the request
        const dx = Math.sign(last[0] - prev[0]);
        const dy = Math.sign(last[1] - prev[1]);
        const k = [last[0] - dx * 15 + Math.abs(dy) * 11, last[1] - dy * 15 - Math.abs(dx) * 11];
        const kg = svg('g', { class: 'pe-key', transform: `translate(${f1(k[0])} ${f1(k[1])})` }, g);
        svg('circle', { r: 3.4, cx: -4, cy: 0 }, kg);
        svg('path', { d: 'M-0.6,0H7.5M5,0V3M7.5,0V2.4' }, kg);
      }
      const pick = (pin) => opts.onPick && opts.onPick({ edge: e.id }, pin);
      g.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && pick(false));
      g.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && opts.onPick && opts.onPick(null, false));
      g.addEventListener('focus', () => pick(false));
      g.addEventListener('blur', () => opts.onPick && opts.onPick(null, false));
      g.addEventListener('click', () => pick(true));
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          pick(true);
        }
      });
    }
    applyMark();
  }

  // The tour: the lit stop at full strength with its step number in a plain circle, the rest dimmed.
  function applyTour() {
    const lit = touring >= 0 ? [...stops.values()][touring] : null;
    host.classList.toggle('is-touring', !!lit);
    for (const b of host.querySelectorAll('.pn')) {
      const on = !!lit && b.dataset.node === lit.id;
      b.classList.toggle('is-tour', on);
      b.querySelector('.tour-n')?.remove();
      if (on) b.insertAdjacentHTML('afterbegin', `<span class="tour-n" aria-hidden="true">${lit.n}</span>`);
    }
    return lit;
  }

  /* ------------------------------------------------------------ nested, for narrow screens */

  function drawNested() {
    const res = model.res;
    const visible = [...res.nodes.values()].filter((n) => n.visible);
    const path = requestPath(res);
    // in grid order, except that the reading path's first stop ("Start here") comes first
    const first = (n) => (stops.get(n.id)?.n === 1 ? 0 : 1);
    const byGrid = (a, b) => first(a) - first(b) || a.at[1] - b.at[1] || a.at[0] - b.at[0];
    // a place the request reaches says so on its own tile, since there is no line to show it
    const via = (n) => {
      const e = res.edges.find((x) => x.to === n.id && path.has(x.id));
      if (!e || n.kind !== 'chip') return '';
      return `<span class="pn-via${e.status === 'blocked' ? ' is-blocked' : ''}">${esc(e.label)}</span>`;
    };
    const tile = (n) => `<button type="button" class="${classes(n, 'pn nt')}" data-node="${n.id}"${n.layer ? ` data-layer="${n.layer}"` : ''} aria-label="${esc(label(n))}">${inner(n, via(n))}</button>`;
    const inside = (zoneId) => visible.filter((n) => (n.zone || '') === zoneId).sort(byGrid).map((n) => (n.kind === 'zone' ? zone(n) : tile(n))).join('');
    const zone = (z) => `<div class="nz${flag(z.id) ? ' is-' + flag(z.id) : ''}" data-zone="${z.id}">
        <button type="button" class="pz-legend${z.layer ? ' has-layer' : ''}" data-node="${z.id}"${z.layer ? ` data-layer="${z.layer}"` : ''} aria-label="${esc(label(z))}">${badge(z)}<span>${esc(z.name)}</span>${model.detail && z.sub ? `<span class="pn-sub">${esc(z.sub)}</span>` : ''}</button>${flag(z.id) ? `<span class="pn-flag pz-flag">${flag(z.id)}</span>` : ''}
        <div class="nz-in">${inside(z.id)}</div>
      </div>`;
    host.innerHTML = `<div class="nz-root">${inside('')}</div>`;
    grid = null;
    wires = null;
    wire();
    applyMark();
  }

  /* ------------------------------------------------------------ shared */

  function wire() {
    for (const b of host.querySelectorAll('[data-node]')) {
      const sel = { node: b.dataset.node };
      b.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && opts.onPick && opts.onPick(sel, false));
      b.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && opts.onPick && opts.onPick(null, false));
      b.addEventListener('focus', () => opts.onPick && opts.onPick(sel, false));
      b.addEventListener('blur', () => opts.onPick && opts.onPick(null, false));
      b.addEventListener('click', () => opts.onPick && opts.onPick(sel, true));
    }
  }

  function applyMark() {
    const m = marked;
    host.classList.toggle('has-mark', !!m);
    for (const b of host.querySelectorAll('[data-node]')) {
      // a forced toggle needs a true or a false: "undefined" would flip the class instead
      b.classList.toggle('is-marked', Boolean(m && ((m.node && b.dataset.node === m.node) || (m.layer && b.dataset.layer === m.layer))));
    }
    if (!wires) return;
    const layerNodes = m && m.layer ? new Set([...model.res.nodes.values()].filter((n) => n.layer === m.layer).map((n) => n.id)) : null;
    for (const g of wires.querySelectorAll('.pe-edge')) {
      const on = !!m && ((m.edge && g.dataset.edge === m.edge) || (m.node && (g.dataset.from === m.node || g.dataset.to === m.node)) || (layerNodes && (layerNodes.has(g.dataset.from) || layerNodes.has(g.dataset.to))));
      g.classList.toggle('is-marked', Boolean(on));
    }
    if (m && m.edge) {
      const g = wires.querySelector(`[data-edge="${m.edge}"]`);
      if (g) for (const b of host.querySelectorAll('[data-node]')) if (b.dataset.node === g.dataset.from || b.dataset.node === g.dataset.to) b.classList.add('is-marked');
    }
    // the boxes at the other end of a marked line stay at full strength
    const near = new Set();
    for (const g of wires.querySelectorAll('.pe-edge.is-marked')) near.add(g.dataset.from).add(g.dataset.to);
    for (const b of host.querySelectorAll('[data-node]')) b.classList.toggle('is-near', near.has(b.dataset.node));
  }

  function draw() {
    if (!model) return;
    const had = host.contains(document.activeElement) ? document.activeElement.dataset.node : null;
    mode = host.clientWidth >= GRID_MIN ? 'grid' : 'nested';
    host.dataset.mode = mode;
    findStops();
    if (mode === 'grid') drawGrid();
    else drawNested();
    applyTour();
    if (had) host.querySelector(`[data-node="${had}"]`)?.focus({ preventScroll: true });
  }

  let lastW = 0;
  let lastH = 0;
  new ResizeObserver(() => {
    if (!model) return;
    const w = host.clientWidth;
    const hgt = host.clientHeight;
    if (Math.abs(w - lastW) < 1 && Math.abs(hgt - lastH) < 1) return;
    const flip = (w >= GRID_MIN ? 'grid' : 'nested') !== mode;
    lastW = w;
    lastH = hgt;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (flip) return draw();
      fitLegends();
      drawWires();
    });
  }).observe(host);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitLegends(); drawWires(); });

  return {
    update(next) {
      model = next;
      draw();
    },
    mark(sel) {
      marked = sel;
      applyMark();
    },
    get mode() {
      return mode;
    },
    get stops() {
      return [...stops.values()];
    },
    tour(k) {
      touring = k >= 0 ? Math.min(k, stops.size - 1) : -1;
      return applyTour();
    },
  };
}
