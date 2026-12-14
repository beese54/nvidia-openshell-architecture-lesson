// Concept C, shared pieces: loading the data, turning marked text into HTML, the source marks and
// their note, and the rules that turn six answers into one picture and one plan.
//
// Nothing here holds lesson content. Every word shown comes from the four files loaded below.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const pad2 = (n) => String(n).padStart(2, '0');
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const numberWord = (n) => WORDS[n] || String(n);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/* ------------------------------------------------------------------ data */

let CLAIMS = {};
let GLOSSARY = new Map();

export async function loadAll() {
  const get = async (path) => {
    const res = await fetch(new URL(path, import.meta.url));
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  };
  const [lesson, situation, threats, claims] = await Promise.all([
    get('../../../lessons/openshell-safe-room.json'),
    get('../../../lessons/parts/situation.json'),
    get('../../../lessons/parts/threats.json'),
    get('../../../data/claims.json'),
  ]);
  CLAIMS = claims.rows || {};
  GLOSSARY = new Map(Object.entries(lesson.glossary || {}).map(([term, meaning]) => [term.toLowerCase(), { term, meaning }]));
  return { lesson, topo: situation.topology, sit: situation.situation, sitNote: situation.note, threats };
}

/* ------------------------------------------------------------------ text */

// A small mark that stands for a list of evidence rows. It opens on hover, focus and tap.
export function srcMark(ids, gap = [], inert = false) {
  ids = (ids || []).filter(Boolean);
  gap = (gap || []).filter(Boolean);
  const all = [...new Set([...ids, ...gap])];
  if (!all.length) return '';
  const status = (id) => (CLAIMS[id] || {}).status;
  const hole = gap.length > 0 || ids.some((id) => status(id) === 'unverified');
  const ours = ids.some((id) => status(id) === 'inferred');
  const cls = hole ? ' src--gap' : ours ? ' src--ours' : '';
  const word = hole ? 'gap ' : ours ? 'ours ' : '';
  const say = `${all.length} source ${all.length === 1 ? 'row' : 'rows'}${ours ? ', with our own reasoning' : ''}${hole ? ', with a gap in the docs' : ''}`;
  const attrs = `class="src${cls}" data-rows="${esc(ids.join(','))}"${gap.length ? ` data-gap="${esc(gap.join(','))}"` : ''} aria-label="${say}"`;
  // Inside another button a mark cannot be a button: there it is a plain mark that opens on hover.
  return inert ? `<span ${attrs} role="note">${word}${all.length}</span>` : `<button type="button" ${attrs}>${word}${all.length}</button>`;
}

// Lesson text: {{A1,B2}} is a list of evidence rows, [[shown|term]] a glossary word, `x` code.
export function rich(text, inert = false) {
  return esc(text)
    .replace(/\s*\{\{([^}]+)\}\}/g, (_, ids) => '&#8239;' + srcMark(ids.split(',').map((s) => s.trim()), [], inert))
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner) => {
      const [shown, key = shown] = inner.split('|');
      const entry = GLOSSARY.get(key.trim().toLowerCase());
      return entry && !inert ? `<button type="button" class="term" data-term="${esc(entry.term)}">${shown}</button>` : shown;
    })
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

// The same text with every mark taken out, for labels and aria text.
export function bare(text) {
  return String(text ?? '')
    .replace(/\s*\{\{[^}]+\}\}/g, '')
    .replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}
export const rowsIn = (text) => [...String(text ?? '').matchAll(/\{\{([^}]+)\}\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));

const STATUS = { inferred: 'Our reasoning, not a quote', unverified: 'Not confirmed: a gap', withdrawn: 'Withdrawn' };

