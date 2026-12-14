// The floor plan: one drawing, made from guide/lessons/parts/situation.json.
//
//   resolveState(data, answers)  applies the rules the way tools/check-situation.mjs does
//   diffStates(prev, next)       what one answer changed
//   createPlan(host, ctx)        draws a state as a plan: walls, openings, places, walked paths
//   miniPlan(topo, state, hi)    the same plan as a thumbnail, with some places inked
//
// How data becomes a plan (see NOTES.md):
//   zone  -> a walled space. A zone as wide as the sheet is open ground and has no wall.
//   box   -> a place inside a space; chip -> a place beyond.
//   edge  -> a walked path, routed on a quarter-cell lattice round every place.
//   A wall is opened only where a path of the data crosses it, and nowhere else.

import { esc } from '../../src/markup.js';

const Q = 4; // lattice points per grid cell

// ------------------------------------------------------------------ the rules
const alts = (c) => (c === undefined ? [] : Array.isArray(c) ? c : [c]);
const matchClause = (clause, a) =>
  Object.entries(clause).every(([q, want]) => {
    const got = [].concat(a[q]);
    return [].concat(want).some((w) => got.includes(w));
  });
export const fires = (r, a) => alts(r.when).some((c) => matchClause(c, a)) && !alts(r.unless).some((c) => matchClause(c, a));

// The answers that made a rule fire, as the labels the reader tapped.
export function because(sit, rule, answers) {
  const clause = alts(rule.when).find((c) => matchClause(c, answers)) || {};
  const out = [];
  for (const [qid, want] of Object.entries(clause)) {
    const q = sit.questions.find((x) => x.id === qid);
    const got = [].concat(answers[qid]);
    for (const w of [].concat(want)) {
      if (!got.includes(w)) continue;
      const c = q && q.choices.find((x) => x.id === w);
      if (c) out.push({ q: qid, id: w, label: c.label });
    }
  }
  return out;
}

export function resolveState(data, answers) {
  const topo = data.topology;
  const sit = data.situation;
  const fired = sit.rules.filter((r) => fires(r, answers));
  const nodeById = new Map(
    topo.nodes.map((n) => [n.id, { ...n, baseName: n.name, baseSub: n.sub, visible: !n.hidden, by: {}, gap: null }]),
  );
  const edgeAll = new Map(topo.edges.map((e) => [e.id, { ...e, baseLabel: e.label, off: !!e.hidden, by: null }]));
  const variants = [];
  const seen = new Set();
  for (const r of fired) {
    const vid = r.set && r.set.variant;
    if (!vid || seen.has(vid)) continue;
    seen.add(vid);
    const v = topo.variants[vid];
    if (!v) continue;
    const touched = new Set();
    for (const [op, flag] of [['show', true], ['hide', false]]) {
      for (const id of v[op] || []) {
        if (nodeById.has(id)) {
          const n = nodeById.get(id);
          n.visible = flag;
          if (flag) { n.by.show = r; touched.add(id); }
        } else if (edgeAll.has(id)) edgeAll.get(id).off = !flag;
      }
    }
    for (const [id, rn] of Object.entries(v.rename || {})) {
      const n = nodeById.get(id);
      if (!n) continue;
      if (rn.name !== n.name) touched.add(id);
      n.name = rn.name;
      n.sub = rn.sub;
      n.by.rename = r;
    }
    for (const [id, at] of Object.entries(v.move || {})) {
      const n = nodeById.get(id);
      if (n) { n.at = at; n.by.move = r; touched.add(id); }
    }
    for (const [id, ed] of Object.entries(v.edge || {})) {
      const e = edgeAll.get(id);
      if (e) { e.label = ed.label; e.kind = ed.kind; e.by = r; }
    }
    const gap = [...new Set([...(v.gap || []), ...(r.gap || [])])];
    if (gap.length) for (const id of touched) nodeById.get(id).gap = { rows: gap, rule: r };
    variants.push({ id: vid, v, rule: r, touched: [...touched] });
  }
  const nodes = [...nodeById.values()].filter((n) => n.visible);
  const shown = new Map(nodes.map((n) => [n.id, n]));
  const edges = [...edgeAll.values()].filter((e) => !e.off && shown.has(e.from) && shown.has(e.to));
  // The one thing that travels: a request from the agent, to the guard and on to a place beyond.
  for (const e of edges) {
    const to = shown.get(e.to);
    const from = shown.get(e.from);
    e.request = !e.ours && ((from.zone && shown.get(from.zone) && shown.get(from.zone).zone && !from.layer) || (from.layer === 'guard' && to.kind === 'chip'));
  }
  const uniq = (key) => {
    const out = [];
    const got = new Set();
    for (const r of fired) for (const id of (r.set && r.set[key]) || []) if (!got.has(id)) { got.add(id); out.push({ id, rule: r }); }
    return out;
  };
  const verdicts = new Map();
  for (const r of fired) for (const [risk, word] of Object.entries((r.set && r.set.verdict) || {})) if (!verdicts.has(risk)) verdicts.set(risk, { word, rule: r });
  return {
    answers, fired, variants, nodes, edges,
    nodeById: shown,
    edgeById: new Map(edges.map((e) => [e.id, e])),
    checklist: uniq('checklist'),
    policy: uniq('policy'),
    verdicts,
  };
}

// A box that is neither a layer nor one of our helpers carries a description in `sub`, not a
// technical name: it is shown at the first depth (it is where "what the agent meets" appears).
export const subIsPlain = (n) => n.kind === 'box' && !n.layer;

export function diffStates(prev, next) {
  const out = [];
  if (!prev) return out;
  const same = (a, b) => a.join() === b.join();
  for (const n of next.nodes) {
    const p = prev.nodeById.get(n.id);
    if (!p) {
      const e = next.edges.find((x) => x.to === n.id) || next.edges.find((x) => x.from === n.id);
      out.push({ type: 'new', node: n, edge: e || null });
      continue;
    }
    if (!same(p.at, n.at)) out.push({ type: 'moved', node: n });
    if (p.name !== n.name) out.push({ type: 'renamed', node: n });
    else if (p.sub !== n.sub) out.push({ type: subIsPlain(n) ? 'renamed' : 'rebuilt', node: n });
  }
  for (const p of prev.nodes) if (!next.nodeById.has(p.id)) out.push({ type: 'gone', node: p });
  for (const e of next.edges) {
    const p = prev.edgeById.get(e.id);
    if (p && p.label !== e.label) out.push({ type: 'relabel', edge: e });
  }
  return out;
}

