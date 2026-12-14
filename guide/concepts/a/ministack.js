// The hero's stack again, small, for the situation figure. It is drawn with the same projection
// and the same classes as src/plates.js, so src/plates.css gives it the same ink. What it adds is
// a state for each plate, set from the reader's answers:
//   changed   the last answer changed this layer: the plate is inked
//   differs   the layer is built differently from the base picture: its face is hatched
//   empty     the layer has nothing in it for these answers: a dashed outline with no fill
// and the request line stops at a plate when these answers leave it no way out.
//
//   const stack = createMiniStack(host, parts, { size, onPick });
//   stack.update({ states: { [partId]: { changed, differs, empty } }, stop: partId | null });
//   stack.mark(partId | null)        the layer the reader is pointing at elsewhere

const NS = 'http://www.w3.org/2000/svg';
const COS = Math.cos(Math.PI / 6);
const f1 = (v) => v.toFixed(1);
const SIZES = {
  wide: { S: 33, T: 5.4, pitch: 29, fs: 13.5, lab: 112, lead: 22, gp: 34 },
  side: { S: 27, T: 4.6, pitch: 25, fs: 13, lab: 104, lead: 20, gp: 30 },
  strip: { S: 20, T: 3.4, pitch: 14.5, fs: 11.5, lab: 84, lead: 13, gp: 20 },
};
const TAGS = { empty: 'nothing in it', differs: 'built differently' };

function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

let serial = 0;