export function rowsHtml(ids, gap = []) {
  const li = (id, isGap) => {
    const r = CLAIMS[id];
    if (!r) return `<li class="is-missing"><span class="pop-meta"><b>${esc(id)}</b></span><span class="pop-claim">This row is not in the claims file.</span></li>`;
    const note = isGap ? 'What the docs leave open' : STATUS[r.status] || '';
    return `<li class="is-${esc(r.status)}${isGap ? ' is-gap' : ''}">
      <span class="pop-meta"><i>${esc(r.badge || '')}</i><b>${esc(id)}</b>${note ? `<em>${esc(note)}</em>` : ''}</span>
      <span class="pop-claim">${esc(r.claim).replace(/`([^`]+)`/g, '<code>$1</code>')}</span>
    </li>`;
  };
  return `<ul class="pop-rows">${ids.map((id) => li(id, false)).join('')}${gap.filter((id) => !ids.includes(id)).map((id) => li(id, true)).join('')}</ul>`;
}

/* ------------------------------------------------------------------ the note */

// One note for the whole page. It serves source marks, glossary words, and anything registered
// with tip(el, html). Hover and focus show it; a click or tap pins it; Esc or a click elsewhere
// closes it. The pointer may move into the note, so a long list can be scrolled.
const TIPS = new WeakMap();
export const tip = (el, html) => TIPS.set(el, html);

export function initNote() {
  const note = document.createElement('div');
  note.className = 'note pop';
  note.id = 'c-note';
  note.setAttribute('role', 'tooltip');
  note.hidden = true;
  document.body.appendChild(note);
  let current = null;
  let pinned = false;
  let timer = 0;

  const ownerOf = (t) => (t instanceof Element ? t.closest('.src, .term, [data-tip]') : null);

  function htmlFor(el) {
    if (el.matches('.src')) {
      const ids = (el.dataset.rows || '').split(',').filter(Boolean);
      const gap = (el.dataset.gap || '').split(',').filter(Boolean);
      return `<span class="note-term">Where this comes from</span>${rowsHtml(ids, gap)}`;
    }
    if (el.matches('.term')) {
      const entry = GLOSSARY.get((el.dataset.term || '').toLowerCase());
      if (!entry) return '';
      const ids = rowsIn(entry.meaning);
      return `<span class="note-term">${esc(entry.term)}</span><span class="note-text">${esc(bare(entry.meaning))}</span>${ids.length ? rowsHtml(ids, []) : ''}`;
    }
    const made = TIPS.get(el);
    return typeof made === 'function' ? made() : made || '';
  }

  function show(el, pin) {
    const html = htmlFor(el);
    if (!html) return;
    clearTimeout(timer);
    if (current && current !== el) release();
    current = el;
    pinned = !!pin;
    note.innerHTML = `<div class="pop-in">${html}</div>`;
    note.hidden = false;
    note.classList.toggle('is-pinned', pinned);
    el.setAttribute('aria-describedby', note.id);
    el.classList.add('is-open');
    place();
  }
  function release() {
    if (!current) return;
    current.removeAttribute('aria-describedby');
    current.classList.remove('is-open');
    current = null;
  }
  function hide() {
    clearTimeout(timer);
    release();
    pinned = false;
    note.hidden = true;
  }
  const hideSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!pinned) hide();
    }, 140);
  };
  function place() {
    if (!current) return;
    const r = current.getBoundingClientRect();
    const gap = 9;
    const margin = 10;
    note.style.left = '0px';
    note.style.top = '0px';
    const w = note.offsetWidth;
    const hgt = note.offsetHeight;
    const left = clamp(r.left + r.width / 2 - w / 2, margin, Math.max(margin, innerWidth - w - margin));
    const below = r.bottom + gap + hgt <= innerHeight - margin || r.top - gap - hgt < margin;
    const top = below ? r.bottom + gap : r.top - gap - hgt;
    note.style.left = `${Math.round(left + scrollX)}px`;
    note.style.top = `${Math.round(top + scrollY)}px`;
    note.dataset.side = below ? 'below' : 'above';
    note.style.setProperty('--arrow-x', `${Math.round(clamp(r.left + r.width / 2 - left, 14, w - 14))}px`);
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (note.contains(e.target)) return clearTimeout(timer);
    if (pinned) return;
    const el = ownerOf(e.target);
    if (el) show(el, false);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    if (ownerOf(e.target) || note.contains(e.target)) hideSoon();
  });
  document.addEventListener('focusin', (e) => {
    const el = ownerOf(e.target);
    if (el && !(pinned && el === current)) show(el, false);
  });
  document.addEventListener('focusout', (e) => {
    if (ownerOf(e.target) && !pinned) hideSoon();
  });
  document.addEventListener('click', (e) => {
    if (note.contains(e.target)) return;
    const el = ownerOf(e.target);
    if (!el) return hide();
    if (pinned && el === current) return hide();
    show(el, true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !note.hidden) hide();
  });
  addEventListener('resize', () => (pinned ? place() : hide()));
  return { hide };
}

/* ------------------------------------------------------------------ the situation rules */
// The same reading as tools/check-situation.mjs: a rule fires when every question it names has one
// of the listed answers (one selected choice is enough for the multi question), and no `unless`
// alternative matches. Every fired rule's variant is applied to the base picture, in rule order.

const alternatives = (c) => (c === undefined ? [] : Array.isArray(c) ? c : [c]);
const matchClause = (clause, a) =>
  Object.entries(clause).every(([qid, want]) => {
    const got = [].concat(a[qid]);
    return [].concat(want).some((w) => got.includes(w));
  });
const fires = (r, a) => alternatives(r.when).some((c) => matchClause(c, a)) && !alternatives(r.unless).some((c) => matchClause(c, a));

// Which questions a rule reads, so its line can be filed under the answer that caused it.
export const questionsOf = (rule) => [...new Set(alternatives(rule.when).flatMap((c) => Object.keys(c)))];

export function resolveSetup(D, answers) {
  const on = D.sit.rules.filter((r) => fires(r, answers));
  const vids = [...new Set(on.map((r) => r.set && r.set.variant).filter(Boolean))];
  const nodes = new Map(D.topo.nodes.map((n) => [n.id, { ...n, at: n.at.slice(), visible: !n.hidden, gap: false }]));
  const edges = new Map(D.topo.edges.map((e) => [e.id, { ...e, hidden: !!e.hidden }]));
  for (const vid of vids) {
    const v = D.topo.variants[vid];
    if (!v) continue;
    const touched = [];
    for (const [op, flag] of [['show', true], ['hide', false]]) {
      for (const id of v[op] || []) {
        if (nodes.has(id)) nodes.get(id).visible = flag;
        else if (edges.has(id)) edges.get(id).hidden = !flag;
        touched.push(id);
      }
    }
    for (const [id, r] of Object.entries(v.rename || {})) {
      if (nodes.has(id)) Object.assign(nodes.get(id), { name: r.name, sub: r.sub });
      touched.push(id);
    }
    for (const [id, p] of Object.entries(v.move || {})) if (nodes.has(id)) nodes.get(id).at = p.slice();
    for (const [id, r] of Object.entries(v.edge || {})) if (edges.has(id)) Object.assign(edges.get(id), { label: r.label, kind: r.kind });
    // A variant that names gap rows marks what it shows or renames as a gap in the docs.
    if (v.gap) for (const id of touched) if (nodes.has(id)) Object.assign(nodes.get(id), { gap: true, gapRows: v.gap });
  }
  const shown = [...nodes.values()].filter((n) => n.visible);
  const live = [...edges.values()].filter((e) => !e.hidden && nodes.get(e.from).visible && nodes.get(e.to).visible);
  const checklist = new Map(); // item id -> the rules that asked for it
  const policy = [];
  const verdict = new Map(); // risk id -> { word, rule }
  for (const r of on) {
    for (const id of (r.set && r.set.checklist) || []) checklist.set(id, [...(checklist.get(id) || []), r.id]);
    for (const id of (r.set && r.set.policy) || []) if (!policy.includes(id)) policy.push(id);
    for (const [risk, word] of Object.entries((r.set && r.set.verdict) || {})) if (!verdict.has(risk)) verdict.set(risk, { word, rule: r });
  }
  return { answers, on, nodes: shown, nodeById: nodes, edges: live, checklist, policy, verdict };
}

// What one answer changed: parts of the picture, lines of the plan, and the layers behind them.
export function diffSetups(prev, next) {
  const nodes = new Map(); // id -> 'new' | 'renamed' | 'moved'
  const edges = new Map(); // id -> 'new' | 'reworded'
  const gone = [];
  const layers = new Set();
  const was = new Map(prev.nodes.map((n) => [n.id, n]));
  const now = new Map(next.nodes.map((n) => [n.id, n]));
  const layerOf = (id) => (now.get(id) || was.get(id) || {}).layer;
  const touch = (id) => layerOf(id) && layers.add(layerOf(id));
  for (const n of next.nodes) {
    const o = was.get(n.id);
    if (!o) nodes.set(n.id, 'new');
    else if (o.name !== n.name || o.sub !== n.sub) nodes.set(n.id, 'renamed');
    else if (String(o.at) !== String(n.at)) nodes.set(n.id, 'moved');
    if (nodes.has(n.id)) touch(n.id);
  }
  for (const o of prev.nodes) {
    if (now.has(o.id)) continue;
    gone.push(o);
    touch(o.id);
  }
  const wasE = new Map(prev.edges.map((e) => [e.id, e]));
  const nowE = new Set(next.edges.map((e) => e.id));
  for (const e of next.edges) {
    const o = wasE.get(e.id);
    if (!o) edges.set(e.id, 'new');
    else if (o.label !== e.label) edges.set(e.id, 'reworded');
    if (edges.has(e.id)) [e.from, e.to].forEach(touch);
  }
  for (const o of prev.edges) if (!nowE.has(o.id)) [o.from, o.to].forEach(touch);
  const before = new Set(prev.on.map((r) => r.id));
  const rules = next.on.filter((r) => !before.has(r.id));
  const risks = new Set(); // risks whose reason changed
  for (const [risk, v] of next.verdict) {
    const o = prev.verdict.get(risk);
    if (!o || o.rule.id !== v.rule.id) risks.add(risk);
  }
  return { nodes, edges, gone, layers, rules, risks };
}

/* ------------------------------------------------------------------ answers in the address */

export function readAnswers(sit) {
  const params = new URLSearchParams(location.search);
  const a = structuredClone(sit.default);
  for (const q of sit.questions) {
    const raw = params.get(q.id);
    if (!raw) continue;
    const ids = q.choices.map((c) => c.id);
    if (!q.multi) {
      if (ids.includes(raw)) a[q.id] = raw;
      continue;
    }
    const picked = ids.filter((id) => raw.split(',').includes(id));
    const alone = picked.find((id) => q.choices.find((c) => c.id === id).exclusive);
    if (alone) a[q.id] = [alone];
    else if (picked.length) a[q.id] = picked;
  }
  return a;
}

export function writeAddress(sit, answers, extra = {}) {
  const params = new URLSearchParams();
  for (const q of sit.questions) params.set(q.id, [].concat(answers[q.id]).join(','));
  for (const [k, v] of Object.entries(extra)) if (v) params.set(k, v);
  const url = `${location.pathname}?${params.toString().replace(/%2C/g, ',')}${location.hash}`;
  history.replaceState(null, '', url);
  return location.href;
}
