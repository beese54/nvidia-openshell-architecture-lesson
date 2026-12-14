// Plates: the parts of a lesson drawn as inked plates, the page's hero object.
//
//   const plates = createPlates(host, lesson, { variant, onSelect });
//
// The drawing is a small 3D model (plates, holes, centre lines, a baton) that is projected
// isometrically and written into inline SVG, so it can turn, open and float without a 3D library.
//   lesson.shape "stack": plates drawn apart one above another, part 1 at the bottom.
//   lesson.shape "chain": plates standing apart in a row, part 1 nearest, every face in view.
// Variants: "hero" (moves by itself and with the pointer), "explorer" (the reader picks a plate),
// "journey" (the page moves a dot from plate to plate) and "mini" (a small still for cards).
// One SVG unit is one CSS pixel: the layout is worked out again from the host's width whenever
// that changes, so label text keeps its real size at every width.
// All colour and type comes from CSS (src/plates.css) and the page's custom properties.

import { PICTOGRAMS } from './pictograms.js';

const NS = 'http://www.w3.org/2000/svg';
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;
const TAU = Math.PI * 2;
const MONO = 0.6; // width of one character of the mono face, in em
const VARIANTS = ['hero', 'explorer', 'journey', 'mini'];
const RING = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * TAU), Math.sin((i / 12) * TAU)]);

let serial = 0;
let etched = 0;
let library = null;

// The mnemonic drawings are optional: the plates still work when the file is not there.
function loadPictures() {
  if (!library) {
    library = import('./picturelib.js').then(
      (m) => (m && m.PICTURES) || {},
      () => ({}),
    );
  }
  return library;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pad2 = (n) => String(n).padStart(2, '0');
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const f1 = (v) => v.toFixed(1);

function svg(name, attrs, parent) {
  const el = document.createElementNS(NS, name);
  if (attrs) for (const key in attrs) el.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(el);
  return el;
}

function html(name, cls, parent) {
  const el = document.createElement(name);
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}

// Break a short phrase into lines of at most `max` characters (at most three lines).
function wrap(text, max) {
  const lines = [];
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    if (line && (line + ' ' + w).length > max) {
      lines.push(line);
      line = w;
    } else line = line ? line + ' ' + w : w;
  }
  if (line) lines.push(line);
  if (lines.length > 3) lines.splice(2, lines.length - 2, lines.slice(2).join(' '));
  return lines;
}

// Rows of labels beside a slanted line of anchors. Each leader runs straight down (or up) from
// its anchor to its row, then level to the text; rows keep at least `rowMin` apart, so the
// leaders never cross. side 1: rows hang below the anchors; side -1: rows climb above them.
function rowsOf(anchors, side, rowMin) {
  const n = anchors.length;
  if (!n) return [];
  const first = anchors[0];
  const last = anchors[n - 1];
  const step = n > 1 ? Math.max(rowMin, (first[1] - last[1]) / (n - 1)) : 0;
  return anchors.map((a, r) => {
    const y = side > 0 ? last[1] + (n - 1 - r) * step : first[1] - r * step;
    return { y, kx: a[0] };
  });
}

