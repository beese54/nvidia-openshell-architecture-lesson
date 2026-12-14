// The live diagram: the topology of situation.json, drawn for one set of answers.
//
//   const dg = createDiagram(host, { layers });   layers: Map(layer id -> { n, name })
//   dg.update(setup, change);                     setup from resolveSetup(), change from diffSetups()
//   dg.highlight(setOfLayerIds | null);           ink the parts that belong to those layers
//
// Boxes are HTML placed on the file's own 12-column grid (zones are subgrids, so a zone really
// holds its parts). Lines are routed along the gaps of that grid and drawn in one SVG behind the
// boxes. On a narrow screen the same parts are stacked inside their zones and each part lists its
// lines when it is opened, because twelve columns of readable text do not fit a phone.

import { esc, tip, rowsHtml } from './lib.js';

const NS = 'http://www.w3.org/2000/svg';
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

const head = (name) => String(name).split(': ')[0];
const tail = (name) => String(name).split(': ').slice(1).join(': ');

export function createDiagram(host, ctx) {
  host.classList.add('dg');
  let setup = null;
  let change = null;
  let lit = null;
  let els = new Map(); // node id -> element
  let edgeEls = new Map();
  let frame = 0;

  const inZone = (n, zid) => {
    for (let z = n.zone; z; z = (setup.nodeById.get(z) || {}).zone) if (z === zid) return true;
    return false;
  };

  function nodeTip(n) {
    const layer = n.layer && ctx.layers.get(n.layer);
    const links = setup.edges.filter((e) => e.from === n.id || e.to === n.id);
    const kind = layer ? `Layer ${layer.n} · ${layer.name}` : n.kind === 'zone' ? 'A place' : n.ours ? 'Added by this project' : n.kind === 'chip' ? 'A place the agent may reach' : 'A part of the picture';
    return () => `<span class="note-term">${esc(kind)}</span>
      <span class="note-text">${esc(n.name)}</span>
      <span class="pop-sub"><i>Technical name</i>${esc(n.sub)}</span>
      ${n.ours ? '<span class="pop-flag pop-flag--ours">Our addition, not part of OpenShell.</span>' : ''}
      ${n.gap ? '<span class="pop-flag pop-flag--gap">The docs leave this open.</span>' : ''}
      ${links.length ? `<ul class="pop-links">${links.map((e) => `<li><b>${esc(head(setup.nodeById.get(e.from === n.id ? e.to : e.from).name))}</b> ${esc(e.label)}</li>`).join('')}</ul>` : ''}
      ${rowsHtml(n.rows || [], n.gapRows || [])}`;
  }

  function build() {
    host.replaceChildren();
    els = new Map();
    edgeEls = new Map();
    const nodes = setup.nodes.slice().sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
    const rows = Math.max(...nodes.map((n) => n.at[1] + n.at[3]));
    // A row that holds a box is as tall as its text needs; a row that only starts a zone, or
    // holds nothing, is a narrow lane for the lines.
    const kinds = Array.from({ length: rows }, (_, r) => (nodes.some((n) => n.kind !== 'zone' && n.at[1] <= r && r < n.at[1] + n.at[3]) ? 'minmax(var(--dg-row), auto)' : 'var(--dg-lane)'));
    host.style.gridTemplateRows = kinds.join(' ');
    host.style.setProperty('--dg-rows', rows);

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'dg-lines');
    svg.setAttribute('aria-hidden', 'true');
    host.appendChild(svg);

    const place = (n, el, parent) => {
      const p = parent ? setup.nodeById.get(parent) : null;
      const [c, r, w, hgt] = n.at;
      el.style.gridColumn = `${c - (p ? p.at[0] : 0) + 1} / span ${w}`;
      el.style.gridRow = `${r - (p ? p.at[1] : 0) + 1} / span ${hgt}`;
    };
    const make = (n) => {
      const layer = n.layer && ctx.layers.get(n.layer);
      let el;
      if (n.kind === 'zone') {
        el = document.createElement('div');
        el.className = `dg-zone${n.layer ? ' is-wall' : ''}${nodes.some((x) => x.kind === 'zone' && x.zone === n.id) ? ' has-zone' : ''}`;
        const lg = document.createElement('button');
        lg.type = 'button';
        lg.className = 'dg-legend';
        lg.innerHTML = `${layer ? `<span class="dg-n">${layer.n}</span>` : ''}<span class="dg-name">${esc(head(n.name))}</span><span class="dg-sub">${esc(n.sub)}</span>`;
        lg.dataset.tip = '1';
        tip(lg, nodeTip(n));
        el.appendChild(lg);
        el.legend = lg;
      } else {
        el = document.createElement('button');
        el.type = 'button';
        el.className = `dg-node dg-${n.kind}${n.at[2] >= 3 ? ' is-wide' : ''}`;
        el.innerHTML = `<span class="dg-in">${layer ? `<span class="dg-n">${layer.n}</span>` : ''}<span class="dg-name">${esc(head(n.name))}</span>${tail(n.name) ? `<span class="dg-tail">${esc(tail(n.name))}</span>` : ''}<span class="dg-sub">${esc(n.sub)}</span></span>${n.ours ? '<span class="dg-ours">ours</span>' : ''}`;
        el.dataset.tip = '1';
        tip(el, nodeTip(n));
      }
      el.dataset.node = n.id;
      if (n.layer) el.dataset.layer = n.layer;
      if (n.ours) el.classList.add('is-ours');
      if (n.gap) el.classList.add('is-gap');
      const how = change && change.nodes.get(n.id);
      if (how) el.classList.add('is-changed', `is-${how}`);
      els.set(n.id, el);
      return el;
    };
    for (const n of nodes) {
      const el = make(n);
      const parent = n.zone && els.get(n.zone) ? n.zone : null;
      place(n, el, parent);
      (parent ? els.get(parent) : host).appendChild(el);
    }
    // A zone's name sits on its border, at the corner the lines leave alone.
    for (const z of nodes.filter((n) => n.kind === 'zone')) {
      const cross = { top: [], bottom: [] };
      for (const e of setup.edges) {
        const a = setup.nodeById.get(e.from);
        const b = setup.nodeById.get(e.to);
        const ain = inZone(a, z.id);
        const bin = inZone(b, z.id);
        if (ain === bin) continue;
        const [inner, outer] = ain ? [a, b] : [b, a];
        if (outer.at[1] + outer.at[3] <= z.at[1]) cross.top.push(inner);
        else if (outer.at[1] >= z.at[1] + z.at[3]) cross.bottom.push(inner);
      }
      let corner = 'tl';
      const zel = els.get(z.id);
      // The lowest place keeps its border clear of its last row of boxes, and is named there.
      if (z.at[1] + z.at[3] === rows && z.at[1] > 0) {
        zel.classList.add('is-foot');
        corner = 'bl';
      } else if (z.at[1] === 0) corner = 'tl';
      else if (cross.top.length && !cross.bottom.length) corner = 'bl';
      else if (cross.top.length && cross.bottom.length) {
        const mid = z.at[0] + z.at[2] / 2;
        const mean = cross.top.reduce((s, n) => s + n.at[0] + n.at[2] / 2, 0) / cross.top.length;
        corner = mean < mid ? 'tr' : 'tl';
      }
      zel.legend.classList.add('is-' + corner);
    }
    applyLit();
    schedule();
  }

  /* ---------------------------------------------------------------- lines */

  function route(e, used) {
    const nodes = setup.nodes;
    const boxes = nodes.filter((n) => n.kind !== 'zone');
    const a = setup.nodeById.get(e.from);
    const b = setup.nodeById.get(e.to);
    const rows = Math.max(...nodes.map((n) => n.at[1] + n.at[3]));
    const MX = 24;
    const MY = rows * 2;
    const rect = (n) => [n.at[0] * 2, n.at[1] * 2, (n.at[0] + n.at[2]) * 2, (n.at[1] + n.at[3]) * 2];
    const rects = boxes.map(rect);
    const zones = nodes.filter((n) => n.kind === 'zone').map((z) => ({ r: rect(z), mine: inZone(a, z.id) || inZone(b, z.id) }));
    const blocked = (x, y) => rects.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3]);
    const cost = (x, y, d) => {
      let c = 1;
      if (rects.some((r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])) c += 0.35; // hugging a box
      for (const z of zones) {
        const r = z.r;
        const inside = x > r[0] && x < r[2] && y > r[1] && y < r[3];
        if (inside && !z.mine) c += 6; // someone else's zone
        const onV = (x === r[0] || x === r[2]) && y >= r[1] && y <= r[3];
        const onH = (y === r[1] || y === r[3]) && x >= r[0] && x <= r[2];
        if ((onV && d % 2 === 0) || (onH && d % 2 === 1)) c += 1.2; // running along a wall
      }
      return c;
    };
    const border = (n) => {
      const [x0, y0, x1, y1] = rect(n);
      const out = [];
      for (let x = x0 + 1; x < x1; x++) out.push([x, y0, 0, Math.abs(x - (x0 + x1) / 2)], [x, y1, 2, Math.abs(x - (x0 + x1) / 2)]);
      for (let y = y0 + 1; y < y1; y++) out.push([x1, y, 1, Math.abs(y - (y0 + y1) / 2)], [x0, y, 3, Math.abs(y - (y0 + y1) / 2)]);
      return out; // [x, y, outward direction, distance from the middle of that side]
    };
    const goal = new Map(); // "x,y" -> the direction a line must be moving in to enter there
    for (const [x, y, d] of border(b)) goal.set(`${x},${y}`, (d + 2) % 4);
    const key = (x, y, d) => (y * (MX + 1) + x) * 4 + d;
    const dist = new Map();
    const from = new Map();
    const heap = [];
    const push = (item) => {
      heap.push(item);
      for (let i = heap.length - 1; i > 0; ) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    for (const [x, y, d, off] of border(a)) {
      const k = key(x, y, d);
      dist.set(k, off * 0.12);
      push([off * 0.12, x, y, d]);
    }
    let end = null;
    while (heap.length) {
      const [c, x, y, d] = pop();
      const k = key(x, y, d);
      if (c > dist.get(k)) continue;
      if (goal.get(`${x},${y}`) === d) {
        end = k;
        break;
      }
      for (let nd = 0; nd < 4; nd++) {
        if ((nd + 2) % 4 === d) continue;
        // The first move leaves the box straight out of its side.
        if (!from.has(k) && nd !== d) continue;
        const nx = x + DIRS[nd][0];
        const ny = y + DIRS[nd][1];
        if (nx < 0 || ny < 0 || nx > MX || ny > MY || blocked(nx, ny)) continue;
        const seg = nd === 1 || nd === 2 ? `${x},${y},${nd}` : `${nx},${ny},${(nd + 2) % 4}`;
        const nc = c + cost(nx, ny, nd) + (nd !== d ? 2.4 : 0) + (used.has(seg) ? 0.7 : 0);
        const nk = key(nx, ny, nd);
        if (nc < (dist.has(nk) ? dist.get(nk) : Infinity)) {
          dist.set(nk, nc);
          from.set(nk, k);
          push([nc, nx, ny, nd]);
        }
      }
    }
    if (end === null) return null;
    const pts = [];
    for (let k = end; k !== undefined; k = from.get(k)) {
      const d = k % 4;
      const cell = (k - d) / 4;
      pts.unshift([cell % (MX + 1), Math.floor(cell / (MX + 1)), d]);
    }
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1];
      const nd = pts[i][2];
      used.add(nd === 1 || nd === 2 ? `${x},${y},${nd}` : `${pts[i][0]},${pts[i][1]},${(nd + 2) % 4}`);
    }
    return pts;
  }

  function drawLines() {
    frame = 0;
    const svg = host.querySelector('.dg-lines');
    if (!svg || !setup) return;
    svg.replaceChildren();
    edgeEls = new Map();
    const stacked = getComputedStyle(host).display !== 'grid';
    host.classList.toggle('is-stacked', stacked);
    if (stacked) return;
    const box = host.getBoundingClientRect();
    const cs = getComputedStyle(host);
    const gx = parseFloat(cs.columnGap) || 0;
    const gy = parseFloat(cs.rowGap) || 0;
    const tracks = cs.gridTemplateRows.split(' ').map(parseFloat);
    const cw = (box.width - 11 * gx) / 12;
    const tops = [];
    let y = 0;
    for (const t of tracks) {
      tops.push(y);
      y += t + gy;
    }
    const px = (X) => (X % 2 ? ((X - 1) / 2) * (cw + gx) + cw / 2 : Math.max(-5, Math.min(box.width + 5, (X / 2) * (cw + gx) - gx / 2)));
    const py = (Y) => {
      if (Y % 2) return tops[(Y - 1) / 2] + tracks[(Y - 1) / 2] / 2;
      const r = Y / 2;
      return r <= 0 ? -4 : r >= tracks.length ? tops[tracks.length - 1] + tracks[tracks.length - 1] + 4 : tops[r] - gy / 2;
    };
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    svg.setAttribute('width', box.width);
    svg.setAttribute('height', box.height);
    const rectOf = (id) => {
      const r = els.get(id).getBoundingClientRect();
      return { l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top };
    };
    const centre = (n) => [n.at[0] + n.at[2] / 2, n.at[1] + n.at[3] / 2];
    const span = (e) => {
      const p = centre(setup.nodeById.get(e.from));
      const q = centre(setup.nodeById.get(e.to));
      return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    };
    const used = new Set();
    const order = setup.edges.slice().sort((p, q) => span(p) - span(q));
    for (const e of order) {
      const pts = route(e, used);
      if (!pts) continue;
      const ra = rectOf(e.from);
      const rb = rectOf(e.to);
      const snap = (pt, r, d) => {
        // Put an end exactly on the side of its box.
        const p = [px(pt[0]), py(pt[1])];
        if (d === 0) p[1] = r.t;
        else if (d === 2) p[1] = r.b;
        else if (d === 1) p[0] = r.r;
        else p[0] = r.l;
        return p;
      };
      const xy = pts.map((p) => [px(p[0]), py(p[1])]);
      const d0 = pts.length > 1 ? pts[1][2] : pts[0][2];
      const dn = pts[pts.length - 1][2];
      xy[0] = snap(pts[0], ra, d0);
      const lastPt = snap(pts[pts.length - 1], rb, (dn + 2) % 4);
      if (pts.length === 1) xy.push(lastPt);
      else xy[xy.length - 1] = lastPt;
      // Keep the first and last runs straight after the snap.
      if (xy.length > 2) {
        if (d0 % 2 === 0) xy[1][0] = xy[0][0];
        else xy[1][1] = xy[0][1];
        const n = xy.length - 1;
        if (dn % 2 === 0) xy[n - 1][0] = xy[n][0];
        else xy[n - 1][1] = xy[n][1];
      }
      const blockedEnd = e.kind === 'blocked';
      const n = xy.length - 1;
      const ux = Math.sign(xy[n][0] - xy[n - 1][0]);
      const uy = Math.sign(xy[n][1] - xy[n - 1][1]);
      const tipAt = [xy[n][0] - ux * (blockedEnd ? 5 : 2), xy[n][1] - uy * (blockedEnd ? 5 : 2)];
      const pathPts = xy.slice();
      pathPts[n] = [tipAt[0] - ux * (blockedEnd ? 0 : 5), tipAt[1] - uy * (blockedEnd ? 0 : 5)];
      // One path, with the corners eased.
      let d = `M${pathPts[0][0].toFixed(1)},${pathPts[0][1].toFixed(1)}`;
      for (let i = 1; i < pathPts.length; i++) {
        const p = pathPts[i];
        const q = pathPts[i + 1];
        const o = pathPts[i - 1];
        const lenIn = Math.hypot(p[0] - o[0], p[1] - o[1]);
        if (!q || lenIn < 1) {
          d += `L${p[0].toFixed(1)},${p[1].toFixed(1)}`;
          continue;
        }
        const lenOut = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const turn = (p[0] - o[0]) * (q[1] - p[1]) - (p[1] - o[1]) * (q[0] - p[0]);
        if (Math.abs(turn) < 0.01) continue; // collinear: skip the point
        const rr = Math.min(6, lenIn / 2, lenOut / 2);
        const a1 = [p[0] - ((p[0] - o[0]) / lenIn) * rr, p[1] - ((p[1] - o[1]) / lenIn) * rr];
        const a2 = [p[0] + ((q[0] - p[0]) / lenOut) * rr, p[1] + ((q[1] - p[1]) / lenOut) * rr];
        d += `L${a1[0].toFixed(1)},${a1[1].toFixed(1)}Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${a2[0].toFixed(1)},${a2[1].toFixed(1)}`;
      }
      const g = document.createElementNS(NS, 'g');
      const how = change && change.edges.get(e.id);
      g.setAttribute('class', `dg-line dg-line--${e.status}${e.ours ? ' is-ours' : ''}${how ? ' is-changed' : ''}`);
      g.dataset.edge = e.id;
      const hit = document.createElementNS(NS, 'path');
      hit.setAttribute('class', 'dg-hit');
      hit.setAttribute('d', d);
      hit.setAttribute('tabindex', '0');
      hit.setAttribute('role', 'img');
      hit.setAttribute('aria-label', `Line: ${e.label}`);
      hit.dataset.tip = '1';
      tip(hit, () => `<span class="note-term">${e.status === 'blocked' ? 'A way that is closed' : 'A line in the picture'}</span><span class="note-text">${esc(cap(e.label))}.</span>${e.ours ? '<span class="pop-flag pop-flag--ours">Our addition, not part of OpenShell.</span>' : ''}${rowsHtml(e.rows || [])}`);
      const line = document.createElementNS(NS, 'path');
      line.setAttribute('class', 'dg-stroke');
      line.setAttribute('d', d);
      g.append(line);
      const arrow = (at, ax, ay) => {
        const a = document.createElementNS(NS, 'path');
        a.setAttribute('class', 'dg-arrow');
        a.setAttribute('d', `M${(at[0] - ax * 6 - ay * 3.6).toFixed(1)},${(at[1] - ay * 6 + ax * 3.6).toFixed(1)}L${at[0].toFixed(1)},${at[1].toFixed(1)}L${(at[0] - ax * 6 + ay * 3.6).toFixed(1)},${(at[1] - ay * 6 - ax * 3.6).toFixed(1)}Z`);
        g.append(a);
      };
      if (blockedEnd) {
        const bar = document.createElementNS(NS, 'path');
        bar.setAttribute('class', 'dg-bar');
        bar.setAttribute('d', `M${(tipAt[0] - uy * 6).toFixed(1)},${(tipAt[1] + ux * 6).toFixed(1)}L${(tipAt[0] + uy * 6).toFixed(1)},${(tipAt[1] - ux * 6).toFixed(1)}`);
        g.append(bar);
      } else arrow(tipAt, ux, uy);
      if (e.kind === 'two' && xy.length > 1) {
        const sx = Math.sign(xy[0][0] - xy[1][0]);
        const sy = Math.sign(xy[0][1] - xy[1][1]);
        arrow([xy[0][0] - sx * 2, xy[0][1] - sy * 2], sx, sy);
      }
      g.append(hit);
      svg.appendChild(g);
      edgeEls.set(e.id, g);
    }
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function schedule() {
    if (!frame) frame = requestAnimationFrame(drawLines);
  }

  function applyLit() {
    host.classList.toggle('has-lit', !!lit);
    for (const [id, el] of els) {
      const n = setup.nodeById.get(id);
      el.classList.toggle('is-lit', !!(lit && n.layer && lit.has(n.layer)));
    }
  }

  new ResizeObserver(() => setup && schedule()).observe(host);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setup && schedule());

  return {
    update(next, diff) {
      setup = next;
      change = diff || null;
      build();
    },
    highlight(layers) {
      lit = layers && layers.size ? layers : null;
      if (setup) applyLit();
    },
    el: (id) => els.get(id),
  };
}