export function createMiniStack(host, parts, opts = {}) {
  const N = parts.length;
  const uid = ++serial;
  let size = SIZES[opts.size] ? opts.size : 'side';
  let model = { states: {}, stop: null };
  let marked = null;
  let focusId = null;
  host.classList.add('plates', 'plates--stack', 'ms');

  function draw() {
    const g = SIZES[size];
    const { S, T, pitch } = g;
    const h = 0.78 * S;
    const base = 6;
    const z = parts.map((_, i) => base + T + i * pitch);
    const pad = 4;
    const ox = pad + 2 * S * COS;
    const oy = pad + g.lead + S + z[N - 1] - h + 6;
    const W = Math.ceil(ox + 2 * S * COS + 14 + g.lab);
    const H = Math.ceil(oy + h + g.gp * 0.5 + 10);
    const xLab = ox + 2 * S * COS + 16;
    host.dataset.size = size;
    host.style.width = W + 'px';
    host.replaceChildren();

    const root = el('svg', { class: 'plates-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true', focusable: 'false' }, host);
    const defs = el('defs', null, root);
    const pat = el('pattern', { id: `ms-h${uid}`, width: 4.4, height: 4.4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-40)' }, defs);
    el('line', { class: 'ms-hatch', x1: 0, y1: 2.2, x2: 4.4, y2: 2.2 }, pat);

    const stopAt = model.stop ? parts.findIndex((p) => p.id === model.stop) : -1;
    const hole = (i) => [ox, oy + h - z[i]];
    const seg = (y1, y2) => el('line', { class: 'plates-axis plates-axis--hot', x1: f1(ox), x2: f1(ox), y1: f1(y1), y2: f1(y2) }, root);

    // the way out along the ground, drawn first so the bottom plate stands on it
    if (stopAt < 0) {
      const e = [ox + g.gp * COS, oy + h + g.gp * 0.5];
      el('path', { class: 'plates-axis plates-axis--hot', d: `M${f1(ox)},${f1(oy + h)}L${f1(e[0])},${f1(e[1])}` }, root);
      el('path', { class: 'plates-arrow', d: `M${f1(e[0] - 7.4)},${f1(e[1] + 0.6)}L${f1(e[0])},${f1(e[1])}L${f1(e[0] - 3)},${f1(e[1] - 6.6)}` }, root);
      seg(oy + S - z[0] + T + 1, oy + h);
    }

    for (let i = 0; i < N; i++) {
      const p = parts[i];
      const s = model.states[p.id] || {};
      const u = N > 1 ? i / (N - 1) : 0;
      const pt = 23 * Math.pow(1 - u, 1.15);
      const zi = z[i];
      const Lf = [ox - 2 * S * COS, oy - zi];
      const F = [ox, oy + S - zi];
      const R = [ox + 2 * S * COS, oy - zi];
      const B = [ox, oy - S - zi];
      const d = (q, dy = 0) => `${f1(q[0])},${f1(q[1] + dy)}`;
      const cls = ['plates-plate', s.changed && 'is-active', s.empty && 'is-empty', s.differs && 'is-differs', marked === p.id && 'is-marked'].filter(Boolean).join(' ');
      const grp = el('g', { class: cls, 'data-part': p.id, style: `--pt:${pt.toFixed(1)}%` }, root);
      el('polygon', { class: 'plates-f plates-sl', points: `${d(Lf)} ${d(F)} ${d(F, T)} ${d(Lf, T)}` }, grp);
      el('polygon', { class: 'plates-f plates-sr', points: `${d(F)} ${d(R)} ${d(R, T)} ${d(F, T)}` }, grp);
      el('polygon', { class: 'plates-f plates-top', points: `${d(Lf)} ${d(F)} ${d(R)} ${d(B)}` }, grp);
      if (s.differs) el('polygon', { class: 'ms-differs', fill: `url(#ms-h${uid})`, points: `${d(Lf)} ${d(F)} ${d(R)} ${d(B)}` }, grp);
      el('path', { class: 'plates-in', d: `M${d(Lf)}L${d(F)}L${d(R)}M${d(F)}L${d(F, T)}` }, grp);
      el('path', { class: 'plates-out', d: `M${d(Lf)}L${d(B)}L${d(R)}L${d(R, T)}L${d(F, T)}L${d(Lf, T)}Z` }, grp);
      const [hx, hy] = hole(i);
      if (i === stopAt) el('path', { class: 'ms-stop', d: `M${f1(hx - 7)},${f1(hy - 3.2)}L${f1(hx + 7)},${f1(hy + 3.2)}M${f1(hx - 7)},${f1(hy + 3.2)}L${f1(hx + 7)},${f1(hy - 3.2)}` }, grp);
      else if (!s.empty) el('ellipse', { class: 'plates-holes', cx: f1(hx), cy: f1(hy), rx: 2.6, ry: 1.5 }, grp);
      grp.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && pick(p.id));
      grp.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && pick(null));
      grp.addEventListener('click', () => pick(p.id, true));
      // the request line shows in the gap above this plate
      if (i >= stopAt) {
        if (i < N - 1) seg(oy + S - z[i + 1] + T + 1, hy - (i === stopAt ? 4 : 0));
        else {
          seg(hy - g.lead, hy - (i === stopAt ? 4 : 0));
          const dot = el('g', { class: 'plates-dot', transform: `translate(${f1(hx)} ${f1(hy - g.lead)})` }, root);
          el('circle', { class: 'plates-halo', r: 6 }, dot);
          el('circle', { class: 'plates-core', r: 3 }, dot);
        }
      }
      el('line', { class: 'plates-lead', x1: f1(R[0] + 3), x2: f1(xLab - 6), y1: f1(R[1] + T / 2), y2: f1(R[1] + T / 2) }, root);
      el('circle', { class: 'plates-knob', r: 2, cx: f1(R[0]), cy: f1(R[1] + T / 2) }, root);
    }

    const box = document.createElement('div');
    box.className = 'ms-labels';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', opts.label || 'The layers');
    host.appendChild(box);
    for (let i = N - 1; i >= 0; i--) {
      const p = parts[i];
      const s = model.states[p.id] || {};
      const b = document.createElement('button');
      b.type = 'button';
      b.className = ['ms-btn', s.changed && 'is-changed', s.empty && 'is-empty', marked === p.id && 'is-marked'].filter(Boolean).join(' ');
      b.dataset.part = p.id;
      b.tabIndex = (focusId ? focusId === p.id : i === N - 1) ? 0 : -1;
      b.style.left = f1(xLab - 5) + 'px';
      b.style.top = f1(oy - z[i] + T / 2) + 'px';
      b.style.fontSize = g.fs + 'px';
      // the words go beside the plate only where the labels have room for a second line
      const words = s.empty ? TAGS.empty : s.differs ? TAGS.differs : '';
      const tag = g.pitch >= 20 ? words : '';
      b.innerHTML = `<span class="ms-n">${p.n}</span><span class="ms-name">${p.name}</span>${s.changed ? '<span class="sr">, changed by your last answer</span>' : ''}${words && !tag ? `<span class="sr">, ${words}</span>` : ''}${tag ? `<span class="ms-tag">${tag}</span>` : ''}`;
      b.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && pick(p.id));
      b.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && pick(null));
      b.addEventListener('focus', () => {
        focusId = p.id;
        pick(p.id);
      });
      b.addEventListener('blur', () => pick(null));
      b.addEventListener('click', () => pick(p.id, true));
      b.addEventListener('keydown', (ev) => {
        // up is the next layer, as on the hero's stack
        let j = i;
        if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') j = Math.min(N - 1, i + 1);
        else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') j = Math.max(0, i - 1);
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = N - 1;
        else return;
        ev.preventDefault();
        const next = box.querySelector(`[data-part="${parts[j].id}"]`);
        for (const x of box.children) x.tabIndex = x === next ? 0 : -1;
        next.focus({ preventScroll: true });
      });
      box.appendChild(b);
    }
  }

  function pick(id, pin) {
    if (typeof opts.onPick === 'function') opts.onPick(id, !!pin);
  }

  draw();
  return {
    update(next) {
      model = next;
      const had = host.contains(document.activeElement) ? document.activeElement.dataset.part : null;
      draw();
      if (had) host.querySelector(`.ms-btn[data-part="${had}"]`)?.focus({ preventScroll: true });
    },
    mark(id) {
      if (marked === id) return;
      marked = id;
      for (const e of host.querySelectorAll('.plates-plate, .ms-btn')) e.classList.toggle('is-marked', e.dataset.part === id);
    },
    resize(next) {
      if (!SIZES[next] || next === size) return;
      size = next;
      draw();
    },
  };
}