export function createPlates(host, lesson, opts = {}) {
  const variant = VARIANTS.includes(opts.variant) ? opts.variant : 'hero';
  const chain = lesson.shape === 'chain';
  const parts = (lesson.parts || []).slice(0, 9);
  const N = parts.length;
  const uid = ++serial;
  const hero = variant === 'hero';
  const explorer = variant === 'explorer';
  const journey = variant === 'journey';
  const mini = variant === 'mini';
  const word = lesson.partWord || 'part';
  const words = (lesson.mnemonic && lesson.mnemonic.words) || [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const numOf = (i) => (parts[i].n != null ? parts[i].n : i + 1);
  const factOf = (i) => (parts[i].facts && parts[i].facts[0]) || null;
  const title = (lesson.meta && lesson.meta.title) || '';

  const st = {
    active: -1,
    yaw: 0,
    yawT: 0,
    spread: 0,
    spreadT: 0,
    lift: new Array(N).fill(0),
    liftT: new Array(N).fill(0),
    slide: new Array(N).fill(0),
    slideT: new Array(N).fill(0),
    dotP: -1, // where the parked dot is, as a part index that can be fractional while it moves
    dotFrom: 0,
    dotTo: -1,
    dotT0: 0,
    dotDur: 0,
    t0: performance.now(),
    visible: true,
    raf: 0,
    relayout: 0,
    dead: false,
    intro: false,
    W: 0,
    pics: opts.pictures || null,
    seen: new Set(), // the parts the reader has looked at
  };
  let L = null; // layout: sizes and positions in pixels
  let E = null; // elements

  host.classList.add('plates', `plates--${variant}`, `plates--${chain ? 'chain' : 'stack'}`);
  const fig = html('div', 'plates-fig', host);

  /* ------------------------------------------------------------------ layout */

  function stackLayout(W) {
    const narrow = W < 520;
    const pad = mini ? 2 : 8;
    const labels = !mini;
    const facts = hero && !narrow && N > 0 && parts.every((_, i) => factOf(i));
    const dim = hero && !narrow;
    const nameFs = 14;
    const factFs = 12.5;
    const headFs = 12;
    const nameW = labels ? Math.max(...parts.map((p, i) => String(numOf(i)).length + 2 + p.name.length)) * nameFs * MONO : 0;
    const groups = [];
    let factW = 0;
    let headL = '';
    if (facts) {
      // Neighbours with the same value share one label and a bracket.
      parts.forEach((_, i) => {
        const value = String(factOf(i).value);
        const g = groups[groups.length - 1];
        if (g && g.value === value) g.to = i;
        else groups.push({ value, from: i, to: i, lines: wrap(value, 16) });
      });
      headL = String(factOf(0).label).toUpperCase();
      factW = Math.max(headL.length * headFs * MONO * 1.17 - 8, ...groups.map((g) => Math.max(...g.lines.map((l) => l.length)) * factFs * MONO));
    }
    const leftW = facts ? 42 + factW : 0;
    const rightW = labels ? 36 + nameW + (dim ? 34 : explorer ? 20 : 6) : 0;
    const maxS = mini ? 400 : hero ? 124 : explorer ? 108 : 84;
    const perS = 4 * COS + (facts ? 0 : 0.25); // the ground shadow reaches a little to the left
    const S = clamp((W - 2 * pad - leftW - rightW) / perS, 14, maxS);
    const k = S / 120;
    const T = (N > 7 ? 12 : 15) * k;
    const pitch = N > 1 ? Math.max(clamp(366 / (N - 1), 44, 80) * k, labels ? 22 : 0) : 0;
    const base = (hero ? 34 : 26) * k;
    const m = clamp(Math.min(0.22 * S, pitch - T - 9 * k), 9 * k, 0.22 * S); // hole to corner
    const h = S - m;
    const hr = Math.min(6.2 * k, m * 0.5);
    const liftSel = explorer ? 8 * k : journey ? 6 * k : 0;
    const liftAbove = explorer ? 36 * k : journey ? 12 * k : 0;
    const zN = base + T + (N - 1) * pitch;
    const spreadMax = hero && N > 1 ? (33 * k) / (N - 1) : 0;
    const headroom = hero ? ((N - 1) / 2) * spreadMax + 3 : 0;
    const zTop = zN + S + h + (hero ? 26 * k : 0) + headroom; // where the dot starts
    const top = hero ? -(zTop - h) - 5 : -(zN + liftAbove + liftSel + S) - 4;
    const gp = hero ? 92 * k : 0; // length of the dot's way out along the ground
    const bottom = Math.max(S + 18 * k, hero ? h + gp / 2 + 12 : 0) + 2;
    const used = leftW + rightW + S * perS;
    const ox = pad + (W - 2 * pad - used) / 2 + (facts ? leftW : 0.25 * S) + 2 * COS * S;
    const xR = ox + 2 * COS * S + 36;
    return {
      W, H: Math.ceil(bottom - top + 2 * pad), ox, oy: pad - top, px: 0, py: 0,
      S, k, T, pitch, base, h, hr, liftSel, liftAbove, zN, zTop, gp, spreadMax,
      narrow, labels, facts, dim, groups, headL, headR: word.toUpperCase(),
      nameFs, factFs, headFs, nameW, xR, xL: ox - 2 * COS * S - 42, dimX: xR + nameW + 20,
      nf: clamp(25 * k, 7, 26), yawMax: hero ? 0.17 : 0,
    };
  }

  // A chain: the plates stand apart in a row, part 1 nearest, so every face can be seen.
  //   hero: the row runs away up and to the right at the true isometric angle.
  //   explorer, journey, mini: the row is flattened to a gentle climb, which leaves room below it.
  // Each plate is still drawn isometrically; only the place where it stands is moved.
  function chainLayout(W) {
    const narrow = W < 520;
    const pad = mini ? 2 : 8;
    const labels = !mini;
    const tight = mini || narrow;
    const rise = hero ? 1 : 0.1;
    const flat = SIN * (1 - rise);
    const below = explorer || journey; // the names sit under the plates
    const short = below && narrow; // only the number fits
    const maxS = mini ? 200 : hero ? 92 : explorer ? 54 : 50;
    const nameFs = narrow ? 12.5 : 14;
    const nameWs = parts.map((p, i) => (String(numOf(i)).length + 2 + p.name.length) * nameFs * MONO);
    const note = hero && !narrow && N > 1 && lesson.traveller ? wrap('follow ' + lesson.traveller, 11) : null;

    const geom = (S) => {
      const T = 0.24 * S;
      const p = N > 1 ? clamp(((hero || tight ? 10.4 : 12.4) * S) / (N - 1), (tight ? 1.15 : 1.5) * S, (tight ? 1.75 : hero ? 2.42 : 3.1) * S) : 0;
      const Lc = (N - 1) * p;
      const grow = explorer ? 0.16 : journey ? 0.12 : 0; // the plate being read is drawn larger
      const liftSel = explorer ? 0.2 * S : journey ? 0.14 * S : 0;
      const spreadMax = hero && N > 1 ? (0.36 * S) / (N - 1) : 0;
      const yawMax = hero ? 0.05 : 0;
      const lead = (hero ? 1.3 : 0.85) * S; // the centre line before the first plate, and after the last
      const tail = (hero ? 1.1 : 0.7) * S;
      const bw = Math.max(0.2 * S, 3); // the baton: thickness, length, and how high it hops
      const bl = 0.95 * S;
      const hop = 0.55 * S;
      const half = ((N - 1) / 2) * spreadMax;
      const Sg = S * (1 + grow);
      const lineH = nameFs * 1.3;
      const q = (X, Y, Z, s) => [(X - Y) * COS, (X + Y) * SIN - Z - s * flat];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const add = (x, y) => {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      };
      for (let i = 0; i < N; i++) {
        const Y = -i * p - (i - (N - 1) / 2) * spreadMax;
        for (const X of [-Sg, Sg]) for (const dY of [0, -T]) for (const Z of [S - Sg - 2, S + Sg + liftSel + 2]) add(...q(X, Y + dY, Z, Y));
        // the baton on this plate, and on its way to the next
        const t = q(0, Y - T / 2, S + Sg + liftSel, Y);
        // (only the hero keeps room for the whole hop: elsewhere the arc may pass over the margin)
        const above = bw + bl / 3 + (hero ? hop : 4);
        add(t[0] - bl / 2 - 2, t[1] - above);
        add(t[0] + bl / 2 + 2, t[1] - above);
        if (!labels) continue;
        if (below) {
          const c = q(0, Y, 0, Y);
          const b = q(Sg, Y, S - Sg, Y);
          const room = p * COS - 8;
          const w = short ? 2.5 * nameFs * MONO : Math.min(nameWs[i], room) + 16;
          const lines = explorer && !short && nameWs[i] + 2 * nameFs * MONO > room + 6 ? 2 : 1;
          add(c[0] + 0.1 * S - w / 2, b[1] + 14);
          add(c[0] + 0.1 * S + w / 2, b[1] + 14 + lines * lineH + (explorer ? 10 : 4));
        } else {
          const a = q(0.12 * S, Y, 0.34 * S, Y);
          const ry = q(S, Y, 0, Y)[1] + 0.42 * S + 6;
          add(a[0] + (ry - a[1]) * 0.45 + 20 + nameWs[i], ry + 9);
        }
      }
      add(...q(0, half + lead, S, half));
      add(...q(0, -Lc - half - T - tail, S, -Lc - half));
      if (note) {
        // the handwritten note stands up and to the left of where the baton waits
        const t0 = q(0, half - T / 2, 2 * S, half);
        const t1 = q(0, -p - T / 2, 2 * S, -p);
        add((t0[0] + t1[0]) / 2 - bl / 2 - 122, (t0[1] + t1[1]) / 2 - hop - bw - 62);
      }
      const swing = (Lc / 2 + lead) * Math.sin(yawMax);
      x0 -= swing * COS + 1;
      x1 += swing * COS + 1;
      y0 -= swing * SIN + 2;
      y1 += swing * SIN + 3;
      return { S, T, p, Lc, flat, grow, liftSel, spreadMax, yawMax, lead, tail, bw, bl, hop, lineH, x0, x1, y0, y1 };
    };

    // The largest plate whose drawing, labels included, fits the width.
    let G = geom(maxS);
    if (G.x1 - G.x0 > W - 2 * pad) {
      let lo = 4;
      let hi = maxS;
      for (let n = 0; n < 22; n++) {
        const mid = (lo + hi) / 2;
        const g = geom(mid);
        if (g.x1 - g.x0 > W - 2 * pad) hi = mid;
        else lo = mid;
      }
      G = geom(lo);
    }
    const S = G.S;
    return {
      ...G, W, H: Math.ceil(G.y1 - G.y0 + 2 * pad),
      ox: pad - G.x0 + (W - 2 * pad - (G.x1 - G.x0)) / 2, oy: pad - G.y0, px: 0, py: -G.Lc / 2,
      k: S / 120, hr: 0, narrow, labels, facts: false, dim: false, below, short, note,
      nameFs, nameWs, nf: clamp(0.9 * S, 6, 80),
    };
  }

  /* ------------------------------------------------------------------ build */

  function pictogramOf(i) {
    const w = words.find((x) => x.part === parts[i].id) || words[i];
    return w && w.picture && Object.prototype.hasOwnProperty.call(PICTOGRAMS, w.picture) ? PICTOGRAMS[w.picture] : null;
  }

  function plateGroup(i, parent, order) {
    // A stack is darkest at the bottom. A chain gets a little darker from the first plate to the last.
    const u = N > 1 ? i / (N - 1) : 0;
    const pt = chain ? 14 + 52 * u : N > 1 ? 23 * Math.pow(1 - u, 1.15) : 0;
    const g = svg('g', { class: 'plates-plate', 'data-part': parts[i].id, style: `--i:${order};--pt:${pt.toFixed(1)}%` }, parent);
    g.sl = svg('polygon', { class: 'plates-f plates-sl' }, g);
    g.slh = svg('polygon', { class: 'plates-f plates-slh', fill: `url(#plates-h${uid})` }, g);
    g.slw = svg('polygon', { class: 'plates-f plates-slw', fill: `url(#plates-w${uid})` }, g);
    g.sr = svg('polygon', { class: 'plates-f plates-sr' }, g);
    g.top = svg('polygon', { class: 'plates-f plates-top' }, g);
    if (chain) {
      // Every face is in view, so each carries one large pictogram (or, without one, its number).
      const drawn = L.S >= 15 ? pictogramOf(i) : null;
      g.cast = null;
      g.holes = null;
      g.etch = svg('g', { class: 'plates-pict plates-fade' }, g);
      if (drawn) g.etch.innerHTML = drawn;
      else if (L.nf >= 8) {
        g.num = svg('text', { class: 'plates-f plates-num plates-num--big', 'font-size': f1(L.nf), 'text-anchor': 'middle' }, g);
        g.num.textContent = String(numOf(i));
      }
    } else {
      g.cast = i < N - 1 ? svg('polygon', { class: 'plates-f plates-cast' }, g) : null;
      // Only the top plate of a stack shows its whole face. The rest carry a small copy.
      g.etch = svg('g', { class: 'plates-etch plates-fade' + (i < N - 1 ? ' plates-etch--small' : '') }, g);
      g.holes = L.hr >= 1.6 ? svg('path', { class: 'plates-f plates-holes' }, g) : null;
      if (L.nf >= 8) {
        g.num = svg('text', { class: 'plates-f plates-num', 'font-size': f1(L.nf) }, g);
        g.num.textContent = pad2(numOf(i));
      }
    }
    g.inner = svg('path', { class: 'plates-ln plates-in', pathLength: 1 }, g);
    g.out = svg('path', { class: 'plates-ln plates-out', pathLength: 1 }, g);
    return g;
  }

  function build() {
    if (st.dead) return;
    const W = Math.round(host.clientWidth);
    if (W < 40 || !N) return; // not laid out yet: the resize observer calls again
    const first = !E;
    st.W = W;
    L = chain ? chainLayout(W) : stackLayout(W);
    host.classList.toggle('plates--narrow', L.narrow);
    fig.replaceChildren();

    const root = svg('svg', { class: 'plates-svg', viewBox: `0 0 ${L.W} ${L.H}`, width: L.W, height: L.H, focusable: 'false' }, fig);
    if (explorer) root.setAttribute('aria-hidden', 'true');
    else {
      root.setAttribute('role', 'img');
      root.setAttribute('aria-label', `${title ? title + ': ' : ''}${N} ${word}s. ${parts.map((p, i) => `${numOf(i)} ${p.name}`).join(', ')}.`);
    }
    const defs = svg('defs', null, root);
    const hatch = (id, cls, size, angle) => {
      const p = svg('pattern', { id: `plates-${id}${uid}`, width: size, height: size, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${angle})` }, defs);
      svg('line', { class: cls, x1: 0, y1: size / 2, x2: size, y2: size / 2 }, p);
    };
    hatch('h', 'plates-hatch', 4.6, -40);
    hatch('w', 'plates-hatch plates-hatch--light', 4.6, -40);
    hatch('s', 'plates-hatch plates-hatch--shadow', 5.4, 24);
    const blur = svg('filter', { id: `plates-b${uid}`, x: '-30%', y: '-40%', width: '160%', height: '180%' }, defs);
    svg('feGaussianBlur', { stdDeviation: f1(clamp(9 * L.k * (chain ? 2 : 1), 1.5, 9)) }, blur);

    const e = { root, plates: [], gaps: [], labs: [], btns: null };
    const ground = svg('g', { class: 'plates-ground plates-fade' }, root);
    e.shSoft = svg('polygon', { class: 'plates-sh-soft', filter: `url(#plates-b${uid})` }, ground);
    e.shHatch = svg('polygon', { class: 'plates-sh-hatch', fill: `url(#plates-s${uid})` }, ground);

    // Between two plates: the centre lines through the holes, and the dot while it is there.
    const gap = () => {
      const g = svg('g', { class: 'plates-gap plates-fade' }, root);
      if (chain) g.axF = svg('line', { class: 'plates-axis' }, g);
      else if (L.hr >= 1.6) {
        g.axL = svg('line', { class: 'plates-axis' }, g);
        g.axR = svg('line', { class: 'plates-axis' }, g);
        g.axF = svg('line', { class: 'plates-axis plates-axis--hot' }, g);
      }
      return g;
    };
    if (chain) {
      // Far to near: gaps[i + 1] lies behind plate i, gaps[0] in front of the first plate.
      for (let i = N - 1; i >= 0; i--) {
        e.gaps[i + 1] = gap();
        e.plates[i] = plateGroup(i, root, i + 1);
      }
      e.gaps[0] = gap();
    } else {
      e.gaps[0] = gap();
      if (hero) {
        e.gpath = svg('path', { class: 'plates-axis plates-axis--hot' }, e.gaps[0]);
        e.arrow = svg('path', { class: 'plates-arrow' }, e.gaps[0]);
      }
      for (let i = 0; i < N; i++) {
        e.plates[i] = plateGroup(i, root, i);
        e.gaps[i + 1] = gap();
      }
    }

    const annot = svg('g', { class: 'plates-annot plates-fade' }, root);
    if (L.labels) {
      if (explorer) {
        e.box = html('div', 'plates-labels', fig);
        e.box.setAttribute('role', 'group');
        e.box.setAttribute('aria-label', `The ${N} ${word}s`);
        e.btns = [];
      }
      const factText = (lines, owner) => {
        const t = svg('text', { class: 'plates-fact', 'text-anchor': 'end', 'font-size': L.factFs }, owner);
        t.spans = lines.map((ln) => {
          const s = svg('tspan', null, t);
          s.textContent = ln;
          return s;
        });
        return t;
      };
      for (let i = 0; i < N; i++) {
        const g = svg('g', { class: 'plates-lab', 'data-part': parts[i].id }, annot);
        if (!L.below) {
          g.lead = svg(chain ? 'path' : 'line', { class: 'plates-lead' }, g);
          g.knob = svg('circle', { class: 'plates-knob', r: 2.2 }, g);
        }
        if (explorer) {
          const b = html('button', 'plates-btn', e.box);
          b.type = 'button';
          b.dataset.part = parts[i].id;
          b.setAttribute('aria-pressed', 'false');
          b.tabIndex = -1;
          html('span', 'plates-btn-n', b).textContent = chain ? String(numOf(i)) : pad2(numOf(i));
          html('span', 'plates-btn-name', b).textContent = parts[i].name;
          if (chain) b.style.maxWidth = f1(Math.max(L.p * COS - 2, 30)) + 'px';
          e.btns[i] = b;
        } else {
          g.txt = svg('text', { class: 'plates-name', 'font-size': L.nameFs }, g);
          if (L.below) {
            g.txt.setAttribute('text-anchor', 'middle');
            svg('tspan', { class: 'plates-tickmark' }, g.txt).textContent = '✓ ';
          }
          svg('tspan', { class: 'plates-n' }, g.txt).textContent = numOf(i) + (chain ? ' ' : '  ');
          if (!L.short) svg('tspan', null, g.txt).textContent = parts[i].name;
        }
        if (L.facts) {
          g.leadL = svg(chain ? 'path' : 'line', { class: 'plates-lead' }, g);
          g.knobL = svg('circle', { class: 'plates-knob', r: 2.2 }, g);
          if (chain) g.fact = factText(L.factLines[i], g);
        }
        e.labs[i] = g;
      }
      if (L.facts) {
        e.headL = svg('text', { class: 'plates-head', 'text-anchor': 'end', 'font-size': L.headFs }, annot);
        e.headL.textContent = L.headL;
        if (!chain) {
          e.headR = svg('text', { class: 'plates-head', 'font-size': L.headFs }, annot);
          e.headR.textContent = L.headR;
          e.groups = L.groups.map((grp) => {
            const g = svg('g', { class: 'plates-group' }, annot);
            g.grp = grp;
            if (grp.to > grp.from) g.brace = svg('path', { class: 'plates-lead' }, g);
            g.txt = factText(grp.lines, g);
            return g;
          });
        }
      }
      if (L.dim && !chain) {
        e.dim = svg('path', { class: 'plates-dim' }, annot);
        e.dimT = svg('text', { class: 'plates-dimt', 'text-anchor': 'middle', 'font-size': 12 }, annot);
        e.dimT.textContent = `${N} ${word}s`.toUpperCase();
      }
    }

    if (chain) {
      e.trail = svg('path', { class: 'plates-trail' }, root);
      if (L.note) {
        e.note = svg('g', { class: 'plates-note plates-fade' }, root);
        e.noteT = svg('text', { class: 'plates-hand', 'text-anchor': 'middle', 'font-size': 22 }, e.note);
        e.noteT.spans = L.note.map((ln) => {
          const t = svg('tspan', null, e.noteT);
          t.textContent = ln;
          return t;
        });
        e.noteA = svg('path', { class: 'plates-arrow' }, e.note);
      }
      // What travels along a chain is drawn as an object: a short rod with round ends.
      const b = svg('g', { class: 'plates-baton' }, root);
      const r = L.bw / 2;
      const hx = L.bl / 2 - r;
      svg('line', { class: 'plates-baton-out', x1: f1(-hx), x2: f1(hx), 'stroke-width': f1(L.bw + Math.min(2.8, L.bw * 0.5)) }, b);
      svg('line', { class: 'plates-baton-body', x1: f1(-hx), x2: f1(hx), 'stroke-width': f1(L.bw) }, b);
      svg('line', { class: 'plates-baton-shine', x1: f1(-hx * 0.9), x2: f1(hx * 0.7), y1: f1(-r * 0.42), y2: f1(-r * 0.42), 'stroke-width': f1(Math.max(L.bw * 0.16, 0.7)) }, b);
      svg('ellipse', { class: 'plates-baton-end', cx: f1(-hx - r * 0.34), rx: f1(r * 0.4), ry: f1(r * 0.84) }, b);
      e.baton = b;
    }
    e.dot = svg('g', { class: 'plates-dot' });
    const dr = clamp(4.8 * Math.max(L.k * (chain ? 1.6 : 1), 0.7), 1.6, 5);
    svg('circle', { class: 'plates-halo', r: f1(dr * 2) }, e.dot);
    svg('circle', { class: 'plates-core', r: f1(dr) }, e.dot);
    E = e;

    wire();
    applyActive();
    snap();
    etch();
    if (first && hero && !reduce.matches) {
      st.intro = true;
      st.t0 = performance.now();
      host.classList.add('is-drawing');
      setTimeout(() => host.classList.remove('is-drawing'), 1500);
    }
    render(performance.now());
    kick();
  }

  // Etch each plate's mnemonic drawing flat on its face, when the picture library has one.
  function etch() {
    if (mini || chain || !E || !st.pics) return;
    E.plates.forEach((g, i) => {
      const w = words.find((x) => x.part === parts[i].id) || words[i];
      const drawn = w && w.picture && Object.prototype.hasOwnProperty.call(st.pics, w.picture) ? st.pics[w.picture] : null;
      // Each copy of a drawing gets clip ids of its own: see src/pictures.js.
      if (drawn && !g.etch.firstChild) g.etch.innerHTML = String(drawn).replaceAll('pk-clip-', `pk-clip-e${++etched}-`);
    });
  }

  /* ------------------------------------------------------------------ interaction */

  function wire() {
    if (!explorer) return;
    const byReader = (i, focus) => {
      if (i !== st.active) select(parts[i].id, { focus });
      else if (focus && E.btns) E.btns[i].focus({ preventScroll: true });
    };
    // Plates and labels move when the choice changes, and can slide under a pointer that is at
    // rest. Only a pointer that has really moved counts as the reader pointing at something.
    const moved = (ev) => {
      const yes = ev.clientX !== st.mx || ev.clientY !== st.my;
      st.mx = ev.clientX;
      st.my = ev.clientY;
      return yes;
    };
    for (let i = 0; i < N; i++) {
      const b = E.btns[i];
      for (const el of [E.plates[i], b]) {
        el.addEventListener('pointermove', (ev) => {
          if (ev.pointerType === 'mouse' && moved(ev)) byReader(i, false);
        });
        el.addEventListener('click', () => byReader(i, false));
      }
      b.addEventListener('focus', () => byReader(i, false));
      b.addEventListener('keydown', (ev) => {
        // In a stack "up" is the next part; in a chain "right" is.
        const fwd = chain ? ['ArrowRight', 'ArrowDown'] : ['ArrowUp', 'ArrowRight'];
        const back = chain ? ['ArrowLeft', 'ArrowUp'] : ['ArrowDown', 'ArrowLeft'];
        let j = i;
        if (fwd.includes(ev.key)) j = Math.min(N - 1, i + 1);
        else if (back.includes(ev.key)) j = Math.max(0, i - 1);
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = N - 1;
        else return;
        ev.preventDefault();
        byReader(j, true);
      });
    }
  }

  function applyActive() {
    if (!E) return;
    const a = st.active;
    for (let i = 0; i < N; i++) {
      for (const el of [E.plates[i], E.labs[i], E.btns && E.btns[i]]) {
        if (!el) continue;
        el.classList.toggle('is-active', i === a);
        // Where the page steps through the parts in order, the ones behind are done. Where the
        // reader picks freely, only the ones they have looked at are.
        const done = a >= 0 && i !== a && (explorer ? st.seen.has(i) : i < a);
        el.classList.toggle('is-done', done);
        el.classList.toggle('is-todo', a >= 0 && i !== a && !done);
      }
      if (E.btns) {
        E.btns[i].setAttribute('aria-pressed', String(i === a));
        E.btns[i].tabIndex = i === a || (a < 0 && i === 0) ? 0 : -1;
      }
    }
    host.classList.toggle('has-active', a >= 0);
    // Tell the page where the chosen plate stands, so a card can sit under it.
    if (chain && a >= 0 && typeof opts.onAnchor === 'function') {
      opts.onAnchor({ x: L.ox + a * L.p * COS + 0.1 * L.S, width: L.W, height: L.H });
    }
  }

  function setTargets() {
    const a = st.active;
    const open = (explorer || journey) && a >= 0;
    for (let i = 0; i < N; i++) {
      if (chain) {
        st.liftT[i] = open && i === a ? L.liftSel : 0;
        st.slideT[i] = 0;
      } else {
        st.liftT[i] = open ? (i > a ? L.liftAbove : 0) + (i === a ? L.liftSel : 0) : 0;
        st.slideT[i] = 0;
      }
    }
  }

  // Jump straight to the settled drawing (first build, reduced motion, or while off screen).
  function snap() {
    if (!L) return;
    setTargets();
    for (let i = 0; i < N; i++) {
      st.lift[i] = st.liftT[i];
      st.slide[i] = st.slideT[i];
    }
    st.dotP = st.active;
    st.dotTo = -1;
  }

  function select(id, o = {}) {
    const i = parts.findIndex((p) => p.id === id);
    if (i < 0 || st.dead) return;
    const from = st.dotTo >= 0 ? st.dotP : st.active; // where the dot is now
    st.active = i;
    st.seen.add(i);
    if (L) {
      applyActive();
      const still = reduce.matches || !st.visible || document.hidden || hero || mini || from < 0;
      if (still) snap();
      else {
        setTargets();
        st.dotFrom = from;
        st.dotTo = i;
        st.dotT0 = performance.now();
        st.dotDur = clamp(280 + 90 * Math.abs(i - st.dotFrom), 320, 680);
      }
      if (o.focus && E.btns) E.btns[i].focus({ preventScroll: true });
      if (still) render(performance.now());
      kick();
    }
    if (!o.silent && typeof opts.onSelect === 'function') opts.onSelect(parts[i], i);
  }

  /* ------------------------------------------------------------------ motion */

  const loops = () => hero && !reduce.matches;

  function step(now) {
    let moving = false;
    for (let i = 0; i < N; i++) {
      for (const key of ['lift', 'slide']) {
        const d = st[key + 'T'][i] - st[key][i];
        if (Math.abs(d) > 0.05) {
          st[key][i] += d * 0.2;
          moving = true;
        } else st[key][i] = st[key + 'T'][i];
      }
    }
    if (hero) {
      const idle = Math.sin(((now - st.t0) / 1000) * 0.42) * 0.2 * L.yawMax;
      st.yaw += (st.yawT + idle - st.yaw) * 0.07;
      st.spread += (st.spreadT - st.spread) * 0.07;
    }
    if (st.dotTo >= 0) {
      const u = (now - st.dotT0) / st.dotDur;
      if (u >= 1) {
        st.dotP = st.dotTo;
        st.dotTo = -1;
      } else {
        st.dotP = st.dotFrom + (st.dotTo - st.dotFrom) * ease(u);
        st.dotU = u;
        moving = true;
      }
    }
    return moving;
  }

  function tick(now) {
    st.raf = 0;
    if (st.dead || !E) return;
    const moving = reduce.matches ? false : step(now);
    render(now);
    if ((loops() || moving) && st.visible && !document.hidden) st.raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (!st.raf && !st.dead && E && st.visible && !document.hidden) st.raf = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------ drawing */

  function render(now) {
    if (!E || !L) return;
    const t = (now - st.t0) / 1000;
    const td = Math.max(0, t - (st.intro ? 1.1 : 0)); // the dot sets off once the drawing is done
    const ca = Math.cos(st.yaw);
    const sa = Math.sin(st.yaw);
    const P = (X, Y, Z) => {
      const dx = X - L.px;
      const dy = Y - L.py;
      const x = L.px + dx * ca - dy * sa;
      const y = L.py + dx * sa + dy * ca;
      return [L.ox + (x - y) * COS, L.oy + (x + y) * SIN - Z];
    };
    const pt = (X, Y, Z) => {
      const p = P(X, Y, Z);
      return f1(p[0]) + ',' + f1(p[1]);
    };
    const ex = [(ca - sa) * COS, (ca + sa) * SIN]; // the world's X and Y axes on screen
    const ey = [(-sa - ca) * COS, (-sa + ca) * SIN];
    const mat = (ax, ay, o, s) => `matrix(${(ax[0] * s).toFixed(4)} ${(ax[1] * s).toFixed(4)} ${(ay[0] * s).toFixed(4)} ${(ay[1] * s).toFixed(4)} ${f1(o[0])} ${f1(o[1])})`;
    const neg = (v) => [-v[0], -v[1]];
    const bob = (i) => (loops() ? Math.sin(t * 0.9 + (i + 1) * 0.85) * 1.5 * Math.min(1, L.k * 1.6) : 0);
    const line = (el, a, b) => {
      el.setAttribute('x1', f1(a[0]));
      el.setAttribute('y1', f1(a[1]));
      el.setAttribute('x2', f1(b[0]));
      el.setAttribute('y2', f1(b[1]));
    };
    const S = L.S;
    const T = L.T;
    const h = L.h;

    // One plate: faces, outline, holes, numeral and etched picture.
    const plate = (g, Yc, z, bigEtch, band) => {
      const zb = z - T;
      const Lf = pt(-S, Yc + S, z), F = pt(S, Yc + S, z), R = pt(S, Yc - S, z), B = pt(-S, Yc - S, z);
      const Lb = pt(-S, Yc + S, zb), Fb = pt(S, Yc + S, zb), Rb = pt(S, Yc - S, zb);
      g.top.setAttribute('points', `${Lf} ${F} ${R} ${B}`);
      const left = `${Lf} ${F} ${Fb} ${Lb}`;
      g.sl.setAttribute('points', left);
      g.slh.setAttribute('points', left);
      g.slw.setAttribute('points', left);
      g.sr.setAttribute('points', `${F} ${R} ${Rb} ${Fb}`);
      g.out.setAttribute('d', `M${Lf}L${B}L${R}L${Rb}L${Fb}L${Lb}Z`);
      g.inner.setAttribute('d', `M${Lf}L${F}L${R}M${F}L${Fb}`);
      if (g.holes) {
        let d = '';
        for (const [hx, hy] of [[h, h], [-h, h], [h, -h], [-h, -h]]) {
          for (let j = 0; j < 12; j++) d += (j ? 'L' : 'M') + pt(hx + RING[j][0] * L.hr, Yc + hy + RING[j][1] * L.hr, z);
          d += 'Z';
        }
        g.holes.setAttribute('d', d);
      }
      if (g.num) g.num.setAttribute('transform', mat(ex, ey, P(-h + L.hr + 0.05 * S, Yc + S - 0.1 * S, z), 1));
      if (g.etch.firstChild) {
        if (bigEtch) {
          const q = 1.2 * S;
          g.etch.setAttribute('transform', mat(ex, ey, P(-q / 2 + 0.04 * S, Yc - q / 2 - 0.08 * S, z), q / 120));
        } else {
          // Only the lit front band shows under the plate above: a small copy, read along that edge.
          const q = clamp(band - 0.1 * S, 0.14 * S, 0.5 * S);
          g.etch.setAttribute('transform', mat(neg(ey), ex, P(S - 0.05 * S - q, Yc + q / 2, z), q / 120));
        }
      }
    };

    const park = (p, zOf) => {
      // Height of a point that slides from plate to plate at index p.
      const i0 = clamp(Math.floor(p), 0, N - 1);
      const i1 = Math.min(N - 1, i0 + 1);
      return zOf(i0) + (zOf(i1) - zOf(i0)) * (p - i0);
    };
    const hits = new Array(N).fill(false);
    let dp = null;
    let dsc = 1;
    let dop = 1;

    if (!chain) {
      /* ---------------- stack ---------------- */
      const z = [];
      for (let i = 0; i < N; i++) z[i] = L.base + T + i * L.pitch + (i - (N - 1) / 2) * st.spread + st.lift[i] + bob(i);
      const d0 = 24 * L.k;
      const gs = [[-S - d0, S + d0 * 0.4], [S - d0 * 0.4, S + d0 * 0.4], [S - d0 * 0.4, -S + d0], [-S - d0, -S + d0]].map((q) => pt(q[0], q[1], 0)).join(' ');
      E.shSoft.setAttribute('points', gs);
      E.shHatch.setAttribute('points', gs);
      const yR = [], yL = [], xR = [], xL = [];
      for (let i = 0; i < N; i++) {
        const g = E.plates[i];
        const gapAbove = i < N - 1 ? z[i + 1] - T - z[i] : 0;
        plate(g, 0, z[i], i === N - 1, gapAbove);
        if (g.cast) {
          const dd = Math.min(0.85 * gapAbove, 2 * S);
          g.cast.setAttribute('points', `${pt(-S, -S + dd, z[i])} ${pt(S - dd, -S + dd, z[i])} ${pt(S - dd, S, z[i])} ${pt(-S, S, z[i])}`);
        }
        const pr = P(S, -S, z[i] - T / 2);
        const pl = P(-S, S, z[i] - T / 2);
        xR[i] = pr[0];
        yR[i] = pr[1];
        xL[i] = pl[0];
        yL[i] = pl[1];
      }
      const zEnd = hero ? L.zTop : z[N - 1] + 34 * L.k;
      // Centre lines through the corner holes; the front one is the dot's path.
      for (let i = 0; i <= N; i++) {
        const g = E.gaps[i];
        if (!g.axF) continue;
        const za = i ? z[i - 1] : 0;
        const zs = i < N ? z[i] : z[N - 1] + 34 * L.k;
        line(g.axL, P(-h, h, za), P(-h, h, zs));
        line(g.axR, P(h, -h, za), P(h, -h, zs));
        line(g.axF, P(h, h, za), P(h, h, i < N ? z[i] : zEnd));
      }
      if (E.gpath) {
        const e1 = P(h + L.gp, h, 0);
        E.gpath.setAttribute('d', `M${pt(h, h, 0)}L${f1(e1[0])},${f1(e1[1])}`);
        E.arrow.setAttribute('d', `M${pt(h + L.gp - 9 * L.k, h - 5 * L.k, 0)}L${f1(e1[0])},${f1(e1[1])}L${pt(h + L.gp - 9 * L.k, h + 5 * L.k, 0)}`);
      }
      // Labels.
      if (L.labels) {
        for (let i = 0; i < N; i++) {
          const g = E.labs[i];
          line(g.lead, [xR[i] + 3, yR[i]], [L.xR - 9, yR[i]]);
          g.knob.setAttribute('cx', f1(xR[i]));
          g.knob.setAttribute('cy', f1(yR[i]));
          if (g.txt) {
            g.txt.setAttribute('x', f1(L.xR));
            g.txt.setAttribute('y', f1(yR[i] + 4.8));
          } else E.btns[i].style.transform = `translate(${f1(L.xR - 8)}px,${f1(yR[i])}px) translateY(-50%)`;
          if (g.leadL) {
            line(g.leadL, [xL[i] - 3, yL[i]], [L.xL + 14, yL[i]]);
            g.knobL.setAttribute('cx', f1(xL[i]));
            g.knobL.setAttribute('cy', f1(yL[i]));
          }
        }
        if (E.groups) {
          for (const g of E.groups) {
            const a = yL[g.grp.from];
            const b = yL[g.grp.to];
            const mid = (a + b) / 2;
            if (g.brace) g.brace.setAttribute('d', `M${f1(L.xL + 14)},${f1(a)}H${f1(L.xL + 8)}V${f1(b)}H${f1(L.xL + 14)}`);
            const n = g.txt.spans.length;
            g.txt.spans.forEach((s, j) => {
              s.setAttribute('x', f1(L.xL + (g.brace ? 0 : 6)));
              s.setAttribute('y', f1(mid + 4.4 + (j - (n - 1) / 2) * 15));
            });
          }
          E.headL.setAttribute('x', f1(L.xL + 6));
          E.headL.setAttribute('y', f1(yL[N - 1] - 28));
          E.headR.setAttribute('x', f1(L.xR));
          E.headR.setAttribute('y', f1(yR[N - 1] - 28));
        }
        if (E.dim) {
          const X = L.dimX;
          const a = yR[N - 1];
          const b = yR[0];
          const mid = (a + b) / 2;
          const half = Math.min((E.dimT.textContent.length * 12 * MONO * 1.1) / 2 + 8, (b - a) / 2 - 12);
          E.dim.setAttribute('d', `M${X - 5},${f1(a)}h10M${X - 5},${f1(b)}h10M${X},${f1(a)}V${f1(mid - half)}M${X},${f1(mid + half)}V${f1(b)}M${X - 3.5},${f1(a + 8)}L${X},${f1(a)}L${X + 3.5},${f1(a + 8)}M${X - 3.5},${f1(b - 8)}L${X},${f1(b)}L${X + 3.5},${f1(b - 8)}`);
          E.dimT.setAttribute('transform', `translate(${X + 4.2} ${f1(mid)}) rotate(-90)`);
        }
      }
      // The dot.
      let X0 = h;
      let Z = 0;
      if (hero || mini) {
        const lo = Math.floor((N - 1) / 2);
        const rest = N > 1 ? z[lo] + Math.max(6 * L.k, (z[lo + 1] - T - (S - h) - z[lo]) / 2) : z[0] + 10 * L.k;
        if (!loops()) Z = rest;
        else {
          const tot = L.zTop + L.gp;
          const s = (td * 84 * Math.max(L.k * 1.15, 0.55)) % (tot + 70 * L.k);
          if (s < L.zTop) {
            Z = L.zTop - s;
            dop = Math.min(1, s / 18);
          } else if (s < tot) {
            X0 = h + (s - L.zTop);
            dop = Math.min(1, (tot - s) / 16);
          } else {
            X0 = h + L.gp;
            dop = 0;
          }
          for (let i = 0; i < N; i++) hits[i] = X0 === h && Z < z[i] + 5 * L.k && Z > z[i] - T - 16 * L.k;
        }
      } else if (st.dotP >= 0) Z = park(st.dotP, (i) => z[i]) + 10 * L.k + 2;
      else dop = 0;
      let gi = 0;
      for (let i = N - 1; i >= 0; i--) {
        if (Z > z[i]) {
          gi = i + 1;
          break;
        }
      }
      if ((hero || mini) && loops() && gi > 0) {
        const dz = Z - z[gi - 1];
        if (dz < 8 * L.k) dsc = Math.max(0, dz / (8 * L.k));
      }
      if (E.dot.parentNode !== E.gaps[gi]) E.gaps[gi].appendChild(E.dot);
      dp = P(X0, h, Z);
    } else {
      /* ---------------- chain ---------------- */
      const { p, flat, grow, bw, bl } = L;
      const up = [0, 1];
      const stand = (i) => -i * p - (i - (N - 1) / 2) * st.spread; // where plate i stands
      // A point of the plate that stands at s. Only the standing place is flattened, so each plate
      // keeps its true isometric shape.
      const C = (X, Y, Z, s) => {
        const q = P(X, Y, Z);
        q[1] -= s * flat;
        return q;
      };
      const cp = (X, Y, Z, s) => {
        const q = C(X, Y, Z, s);
        return f1(q[0]) + ',' + f1(q[1]);
      };
      const near = (i) => (L.liftSel ? st.lift[i] / L.liftSel : 0); // 0 to 1: how far plate i is brought forward
      const half = (i) => S * (1 + grow * near(i)); // half its side
      const zm = (i) => S + st.lift[i] + bob(i); // height of the middle of its face
      const top = []; // the middle of each upper edge, where the baton rests

      for (let i = 0; i < N; i++) {
        const g = E.plates[i];
        const Y = stand(i);
        const Si = half(i);
        const zb = zm(i) - Si;
        const zt = zm(i) + Si;
        const a = cp(-Si, Y, zb, Y), b = cp(Si, Y, zb, Y), c = cp(Si, Y - T, zb, Y);
        const d = cp(Si, Y - T, zt, Y), eb = cp(-Si, Y - T, zt, Y), f = cp(-Si, Y, zt, Y), gg = cp(Si, Y, zt, Y);
        g.top.setAttribute('points', `${a} ${b} ${gg} ${f}`); // the face
        const side = `${b} ${c} ${d} ${gg}`;
        g.sl.setAttribute('points', side);
        g.slh.setAttribute('points', side);
        g.slw.setAttribute('points', side);
        g.sr.setAttribute('points', `${f} ${gg} ${d} ${eb}`); // the upper edge
        g.out.setAttribute('d', `M${a}L${b}L${c}L${d}L${eb}L${f}Z`);
        g.inner.setAttribute('d', `M${f}L${gg}L${b}M${gg}L${d}`);
        if (g.num) g.num.setAttribute('transform', mat(ex, up, C(0, Y, zm(i) - 0.34 * L.nf * (Si / S), Y), Si / S));
        if (g.etch.firstChild) {
          const q = 0.9 * Si;
          g.etch.setAttribute('transform', mat(ex, up, C(-q / 2, Y, zm(i) + q / 2, Y), q / 120));
        }
        top[i] = C(0, Y - T / 2, zt, Y);
      }

      // The centre line runs from the back of each plate to the face of the next, and stops short
      // of the drawing on that face.
      for (let j = 0; j <= N; j++) {
        const g = E.gaps[j];
        if (!j) {
          line(g.axF, C(0, stand(0) + L.lead, S, stand(0)), C(0, stand(0) + 0.62 * half(0), zm(0), stand(0)));
          continue;
        }
        const i = j - 1;
        const from = C(0, stand(i) - T, zm(i), stand(i));
        const to = i < N - 1 ? C(0, stand(i + 1) + 0.62 * half(i + 1), zm(i + 1), stand(i + 1)) : C(0, stand(i) - T - L.tail, S, stand(i));
        line(g.axF, from, to);
      }

      // One name for each plate.
      if (L.labels) {
        const Sg = S * (1 + grow);
        for (let i = 0; i < N; i++) {
          const g = E.labs[i];
          const Y = stand(i);
          if (L.below) {
            // Under the plate, where it stands when it is not brought forward.
            const cx = C(0, Y, 0, Y)[0] + 0.1 * S;
            const by = C(Sg, Y, S - Sg, Y)[1] + 14;
            if (g.txt) {
              g.txt.setAttribute('x', f1(cx));
              g.txt.setAttribute('y', f1(by + L.nameFs));
            } else E.btns[i].style.transform = `translate(${f1(cx)}px,${f1(by)}px) translateX(-50%)`;
          } else {
            // A leader from the face, down and to the right.
            const a = C(0.12 * S, Y, 0.34 * S, Y);
            const ry = C(S, Y, 0, Y)[1] + 0.42 * S + 6;
            const kx = a[0] + (ry - a[1]) * 0.45;
            g.lead.setAttribute('d', `M${f1(a[0])},${f1(a[1])}L${f1(kx)},${f1(ry)}H${f1(kx + 14)}`);
            g.knob.setAttribute('cx', f1(a[0]));
            g.knob.setAttribute('cy', f1(a[1]));
            g.txt.setAttribute('x', f1(kx + 20));
            g.txt.setAttribute('y', f1(ry + 4.8));
          }
        }
      }

      // The baton rests on a plate's upper edge and hops in an arc to the next one.
      let q = -1;
      if (hero || mini) {
        if (!loops() || N < 2) q = N > 1 ? 0.5 : 0;
        else {
          const rest = 0.9;
          const hopT = 0.8;
          const per = rest + hopT;
          const s = td % (N * per + 0.5);
          const k = Math.floor(s / per);
          const u = s - k * per;
          if (k >= N) {
            q = N - 1;
            dop = 0;
          } else if (u < rest) {
            q = k;
            if (!k) dop = Math.min(1, u / 0.3);
          } else if (k < N - 1) q = k + ease((u - rest) / hopT);
          else {
            q = k;
            dop = Math.max(0, 1 - (u - rest) / (hopT * 0.6));
          }
          for (let i = 0; i < N; i++) hits[i] = dop > 0.5 && Math.abs(q - i) < 0.3;
        }
      } else q = st.dotP;
      if (q < 0) {
        q = 0;
        dop = 0;
      }
      const i0 = clamp(Math.floor(q), 0, N - 1);
      const i1 = Math.min(N - 1, i0 + 1);
      const along = (t) => [
        top[i0][0] + (top[i1][0] - top[i0][0]) * t,
        top[i0][1] + (top[i1][1] - top[i0][1]) * t - Math.sin(Math.PI * t) * L.hop - bw / 2 - 1.3,
      ];
      const fr = q - i0;
      const bp = along(fr);
      E.baton.setAttribute('transform', `translate(${f1(bp[0])} ${f1(bp[1])}) rotate(${(-28 - 8 * Math.sin(Math.PI * fr)).toFixed(1)})`);
      E.baton.setAttribute('opacity', dop.toFixed(2));
      let trail = '';
      if (fr > 0.04 && fr < 0.97 && dop > 0) {
        for (let j = 0; j <= 10; j++) {
          const t = along((fr * 0.8 * j) / 10);
          trail += (j ? 'L' : 'M') + f1(t[0]) + ',' + f1(t[1] + bw / 2);
        }
      }
      E.trail.setAttribute('d', trail);
      E.trail.setAttribute('opacity', dop.toFixed(2));

      if (E.note) {
        // Up and to the left of the place where the baton waits between the first two plates.
        const mx = (top[0][0] + top[1][0]) / 2;
        const my = (top[0][1] + top[1][1]) / 2 - L.hop - bw / 2;
        const n = E.noteT.spans.length;
        const nx = mx - bl / 2 - 64;
        const ny = my - 30 - (n - 1) * 21;
        E.noteT.spans.forEach((sp, j) => {
          sp.setAttribute('x', f1(nx));
          sp.setAttribute('y', f1(ny + j * 21));
        });
        const sx = nx + 38;
        const sy = ny + (n - 1) * 21 - 4;
        const tx = mx - bl * 0.36;
        const ty = my - bw * 0.5 - 9;
        E.noteA.setAttribute('d', `M${f1(sx)},${f1(sy)}Q${f1(tx)},${f1(sy - 4)} ${f1(tx)},${f1(ty)}M${f1(tx - 6)},${f1(ty - 8)}L${f1(tx)},${f1(ty)}L${f1(tx + 7)},${f1(ty - 7)}`);
      }
      dop = 0; // a chain has a baton, not a dot
      dp = [0, 0];
    }

    E.dot.setAttribute('transform', `translate(${f1(dp[0])} ${f1(dp[1])}) scale(${dsc.toFixed(2)})`);
    E.dot.setAttribute('opacity', dop.toFixed(2));
    if (hero) {
      for (let i = 0; i < N; i++) {
        E.plates[i].classList.toggle('is-hit', hits[i]);
        if (E.labs[i]) E.labs[i].classList.toggle('is-hit', hits[i]);
      }
      if (E.groups) for (const g of E.groups) g.classList.toggle('is-hit', hits.slice(g.grp.from, g.grp.to + 1).some(Boolean));
    }
  }

  /* ------------------------------------------------------------------ life */

  const onPointer = (ev) => {
    if (ev.pointerType === 'touch' || !E || !st.visible || reduce.matches) return;
    const r = E.root.getBoundingClientRect();
    const dx = ev.clientX - (r.left + r.width / 2);
    const dy = ev.clientY - (r.top + r.height / 2);
    st.yawT = clamp(dx / 620, -1, 1) * L.yawMax;
    st.spreadT = L.narrow ? 0 : clamp(1.15 - Math.hypot(dx, dy) / 520, 0, 1) * L.spreadMax;
  };
  const onLeave = () => {
    st.yawT = 0;
    st.spreadT = 0;
  };
  const onVisibility = () => kick();
  const onMotion = () => {
    snap();
    if (E) render(performance.now());
    kick();
  };
  if (hero) {
    addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  document.addEventListener('visibilitychange', onVisibility);
  reduce.addEventListener('change', onMotion);

  const ro = new ResizeObserver(() => {
    const w = Math.round(host.clientWidth);
    if (w < 40 || Math.abs(w - st.W) < 1 || st.relayout) return;
    st.relayout = requestAnimationFrame(() => {
      st.relayout = 0;
      build();
    });
  });
  ro.observe(host);
  const io = new IntersectionObserver((entries) => {
    st.visible = entries[entries.length - 1].isIntersecting;
    if (st.visible) kick();
  });
  io.observe(host);

  build();
  if (!st.pics && !mini && !chain) {
    loadPictures().then((pics) => {
      if (st.dead) return;
      st.pics = pics;
      etch();
      if (E) render(performance.now());
    });
  }

  return {
    select,
    get active() {
      return st.active >= 0 ? parts[st.active].id : null;
    },
    destroy() {
      st.dead = true;
      cancelAnimationFrame(st.raf);
      cancelAnimationFrame(st.relayout);
      ro.disconnect();
      io.disconnect();
      removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', onMotion);
      host.replaceChildren();
      host.classList.remove('plates', `plates--${variant}`, `plates--${chain ? 'chain' : 'stack'}`, 'plates--narrow', 'plates--tight', 'is-drawing', 'has-active');
      E = null;
    },
  };
}