// ------------------------------------------------------------------ the grid
// A row that never holds a place, in any state, is a corridor: it is drawn at 0.6 of a row.
const metaCache = new WeakMap();
export function gridMeta(topo) {
  let m = metaCache.get(topo);
  if (m) return m;
  const cols = topo.columns;
  let rows = 0;
  for (const n of topo.nodes) rows = Math.max(rows, n.at[1] + n.at[3]);
  const has = new Array(rows).fill(false);
  const mark = (at) => { for (let r = at[1]; r < at[1] + at[3]; r++) has[r] = true; };
  for (const n of topo.nodes) if (n.kind !== 'zone') mark(n.at);
  for (const v of Object.values(topo.variants || {})) for (const at of Object.values(v.move || {})) mark(at);
  const unit = has.map((x) => (x ? 1 : 0.6));
  const top = [0];
  for (const u of unit) top.push(top[top.length - 1] + u);
  m = { cols, rows, unit, top, total: top[rows] };
  metaCache.set(topo, m);
  return m;
}

const zoneChain = (state, n) => {
  const out = [];
  for (let z = n.zone; z && !out.includes(z); z = state.nodeById.get(z) && state.nodeById.get(z).zone) out.push(z);
  return out;
};
const isGround = (n, cols) => n.kind === 'zone' && n.at[0] === 0 && n.at[2] === cols;

// ------------------------------------------------------------------ the router
class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = v[0];
    const key = k.pop(), val = v.pop();
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return top;
  }
  get size() { return this.k.length; }
}

const routeCache = new WeakMap();
function routeAll(state, meta) {
  if (routeCache.has(state)) return routeCache.get(state);
  const NX = meta.cols * Q + 1;
  const NY = meta.rows * Q + 1;
  const N = NX * NY;
  const boxes = state.nodes.filter((n) => n.kind !== 'zone');
  const walled = state.nodes.filter((n) => n.kind === 'zone' && !isGround(n, meta.cols));
  const rect = (n) => ({ x0: n.at[0] * Q, y0: n.at[1] * Q, x1: (n.at[0] + n.at[2]) * Q, y1: (n.at[1] + n.at[3]) * Q });
  const occ = Array.from({ length: N }, () => null); // [{box, border}]
  boxes.forEach((b) => {
    const r = rect(b);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const border = x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1;
      (occ[y * NX + x] || (occ[y * NX + x] = [])).push({ id: b.id, border });
    }
  });
  const wall = Array.from({ length: N }, () => null); // [zoneId]
  walled.forEach((z) => {
    const r = rect(z);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      if (x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1) (wall[y * NX + x] || (wall[y * NX + x] = [])).push(z.id);
    }
  });
  const usedH = new Uint8Array(N);
  const usedV = new Uint8Array(N);
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];

  function ports(a, b, allowed) {
    const r = rect(a);
    const out = [];
    const add = (x, y, side, mid) => {
      const i = y * NX + x;
      if (occ[i].some((o) => (o.id !== a.id && o.id !== b.id) || !o.border)) return;
      if (wall[i] && wall[i].some((z) => !allowed.has(z))) return;
      out.push({ x, y, i, side, off: Math.abs(mid) });
    };
    const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2;
    for (let x = r.x0 + 1; x < r.x1; x++) { add(x, r.y0, 'T', x - mx); add(x, r.y1, 'B', x - mx); }
    for (let y = r.y0 + 1; y < r.y1; y++) { add(r.x0, y, 'L', y - my); add(r.x1, y, 'R', y - my); }
    return out;
  }

  function one(e) {
    const a = state.nodeById.get(e.from);
    const b = state.nodeById.get(e.to);
    const za = zoneChain(state, a), zb = zoneChain(state, b);
    const allowed = new Set([...za.filter((z) => !zb.includes(z)), ...zb.filter((z) => !za.includes(z))]);
    const pa = ports(a, b, allowed);
    const pb = ports(b, a, allowed);
    const goal = new Map(pb.map((p) => [p.i, p]));
    // Two places that share a side: the path has no length. It is drawn across the gap between them.
    const shared = pa.filter((p) => goal.has(p.i));
    if (shared.length) {
      const p = shared[Math.floor((shared.length - 1) / 2)];
      return { pts: [{ x: p.x, y: p.y }], sa: p.side, sb: goal.get(p.i).side, allowed };
    }
    const S = N * 5;
    const dist = new Float32Array(S).fill(Infinity);
    const prev = new Int32Array(S).fill(-1);
    const heap = new Heap();
    for (const p of pa) { const s = p.i * 5 + 4; dist[s] = p.off * 0.35; heap.push(dist[s], s); }
    let end = -1;
    while (heap.size) {
      const s = heap.pop();
      const i = Math.floor(s / 5), d = s % 5;
      if (goal.has(i) && d !== 4) { end = s; break; }
      const x = i % NX, y = Math.floor(i / NX);
      const here = wall[i];
      for (let nd = 0; nd < 4; nd++) {
        if (d !== 4 && nd === (d + 2) % 4) continue;
        if (here && d !== 4 && nd !== d) continue; // no turning on a wall
        const px = x + DX[nd], py = y + DY[nd];
        if (px < 0 || py < 0 || px >= NX || py >= NY) continue;
        const pi = py * NX + px;
        const g = goal.get(pi);
        if (occ[pi] && !g) continue;
        if (!g && (px === 0 || py === 0 || px === NX - 1 || py === NY - 1)) continue;
        const w = wall[pi];
        if (w) {
          if (w.some((z) => !allowed.has(z))) continue;
          if (here && w.some((z) => here.includes(z))) continue; // not along a wall
        }
        const horiz = nd % 2 === 0;
        let c = 1;
        if (d !== 4 && nd !== d) c += 3;
        if (horiz ? py % 2 : px % 2) c += 0.12;
        if (horiz ? usedH[pi] : usedV[pi]) c += 6;
        if (horiz ? usedV[pi] : usedH[pi]) c += 0.6;
        if (w) c += 2;
        if (g) c += g.off * 0.35;
        const ns = pi * 5 + nd;
        const nc = dist[s] + c;
        if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = s; heap.push(nc, ns); }
      }
    }
    if (end < 0) return null;
    const pts = [];
    for (let s = end; s >= 0; s = prev[s]) { const i = Math.floor(s / 5); pts.push({ x: i % NX, y: Math.floor(i / NX), i }); }
    pts.reverse();
    for (let k = 1; k < pts.length; k++) {
      const horiz = pts[k].y === pts[k - 1].y;
      (horiz ? usedH : usedV)[pts[k].i] = 1;
      (horiz ? usedH : usedV)[pts[k - 1].i] = 1;
    }
    const first = pa.find((p) => p.i === pts[0].i);
    return { pts, sa: first.side, sb: goal.get(pts[pts.length - 1].i).side, allowed };
  }

  const order = [...state.edges].sort((p, q) => (q.request ? 1 : 0) - (p.request ? 1 : 0));
  const out = new Map();
  for (const e of order) {
    const r = one(e);
    if (!r) continue;
    // Where the path meets a wall it is allowed to cross: the only places a wall is opened.
    r.cross = [];
    for (const zid of r.allowed) {
      const z = state.nodeById.get(zid);
      if (!z || isGround(z, meta.cols)) continue;
      const zr = rect(z);
      const p = r.pts.find((q) => (q.x === zr.x0 || q.x === zr.x1 || q.y === zr.y0 || q.y === zr.y1) && q.x >= zr.x0 && q.x <= zr.x1 && q.y >= zr.y0 && q.y <= zr.y1);
      if (p) r.cross.push({ zone: zid, x: p.x, y: p.y, vertical: p.x === zr.x0 || p.x === zr.x1, edge: e });
    }
    out.set(e.id, r);
  }
  routeCache.set(state, out);
  return out;
}

