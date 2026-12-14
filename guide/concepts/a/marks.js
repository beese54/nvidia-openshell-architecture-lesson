// Source marks. Lesson text ends its sentences with lists like {{RT41,PL35}}. Each list becomes
// one small mark that opens the rows behind the sentence: the claim and its badge, read at run
// time from guide/data/claims.json. Hover and keyboard focus show the rows; a click or tap pins
// them open; Esc, a second tap or a click elsewhere closes them.

import { esc, rich } from '../../src/markup.js';

let claims = null; // id -> row, once guide/data/claims.json has arrived
let failed = false;

// One mark for a list of row ids. `kind` "gap" marks rows that record what the docs do not say.
export function mark(rows, kind = '') {
  const ids = [].concat(rows || []).map((r) => String(r).trim()).filter(Boolean);
  if (!ids.length) return '';
  const n = ids.length;
  const what = kind === 'gap' ? `what the docs leave unsaid, ${n} ${n === 1 ? 'row' : 'rows'}` : `${n} ${n === 1 ? 'source' : 'sources'}`;
  return `<button type="button" class="src${kind ? ' src--' + kind : ''}" data-rows="${esc(ids.join(','))}" aria-label="Open ${what}"><i aria-hidden="true"></i>${n}</button>`;
}

// Lesson text to HTML: glossary terms, code, and a mark for each {{...}} list.
export function text(s, lesson) {
  return rich(s, lesson).replace(/\s*\{\{([^}]+)\}\}/g, (_, ids) => '⁠' + mark(ids.split(',')));
}

// The same text with the lists taken out, for labels.
export const bare = (s) => String(s ?? '').replace(/\s*\{\{[^}]+\}\}/g, '');

const BADGE = { DOCS: 'docs', OBSERVED: 'seen', OWASP: 'owasp', OUR: 'ours' };
const badgeClass = (b) => BADGE[String(b || '').split(' ')[0]] || 'docs';
const STATUS = { inferred: 'Our reading, not a statement by the source', unverified: 'Looked for and not found: a gap, not a fact' };

function rowsHtml(ids) {
  if (failed) return '<p class="srcpop-wait">The evidence file could not be loaded.</p>';
  if (!claims) return '<p class="srcpop-wait">Loading the evidence rows…</p>';
  return `<ol class="srcpop-rows">${ids
    .map((id) => {
      const r = claims[id];
      if (!r) return `<li><p class="srcpop-top"><span class="rid">${esc(id)}</span></p><p>This row is not in the evidence file.</p></li>`;
      const where = r.sources && r.sources.find((s) => s.quote);
      return `<li class="is-${esc(r.status)}">
        <p class="srcpop-top"><span class="badge badge--${badgeClass(r.badge)}">${esc(r.badge)}</span><span class="rid">${esc(id)}</span></p>
        <p class="srcpop-claim">${rich(r.claim, {})}</p>
        ${STATUS[r.status] ? `<p class="srcpop-status">${STATUS[r.status]}</p>` : ''}
        ${where ? `<p class="srcpop-quote">“${esc(where.quote)}”</p>` : ''}
      </li>`;
    })
    .join('')}</ol>`;
}

// A mark takes its look from the weakest row behind it, once the rows are known.
export function dress(root = document) {
  if (!claims) return;
  for (const b of root.querySelectorAll('.src:not([data-dressed])')) {
    const rows = b.dataset.rows.split(',').map((id) => claims[id]).filter(Boolean);
    if (rows.some((r) => r.status === 'inferred')) b.classList.add('src--ours');
    if (rows.some((r) => r.status === 'unverified')) b.classList.add('src--gap');
    b.dataset.dressed = '1';
  }
}

export function initMarks(url) {
  const pop = document.createElement('div');
  pop.className = 'note srcpop';
  pop.id = 'src-pop';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  document.body.appendChild(pop);
  let current = null;
  let pinned = false;

  fetch(url)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((file) => {
      claims = file.rows;
      dress();
      if (current) fill();
    })
    .catch(() => {
      failed = true;
      if (current) fill();
    });

  function fill() {
    const ids = current.dataset.rows.split(',');
    const gap = current.classList.contains('src--gap');
    pop.innerHTML = `<p class="note-term">${gap ? 'What the docs leave unsaid' : 'Where this comes from'}</p>${rowsHtml(ids)}`;
    place();
  }
  function place() {
    if (!current) return;
    const r = current.getBoundingClientRect();
    pop.style.left = '0px';
    pop.style.top = '0px';
    const w = pop.offsetWidth;
    const hgt = pop.offsetHeight;
    const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12));
    const below = r.bottom + 10 + hgt <= innerHeight - 12 || r.top - 10 - hgt < 12;
    pop.style.left = `${Math.round(left + scrollX)}px`;
    pop.style.top = `${Math.round((below ? r.bottom + 10 : r.top - 10 - hgt) + scrollY)}px`;
    pop.dataset.side = below ? 'below' : 'above';
    pop.style.setProperty('--arrow-x', `${Math.round(r.left + r.width / 2 - left)}px`);
  }
  function show(btn, pin) {
    if (current && current !== btn) release();
    current = btn;
    pinned = !!pin;
    pop.hidden = false;
    pop.classList.toggle('is-pinned', pinned);
    btn.setAttribute('aria-describedby', pop.id);
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('is-open');
    fill();
  }
  function release() {
    if (!current) return;
    current.removeAttribute('aria-describedby');
    current.setAttribute('aria-expanded', 'false');
    current.classList.remove('is-open');
    current = null;
  }
  function hide() {
    release();
    pinned = false;
    pop.hidden = true;
  }
  const markOf = (t) => (t instanceof Element ? t.closest('.src') : null);

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    const b = markOf(e.target);
    if (b) show(b, false);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    if (markOf(e.target)) hide();
  });
  document.addEventListener('focusin', (e) => {
    const b = markOf(e.target);
    if (b && !(pinned && current === b)) show(b, false);
  });
  document.addEventListener('focusout', (e) => {
    if (markOf(e.target) && !pinned) hide();
  });
  document.addEventListener('click', (e) => {
    const b = markOf(e.target);
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      if (pinned && current === b) hide();
      else show(b, true);
    } else if (pinned && !pop.contains(e.target)) hide();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) hide();
  });
  addEventListener('resize', () => current && place());
  return { hide };
}