// ------------------------------------------------------------------ small drawings
const GL = {
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c0-4.6 3.2-7 7.5-7s7.5 2.4 7.5 7"/>',
  agent: '<rect x="7" y="5.6" width="10" height="8" rx="1.6"/><path d="M12 5.6V3.4M4.5 20.5c0-3.4 3.2-4.8 7.5-4.8s7.5 1.4 7.5 4.8M10 9.6h.01M14 9.6h.01"/>',
  guard: '<circle cx="12" cy="9.6" r="3.4"/><path d="M7.2 7.7h9.6M8.8 7.6c.2-2.7 1.5-4 3.2-4s3 1.3 3.2 4M4.5 20.5c0-4 3.2-6.2 7.5-6.2s7.5 2.2 7.5 6.2"/>',
  rulebook: '<path d="M12 6.5c-2.6-1.6-5.4-1.9-8.5-1.2v13c3.1-.7 5.9-.4 8.5 1.2 2.6-1.6 5.4-1.9 8.5-1.2v-13c-3.1-.7-5.9-.4-8.5 1.2zM12 6.5v13M6 9.3c1.3-.1 2.5 0 3.6.4M6 12.5c1.3-.1 2.5 0 3.6.4M14.4 9.7c1.1-.4 2.3-.5 3.6-.4"/>',
  keys: '<circle cx="7.5" cy="12" r="4"/><path d="M11.5 12H21M17.5 12v3.2M20.6 12v2.4"/>',
  desk: '<path d="M3.5 6.5h17v5h-11v7h-6z"/><path d="M13.4 15.6h5.2M16 15.6v-1.4"/>',
  witness: '<rect x="5" y="3.5" width="13" height="17" rx="1"/><path d="M8 3.5v17M10.6 8h4.8M10.6 11.5h4.8M10.6 15h3"/>',
  locks: '<rect x="3.5" y="5" width="17" height="14"/><path d="M12 5v14M3.5 5L12 19M20.5 5L12 19"/>',
  fence: '<rect x="3" y="6.5" width="18" height="11"/><path d="M3 12h18M9 6.5V12M15 6.5V12M6 12v5.5M12 12v5.5M18 12v5.5"/>',
  inspector: '<circle cx="10.5" cy="10.5" r="5.6"/><path d="M14.7 14.7l5.8 5.8"/>',
  upkeep: '<path d="M3.5 10h17v3.2h-17zM6.5 13.2V20M17.5 13.2V20M9 10V6.5h6V10"/>',
  place: '<path d="M5 20V9.5L12 5l7 4.5V20zM10 20v-5.5h4V20"/>',
  noway: '<path d="M6.5 20V5h11v15M4 20h16M5 6.5l14 12"/>',
};
function glyphKey(n, state) {
  if (GL[n.id]) return n.id;
  if (n.layer && GL[n.layer]) return n.layer;
  if (n.kind === 'chip') {
    const mine = state.edges.filter((e) => e.to === n.id || e.from === n.id);
    return mine.length && mine.every((e) => e.status === 'blocked') ? 'noway' : 'place';
  }
  return '';
}
const glyph = (key) => (key ? `<svg class="pl-gl" viewBox="0 0 24 24" aria-hidden="true">${GL[key]}</svg>` : '');

const f = (n) => Math.round(n * 10) / 10;
function pathD(pts, r = 5) {
  if (pts.length < 2) return '';
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const l1 = Math.hypot(a.x - b.x, a.y - b.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.5) { d += ` L${f(b.x)} ${f(b.y)}`; continue; }
    d += ` L${f(b.x + ((a.x - b.x) * rr) / l1)} ${f(b.y + ((a.y - b.y) * rr) / l1)} Q${f(b.x)} ${f(b.y)} ${f(b.x + ((c.x - b.x) * rr) / l2)} ${f(b.y + ((c.y - b.y) * rr) / l2)}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${f(z.x)} ${f(z.y)}`;
}
const IN = { L: [1, 0], R: [-1, 0], T: [0, 1], B: [0, -1] };

// The name as it is written on the plan: the words before the colon, then before the comma,
// then the layer's one-word name. The full name is always in the label read aloud and in the card.
function nameForms(n, part, compact) {
  const full = n.name;
  const colon = full.includes(':') ? full.split(':')[0] : full;
  const comma = colon.includes(',') ? colon.split(',')[0] : colon;
  const forms = [colon];
  if (comma !== colon) forms.push(comma);
  const own = part && n.kind !== 'chip'; // a place beyond the building keeps its own name: it is not the layer's place
  if (own) forms.push(part.name);
  else if (/^(The|A|An) \S+$/.test(comma)) forms.push(comma.replace(/^(The|A|An) /, '').replace(/^./, (c) => c.toUpperCase()));
  return compact && own ? [part.name] : [...new Set(forms)];
}

let seq = 0;

export function createPlan(host, ctx) {
  const { topo, parts } = ctx;
  const meta = gridMeta(topo);
  const uid = `pl${++seq}`;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  host.classList.add('pl');
  host.innerHTML = '<svg class="pl-svg" aria-hidden="true" focusable="false"></svg><div class="pl-layer"></div>';
  const svg = host.firstChild;
  const layer = host.lastChild;
  let state = null;
  let opts = {};
  let geo = null;
  let raf = 0;
  let lastKey = '';

  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const key = `${host.clientWidth}x${host.clientHeight}`;
      if (key !== lastKey) draw();
    });
  });
  ro.observe(host);

  function update(s, o = {}) {
    state = s;
    opts = o;
    draw();
  }

  function draw() {
    const W = host.clientWidth;
    const H = host.clientHeight;
    lastKey = `${W}x${H}`;
    if (W < 120 || H < 90 || !state) return; // too small to be a plan: wait for the layout
    const compact = W / meta.cols < 50;
    host.classList.toggle('is-compact', compact);
    const WT = compact ? 5 : 7;
    const PAD = compact ? 3 : 6;
    const m = { l: 5, r: 5, t: 4, b: compact ? 20 : 24 };
    const cw = (W - m.l - m.r) / meta.cols;
    const uh = (H - m.t - m.b) / meta.total;
    const X = (c) => m.l + c * cw;
    const Y = (r) => {
      const i = Math.max(0, Math.min(Math.floor(r), meta.rows - 1));
      return m.t + (meta.top[i] + (r - i) * meta.unit[i]) * uh;
    };
    const P = (p) => ({ x: X(p.x / Q), y: Y(p.y / Q) });
    const box = (n) => ({ x: X(n.at[0]), y: Y(n.at[1]), w: X(n.at[0] + n.at[2]) - X(n.at[0]), h: Y(n.at[1] + n.at[3]) - Y(n.at[1]) });
    const routes = routeAll(state, meta);
    const changes = opts.changes || [];
    const chg = new Map();
    for (const c of changes) if (c.node && c.type !== 'gone' && !chg.has(c.node.id)) chg.set(c.node.id, c.type);
    const newEdges = new Set(changes.filter((c) => c.type === 'new' && c.edge).map((c) => c.edge.id));
    const relabelled = new Set(changes.filter((c) => c.type === 'relabel').map((c) => c.edge.id));

    const zones = state.nodes.filter((n) => n.kind === 'zone');
    const walled = zones.filter((n) => !isGround(n, meta.cols));
    const depth = (z) => zoneChain(state, z).length;
    let s = `<defs>
      <pattern id="${uid}-tile" width="${f(cw / 2)}" height="${f(uh / 2)}" patternUnits="userSpaceOnUse" x="${f(m.l)}" y="${f(m.t)}"><path d="M${f(cw / 2)} 0H0V${f(uh / 2)}" class="pl-tile"/></pattern>
      <pattern id="${uid}-own" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" class="pl-ownline"/></pattern>
    </defs>`;

    // floors
    for (const z of [...walled].sort((a, b) => depth(a) - depth(b))) {
      const b = box(z);
      const own = z.name !== z.baseName;
      if (!depth(z)) s += `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" class="pl-floor"/><rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" fill="url(#${uid}-tile)"/>`;
      else if (own) s += `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" class="pl-floor pl-floor--own"/><rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" fill="url(#${uid}-own)"/><rect x="${f(b.x + WT / 2 + 4)}" y="${f(b.y + WT / 2 + 4)}" width="${f(b.w - WT - 8)}" height="${f(b.h - WT - 8)}" class="pl-slab"/>`;
    }

    // the Inspector's round: a walked line outside the innermost room
    const room = walled.filter((z) => depth(z) > 0).sort((a, b) => depth(b) - depth(a))[0];
    const inspector = state.nodes.find((n) => n.ours && n.id === 'inspector');
    let walker = '';
    if (room && inspector && opts.patrol !== false) {
      const b = box(room);
      const o = WT / 2 + (compact ? 5 : 8);
      const x0 = b.x - o, y0 = b.y - o, x1 = b.x + b.w + o, y1 = b.y + b.h + o, r = 8;
      const d = `M${f(x0 + r)} ${f(y1)} Q${f(x0)} ${f(y1)} ${f(x0)} ${f(y1 - r)} V${f(y0 + r)} Q${f(x0)} ${f(y0)} ${f(x0 + r)} ${f(y0)} H${f(x1 - r)} Q${f(x1)} ${f(y0)} ${f(x1)} ${f(y0 + r)} V${f(y1 - r)} Q${f(x1)} ${f(y1)} ${f(x1 - r)} ${f(y1)} Z`;
      s += `<path d="${d}" class="pl-patrol"/>`;
      const g = `<circle r="7.5" class="pl-walker-bg"/><g transform="translate(-6 -6) scale(.5)" class="pl-walker-gl">${GL.inspector}</g>`;
      walker = still.matches || opts.still
        ? `<g class="pl-walker" transform="translate(${f(x0)} ${f(y1 - r - 6)})">${g}</g>`
        : `<g class="pl-walker"><animateMotion dur="48s" repeatCount="indefinite" path="${d}"/>${g}</g>`;
    }

    // openings, from the crossings of the routed paths
    const open = new Map(walled.map((z) => [z.id, []]));
    let marks = '';
    const keys = [];
    for (const [, r] of routes) {
      for (const c of r.cross) {
        const e = c.edge;
        const z = state.nodeById.get(c.zone);
        const inner = depth(z) > 0;
        const p = P(c);
        if (e.status === 'blocked') continue;
        const kind = inner ? (e.request ? 'hatch' : 'slot') : 'door';
        const g = kind === 'slot' ? (compact ? 3 : 4) : Math.min(compact ? 7 : 11, cw * 0.19);
        open.get(c.zone).push({ at: c.vertical ? p.y : p.x, vertical: c.vertical, line: c.vertical ? p.x : p.y, g });
        const zb = box(z);
        // which way is inside: toward the middle of the zone
        const inx = c.vertical ? (p.x < zb.x + zb.w / 2 ? 1 : -1) : 0;
        const iny = c.vertical ? 0 : p.y < zb.y + zb.h / 2 ? 1 : -1;
        const tx = c.vertical ? 0 : 1, ty = c.vertical ? 1 : 0; // along the wall
        if (kind === 'door' && r.pts.length === 1) {
          const j = compact ? 4 : 6;
          for (const sgn of [-1, 1]) {
            const jx = p.x + tx * g * sgn, jy = p.y + ty * g * sgn;
            marks += `<path d="M${f(jx - (c.vertical ? j : 0))} ${f(jy - (c.vertical ? 0 : j))}L${f(jx + (c.vertical ? j : 0))} ${f(jy + (c.vertical ? 0 : j))}" class="pl-jamb pl-jamb--door"/>`;
          }
        } else if (kind === 'door') {
          const hx = p.x - tx * g, hy = p.y - ty * g; // hinge
          const lx = hx + inx * 2 * g, ly = hy + iny * 2 * g; // leaf tip
          const ex = p.x + tx * g, ey = p.y + ty * g;
          const sweep = (tx * iny - ty * inx) > 0 ? 0 : 1;
          marks += `<path d="M${f(hx)} ${f(hy)}L${f(lx)} ${f(ly)}" class="pl-leaf"/><path d="M${f(lx)} ${f(ly)}A${f(2 * g)} ${f(2 * g)} 0 0 ${sweep} ${f(ex)} ${f(ey)}" class="pl-swing"/>`;
          if (e.key) keys.push({ x: p.x + inx * (compact ? 13 : 19), y: p.y + iny * (compact ? 13 : 19) });
        } else if (kind === 'hatch') {
          const j = compact ? 5 : 7;
          for (const sgn of [-1, 1]) {
            const jx = p.x + tx * g * sgn, jy = p.y + ty * g * sgn;
            marks += `<path d="M${f(jx - (c.vertical ? j : 0))} ${f(jy - (c.vertical ? 0 : j))}L${f(jx + (c.vertical ? j : 0))} ${f(jy + (c.vertical ? 0 : j))}" class="pl-jamb"/>`;
          }
        } else {
          marks += `<path d="M${f(p.x - tx * g)} ${f(p.y - ty * g)}L${f(p.x + tx * g)} ${f(p.y + ty * g)}" class="pl-slot"/>`;
        }
      }
    }

    // walls, cut at the openings
    for (const z of [...walled].sort((a, b) => depth(a) - depth(b))) {
      const b = box(z);
      const inner = depth(z) > 0;
      const fence = state.nodes.find((n) => n.layer === 'fence' && n.zone === z.id);
      const unproven = inner && fence && fence.name !== fence.baseName;
      const cls = `pl-wall ${inner ? 'pl-wall--room' : 'pl-wall--house'}${unproven ? ' is-unproven' : ''}${z.name !== z.baseName ? ' is-own' : ''}${opts.active && opts.active === z.layer ? ' is-active' : ''}`;
      const sides = [
        { v: false, line: b.y, a: b.x, z: b.x + b.w },
        { v: false, line: b.y + b.h, a: b.x, z: b.x + b.w },
        { v: true, line: b.x, a: b.y, z: b.y + b.h },
        { v: true, line: b.x + b.w, a: b.y, z: b.y + b.h },
      ];
      let d = '';
      for (const sd of sides) {
        const cuts = open.get(z.id).filter((o) => o.vertical === sd.v && Math.abs(o.line - sd.line) < 0.6).sort((p, q) => p.at - q.at);
        let from = sd.a - WT / 2;
        const seg = (a, zz) => { if (zz - a > 0.5) d += sd.v ? `M${f(sd.line)} ${f(a)}V${f(zz)}` : `M${f(a)} ${f(sd.line)}H${f(zz)}`; };
        for (const c of cuts) { seg(from, c.at - c.g); from = c.at + c.g; }
        seg(from, sd.z + WT / 2);
      }
      s += `<path d="${d}" class="${cls}" stroke-width="${WT}"/>`;
      if (!inner) s += `<path d="${d}" class="pl-wall-core" stroke-width="${WT - 2.6}"/>`;
    }
    s += marks;

    // paths
    const dotAt = {};
    for (const e of state.edges) {
      const r = routes.get(e.id);
      if (!r) continue;
      const a = state.nodeById.get(e.from), b = state.nodeById.get(e.to);
      let pts = r.pts.map(P);
      const ia = IN[r.sa], ib = IN[r.sb];
      const start = { x: pts[0].x + ia[0] * PAD, y: pts[0].y + ia[1] * PAD };
      const lastP = pts[pts.length - 1];
      let end = { x: lastP.x + ib[0] * PAD, y: lastP.y + ib[1] * PAD };
      const blocked = e.status === 'blocked';
      const wallCut = blocked && r.cross.length ? P(r.cross[0]) : null;
      if (wallCut) {
        // a refused path stops short of the wall it would have had to pass
        const k = pts.findIndex((p) => Math.abs(p.x - wallCut.x) < 0.1 && Math.abs(p.y - wallCut.y) < 0.1);
        pts = pts.slice(0, k + 1);
        const before = pts.length > 1 ? pts[pts.length - 2] : start;
        const dx = Math.sign(wallCut.x - before.x), dy = Math.sign(wallCut.y - before.y);
        end = { x: wallCut.x - dx * (WT / 2 + 4), y: wallCut.y - dy * (WT / 2 + 4) };
        pts = pts.slice(0, -1);
      }
      const all = [start, ...pts.slice(wallCut ? 0 : 0, pts.length), end].filter((p, i, arr) => !i || Math.hypot(p.x - arr[i - 1].x, p.y - arr[i - 1].y) > 0.3);
      // drop collinear points
      const line = all.filter((p, i) => {
        if (!i || i === all.length - 1) return true;
        const q = all[i - 1], n = all[i + 1];
        return !((q.x === p.x && p.x === n.x) || (q.y === p.y && p.y === n.y));
      });
      if (line.length < 2) continue;
      const d = pathD(line);
      const len = line.reduce((t, p, i) => (i ? t + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) : 0), 0);
      const cls = ['pl-route', e.request ? 'is-request' : '', e.ours ? 'is-ours' : '', `is-${e.status}`, newEdges.has(e.id) || relabelled.has(e.id) ? 'is-new' : '', len < 20 ? 'is-tie' : ''].filter(Boolean).join(' ');
      let heads = '';
      const head = (tip, from) => {
        const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
        const L = compact ? 4.5 : 6, wdt = 0.5;
        const p1 = { x: tip.x - L * Math.cos(ang - wdt), y: tip.y - L * Math.sin(ang - wdt) };
        const p2 = { x: tip.x - L * Math.cos(ang + wdt), y: tip.y - L * Math.sin(ang + wdt) };
        return `<path d="M${f(p1.x)} ${f(p1.y)}L${f(tip.x)} ${f(tip.y)}L${f(p2.x)} ${f(p2.y)}" class="pl-head"/>`;
      };
      const z1 = line[line.length - 1], z0 = line[line.length - 2];
      if (blocked) {
        const horiz = Math.abs(z1.x - z0.x) > Math.abs(z1.y - z0.y);
        const bx = z1.x, by = z1.y, hb = compact ? 4.5 : 6;
        heads += `<path d="M${f(bx - (horiz ? 0 : hb))} ${f(by - (horiz ? hb : 0))}L${f(bx + (horiz ? 0 : hb))} ${f(by + (horiz ? hb : 0))}" class="pl-bar"/>`;
      } else if (len >= 20) {
        heads += head(z1, z0);
        if (e.kind === 'two') heads += head(line[0], line[1]);
      } else {
        heads += `<circle cx="${f((line[0].x + z1.x) / 2)}" cy="${f((line[0].y + z1.y) / 2)}" r="1.9" class="pl-knot"/>`;
      }
      s += `<g class="${cls}" data-edge="${esc(e.id)}"><path d="${d}" class="pl-line" data-route="${esc(e.id)}"/>${heads}<path d="${d}" class="pl-hit"/></g>`;
      if (e.request && !blocked && a.zone === (room && room.id)) {
        const c = r.cross.find((x) => x.zone === room.id);
        if (c) Object.assign(dotAt, P(c));
      }
      r.px = line;
      void b;
    }
    // "the real key is added here": a key rides the path just inside the door it will leave by
    for (const k of keys) s += `<g class="pl-keytag" transform="translate(${f(k.x)} ${f(k.y)})"><circle r="${compact ? 6 : 8.5}"/><g transform="translate(${compact ? -4.8 : -6.6} ${compact ? -4.8 : -6.6}) scale(${compact ? 0.4 : 0.55})">${GL.keys}</g></g>`;
    s += walker;
    s += `<g class="pl-dot"${dotAt.x === undefined || opts.dot === false ? ' hidden' : ''} transform="translate(${f(dotAt.x || 0)} ${f(dotAt.y || 0)})"><circle r="9" class="pl-halo"/><circle r="4.2" class="pl-core"/></g>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;

    // ---- places and titles, as real text over the drawing
    let hmt = '';
    const taken = [];
    for (const z of zones) {
      const b = box(z);
      const part = z.layer && parts.get(z.layer);
      const ground = isGround(z, meta.cols);
      const d = depth(z);
      let style;
      if (ground) style = `left:${f(b.x + 4)}px;top:${f(b.y + 2)}px;max-width:${f(b.w - 8)}px`;
      else if (!d) style = `left:${f(b.x)}px;top:${f(b.y + b.h + WT / 2 + 3)}px;max-width:${f(b.w)}px`;
      else {
        // inside the room, in its first row, on the side the hatch path leaves free
        const rowH = Y(z.at[1] + 1) - Y(z.at[1]);
        const xs = [];
        for (const e of state.edges) {
          const r = routes.get(e.id);
          if (!r || !r.px) continue;
          for (let i = 1; i < r.px.length; i++) {
            const p = r.px[i - 1], q = r.px[i];
            const top = Math.min(p.y, q.y), bot = Math.max(p.y, q.y);
            if (bot > b.y + 2 && top < b.y + rowH - 2) for (const x of [p.x, q.x]) if (x > b.x + 2 && x < b.x + b.w - 2) xs.push(x);
          }
        }
        const cut = xs.length ? xs.reduce((a, c) => a + c, 0) / xs.length : b.x;
        const leftRoom = cut - b.x, rightRoom = b.x + b.w - cut;
        const right = rightRoom >= leftRoom;
        const x0 = right ? Math.max(cut + 10, b.x + WT) : b.x + WT;
        const wd = right ? b.x + b.w - WT - x0 : cut - 10 - x0;
        style = `left:${f(x0)}px;top:${f(b.y + WT / 2 + 3)}px;width:${f(wd)}px;max-height:${f(rowH - WT / 2 - 4)}px;justify-content:${right ? 'flex-end' : 'flex-start'};text-align:${right ? 'right' : 'left'}`;
        taken.push({ x: x0, y: b.y, w: wd, h: rowH });
      }
      const tag = chg.get(z.id);
      const showSub = opts.detail && !compact;
      const ztag = tag === 'renamed' ? 'changed' : tag === 'rebuilt' ? (opts.detail ? 'changed' : '') : tag || '';
      const inner = `${part ? `<i class="pl-n">${part.n}</i>` : ''}<span class="pl-zt-t">${esc(z.name)}${showSub ? ` <span class="pl-sub">${esc(z.sub)}</span>` : ''}</span>${z.gap ? '<em class="pl-gapflag" title="The docs leave a gap here">?</em>' : ''}${ztag ? `<em class="pl-flag">${ztag}</em>` : ''}`;
      const cls = `pl-zt pl-zt--${ground ? 'ground' : d ? 'room' : 'house'}${ztag ? ' is-changed' : ''}${opts.active === z.layer && z.layer ? ' is-active' : ''}`;
      hmt += z.layer || z.rows
        ? `<button type="button" class="${cls}" style="${style}" data-node="${esc(z.id)}" data-short="${esc(z.name.split(':')[0])}" aria-label="${esc((part ? `Layer ${part.n}. ` : '') + z.name)}">${inner}</button>`
        : `<p class="${cls}" style="${style}">${inner}</p>`;
    }
    for (const n of state.nodes) {
      if (n.kind === 'zone') continue;
      const b = box(n);
      const part = n.layer && parts.get(n.layer);
      const tall = b.h - 2 * PAD > 62 || (compact && b.h - 2 * PAD > 30);
      const tag = chg.get(n.id);
      const cls = ['pl-node', `pl-${n.kind}`, tall ? 'is-tall' : '', n.ours ? 'is-ours' : '', n.gap ? 'is-gap' : '', tag ? `is-${tag === 'new' ? 'new' : 'changed'}` : '',
        opts.active ? (opts.active === n.layer ? 'is-active' : 'is-dim') : ''].filter(Boolean).join(' ');
      const forms = nameForms(n, part, compact);
      const sub = (opts.detail || subIsPlain(n)) && !compact ? n.sub : '';
      const flagWord = tag === 'new' ? 'new' : tag === 'moved' ? 'moved' : tag === 'renamed' ? 'changed' : tag === 'rebuilt' && opts.detail ? 'changed' : '';
      hmt += `<button type="button" class="${cls}" data-node="${esc(n.id)}" data-forms="${esc(JSON.stringify(forms))}" aria-label="${esc((part ? `Layer ${part.n}. ` : '') + n.name)}"
        style="left:${f(b.x + PAD)}px;top:${f(b.y + PAD)}px;width:${f(b.w - 2 * PAD)}px;height:${f(b.h - 2 * PAD)}px">
        ${part ? `<i class="pl-n">${part.n}</i>` : ''}<span class="pl-in">${glyph(glyphKey(n, state))}<span class="pl-tx"><span class="pl-t">${esc(forms[0])}</span>${sub ? `<span class="pl-sub${subIsPlain(n) ? ' is-plain' : ''}">${esc(sub)}</span>` : ''}</span></span>
        ${n.ours ? '<em class="pl-ours">ours</em>' : ''}${n.gap ? '<em class="pl-gapflag" title="The docs leave a gap here">?</em>' : ''}${flagWord ? `<em class="pl-flag">${flagWord}</em>` : ''}</button>`;
      taken.push({ x: b.x, y: b.y, w: b.w, h: b.h });
    }
    // what has just left the plan stays for one answer, as a ghost
    for (const c of changes) {
      if (c.type !== 'gone' || c.node.kind === 'zone') continue;
      const b = box(c.node);
      const free = !state.nodes.some((n) => n.kind !== 'zone' && n.at[0] < c.node.at[0] + c.node.at[2] && c.node.at[0] < n.at[0] + n.at[2] && n.at[1] < c.node.at[1] + c.node.at[3] && c.node.at[1] < n.at[1] + n.at[3]);
      if (!free) continue;
      hmt += `<p class="pl-ghost" style="left:${f(b.x + PAD)}px;top:${f(b.y + PAD)}px;width:${f(b.w - 2 * PAD)}px;height:${f(b.h - 2 * PAD)}px"><span>${esc(nameForms(c.node, c.node.layer && parts.get(c.node.layer), compact)[0])}</span><em class="pl-flag">gone</em></p>`;
      taken.push({ x: b.x, y: b.y, w: b.w, h: b.h });
    }
    // handwritten notes beside the request's own paths, where there is room for them
    if (!compact && opts.annotate !== false) {
      for (const e of state.edges) {
        if (!e.request && e.to !== (state.nodes.find((n) => n.layer === 'guard') || {}).id) continue;
        if (!e.request && !(state.nodeById.get(e.from).layer === 'keys')) continue;
        const r = routes.get(e.id);
        if (!r || !r.px) continue;
        const line = r.px;
        let best = null;
        for (let i = 1; i < line.length; i++) {
          const L = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
          if (!best || L > best.L) best = { L, a: line[i - 1], b: line[i] };
        }
        const vert = Math.abs(best.a.x - best.b.x) < 1;
        const text = e.label;
        const wd = Math.min(190, Math.max(96, text.length * 3.5));
        const lines = Math.ceil((text.length * 6.5) / wd);
        const ht = lines * 17 + 2;
        const cands = [];
        for (const k of [0.5, 0.25, 0.75, 0.15, 0.85]) {
          const mid = { x: best.a.x + (best.b.x - best.a.x) * k, y: best.a.y + (best.b.y - best.a.y) * k };
          if (vert) cands.push({ x: mid.x + 9, y: mid.y - ht / 2, al: 'left' }, { x: mid.x - 9 - wd, y: mid.y - ht / 2, al: 'right' });
          else cands.push({ x: mid.x - wd / 2, y: mid.y - ht - 5, al: 'center' }, { x: mid.x - wd / 2, y: mid.y + 6, al: 'center' });
        }
        const tb = box(state.nodeById.get(e.to));
        cands.push({ x: tb.x + tb.w + 6, y: tb.y + tb.h / 2 - ht / 2, al: 'left' }, { x: tb.x - 6 - wd, y: tb.y + tb.h / 2 - ht / 2, al: 'right' });
        const hitWall = (c) => walled.some((z) => {
          const zb = box(z);
          const crossX = (v) => c.x < v + WT && c.x + wd > v - WT && c.y < zb.y + zb.h && c.y + ht > zb.y;
          const crossY = (v) => c.y < v + WT && c.y + ht > v - WT && c.x < zb.x + zb.w && c.x + wd > zb.x;
          return crossX(zb.x) || crossX(zb.x + zb.w) || crossY(zb.y) || crossY(zb.y + zb.h);
        });
        const ok = (c) => c.x >= 2 && c.y >= 2 && c.x + wd <= W - 2 && c.y + ht <= H - m.b && !hitWall(c)
          && !taken.some((t) => c.x < t.x + t.w - 2 && t.x < c.x + wd - 2 && c.y < t.y + t.h - 2 && t.y < c.y + ht - 2);
        const c = cands.find(ok);
        if (!c) continue;
        taken.push({ x: c.x, y: c.y, w: wd, h: ht });
        hmt += `<p class="pl-hand${relabelled.has(e.id) || newEdges.has(e.id) ? ' is-new' : ''}${e.request ? '' : ' is-ink'}" style="left:${f(c.x)}px;top:${f(c.y)}px;width:${f(wd)}px;text-align:${c.al}">${esc(text)}</p>`;
      }
    }
    layer.innerHTML = hmt;

    // a room title that does not fit its row keeps the words before the colon; the card has the rest
    for (const el of layer.querySelectorAll('.pl-zt--room')) {
      const t = el.querySelector('.pl-zt-t');
      const short = el.dataset.short;
      if (t && short && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) t.textContent = short;
    }
    // fit every name to its place: shorter forms first, then smaller type, then the drawing alone
    for (const el of layer.querySelectorAll('.pl-node')) {
      const forms = JSON.parse(el.dataset.forms);
      const t = el.querySelector('.pl-t');
      const sub = el.querySelector('.pl-sub');
      const inn = el.querySelector('.pl-in');
      const over = () => inn.scrollHeight > inn.clientHeight + 1 || inn.scrollWidth > inn.clientWidth + 1;
      let done = false;
      for (const withSub of sub ? [true, false] : [false]) {
        if (sub) sub.hidden = !withSub;
        for (const form of forms) {
          t.textContent = form;
          for (const tight of [false, true]) {
            el.classList.toggle('is-tight', tight);
            if (!over()) { done = true; break; }
          }
          if (done) break;
        }
        if (done) break;
      }
      // before a bare drawing: the word without its drawing, then two short lines of small type
      for (const last of ['is-word', 'is-tiny']) {
        if (done) break;
        el.classList.add(last);
        for (const form of forms) { t.textContent = form; if (!over()) { done = true; break; } }
        if (!done) el.classList.remove(last);
      }
      if (!done) el.classList.add('is-bare');
    }
    geo = { W, H, X, Y, box, routes, compact };
    if (ctx.onDraw) ctx.onDraw(api);
  }

  // ---- pointing, focusing, tapping
  const nodeOf = (t) => (t instanceof Element ? t.closest('[data-node]') : null);
  const edgeOf = (t) => (t instanceof Element ? t.closest('[data-edge]') : null);
  const send = (kind, el, type) => {
    if (!state || !ctx.on) return;
    const item = kind === 'node' ? state.nodeById.get(el.dataset.node) : state.edgeById.get(el.dataset.edge);
    if (item) ctx.on(kind, item, el, type, state);
  };
  host.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const n = nodeOf(e.target);
    if (n) return send('node', n, 'enter');
    const g = edgeOf(e.target);
    if (g) { g.classList.add('is-hover'); send('edge', g, 'enter'); }
  });
  host.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    const n = nodeOf(e.target);
    if (n) return send('node', n, 'leave');
    const g = edgeOf(e.target);
    if (g) { g.classList.remove('is-hover'); send('edge', g, 'leave'); }
  });
  host.addEventListener('focusin', (e) => { const n = nodeOf(e.target); if (n && n.matches(':focus-visible')) send('node', n, 'enter'); });
  host.addEventListener('focusout', (e) => { const n = nodeOf(e.target); if (n) send('node', n, 'leave'); });
  host.addEventListener('click', (e) => {
    const n = nodeOf(e.target);
    if (n) return send('node', n, 'click');
    const g = edgeOf(e.target);
    if (g) send('edge', g, 'click');
  });

  const api = {
    el: host,
    update,
    redraw: draw,
    get state() { return state; },
    geo: () => geo,
    route: (id) => svg.querySelector(`[data-route="${id}"]`),
    edgeEl: (id) => svg.querySelector(`[data-edge="${id}"]`),
    nodeEl: (id) => layer.querySelector(`[data-node="${id}"]`),
    dot(x, y, on = true) {
      const g = svg.querySelector('.pl-dot');
      if (!g) return;
      if (on) { g.removeAttribute('hidden'); g.setAttribute('transform', `translate(${f(x)} ${f(y)})`); } else g.setAttribute('hidden', '');
    },
    pause(off) { if (off) svg.pauseAnimations(); else svg.unpauseAnimations(); },
    destroy() { ro.disconnect(); },
  };
  return api;
}

// ------------------------------------------------------------------ the thumbnail
export function miniPlan(topo, state, hi = [], title = '') {
  const meta = gridMeta(topo);
  const U = 10;
  const X = (c) => c * U;
  const Y = (r) => { const i = Math.min(Math.floor(r), meta.rows - 1); return (meta.top[i] + (r - i) * meta.unit[i]) * U; };
  const set = new Set(hi);
  let s = '';
  const zones = state.nodes.filter((n) => n.kind === 'zone' && !isGround(n, meta.cols));
  for (const z of zones.sort((a, b) => zoneChain(state, a).length - zoneChain(state, b).length)) {
    const inner = zoneChain(state, z).length > 0;
    const fence = state.nodes.find((n) => n.layer === 'fence' && n.zone === z.id);
    const dashed = inner && ((fence && fence.name !== fence.baseName) || false);
    s += `<rect x="${f(X(z.at[0]))}" y="${f(Y(z.at[1]))}" width="${f(z.at[2] * U)}" height="${f(Y(z.at[1] + z.at[3]) - Y(z.at[1]))}" class="mp-zone${inner ? ' mp-room' : ''}${set.has(z.id) ? ' is-hi' : ''}${dashed ? ' is-unproven' : ''}"/>`;
  }
  for (const n of state.nodes) {
    if (n.kind === 'zone') continue;
    const y = Y(n.at[1]);
    s += `<rect x="${f(X(n.at[0]) + 1.3)}" y="${f(y + 1.3)}" width="${f(n.at[2] * U - 2.6)}" height="${f(Y(n.at[1] + n.at[3]) - y - 2.6)}" class="mp-node${set.has(n.id) ? ' is-hi' : ''}${n.ours ? ' is-ours' : ''}"/>`;
  }
  return `<svg class="mp" viewBox="-2 -2 ${meta.cols * U + 4} ${f(meta.total * U + 4)}" ${title ? `role="img" aria-label="${esc(title)}"` : 'aria-hidden="true"'}>${s}</svg>`;
}
