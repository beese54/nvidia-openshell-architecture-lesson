// Source marks. Lesson text ends its sentences with lists like {{RT41,PL35}}; markup.js draws each
// list as one small mark. This module opens the rows behind a mark: each row's claim, its badge
// and its status, read from guide/data/claims.json. Hover and keyboard focus show the rows; a
// click or tap pins them open; Esc, a second tap or a click elsewhere closes them.
//
// The evidence file is fetched only once a mark has been drawn, so a lesson without marks never
// loads it. Every row id that is drawn is checked against it. A row that is missing or withdrawn
// is reported with console.error (the self-test treats that as a failure) and its mark says so.

import { esc, rich, citedIds, onCite } from './markup.js';
import { depth } from './state.js';

const BADGE = { DOCS: 'docs', OBSERVED: 'seen', SOURCE: 'docs', OWASP: 'owasp', OUR: 'ours', WEB: 'web' };
const badgeClass = (b) => BADGE[String(b || '').split(' ')[0]] || 'docs';
const STATUS = {
  verified: 'Checked against its source',
  inferred: 'Our reading: this project’s reasoning, not a statement by the source',
  unverified: 'Looked for and not found: a gap in the docs, not a fact',
};

let claims = null; // id -> row, once the evidence file has arrived
let failed = false;
let started = false;
let url = 'data/claims.json';
const reported = new Set();

function check(id) {
  if (!claims || reported.has(id)) return;
  const r = claims[id];
  if (!r) {
    reported.add(id);
    console.error(`Source mark: row ${id} is not in guide/data/claims.json`);
  } else if (r.status === 'withdrawn') {
    reported.add(id);
    console.error(`Source mark: row ${id} is withdrawn and must not be cited`);
  }
}

function load() {
  if (started) return;
  started = true;
  fetch(url, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url}: ${r.status}`))))
    .then((file) => {
      claims = file.rows || {};
      for (const id of citedIds) check(id);
      dress();
      document.dispatchEvent(new CustomEvent('claims-ready'));
    })
    .catch((err) => {
      failed = true;
      console.error(`Source marks: the evidence file could not be loaded (${err.message})`);
    });
}

function rowsHtml(ids) {
  if (failed) return '<p class="srcpop-wait">The evidence file could not be loaded.</p>';
  if (!claims) return '<p class="srcpop-wait">Loading the evidence rows…</p>';
  const detail = depth.on;
  return `<ol class="srcpop-rows">${ids
    .map((id) => {
      const r = claims[id];
      if (!r) return `<li class="is-bad"><p class="srcpop-claim">This row is not in the evidence file.</p>${detail ? `<p class="srcpop-top"><span class="rid">${esc(id)}</span></p>` : ''}</li>`;
      if (r.status === 'withdrawn') return `<li class="is-bad"><p class="srcpop-claim">This row was withdrawn.</p>${detail ? `<p class="srcpop-top"><span class="rid">${esc(id)}</span></p>` : ''}</li>`;
      const where = r.sources && r.sources.find((s) => s.quote);
      return `<li class="is-${esc(r.status)}">
        <p class="srcpop-top"><span class="badge badge--${badgeClass(r.badge)}">${esc(r.badge)}</span>${detail ? `<span class="rid">${esc(id)}</span>` : ''}</p>
        <p class="srcpop-claim">${rich(r.claim, null)}</p>
        <p class="srcpop-status">${STATUS[r.status] || esc(r.status)}</p>
        ${detail && where ? `<p class="srcpop-quote">${esc(where.where || '')}<br>“${esc(where.quote)}”</p>` : ''}
      </li>`;
    })
    .join('')}</ol>`;
}

// A mark takes its look from the weakest row behind it, once the rows are known.
export function dress(root = document) {
  if (!claims) return;
  for (const b of root.querySelectorAll('.src:not([data-dressed])')) {
    const rows = b.dataset.rows.split(',').map((id) => claims[id]);
    if (rows.some((r) => r && r.status === 'inferred')) b.classList.add('src--ours');
    if (rows.some((r) => r && r.status === 'unverified')) b.classList.add('src--gap');
    if (rows.some((r) => !r || r.status === 'withdrawn')) b.classList.add('src--bad');
    b.dataset.dressed = '1';
  }
}

export function initCites(claimsUrl = url) {
  url = claimsUrl;
  onCite((id) => {
    if (claims) check(id);
    else load();
  });
  if (citedIds.size) load();
  if (document.getElementById('src-pop')) return;

  const pop = document.createElement('div');
  pop.className = 'note srcpop';
  pop.id = 'src-pop';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  document.body.appendChild(pop);
  let current = null;
  let pinned = false;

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
    const b = markOf(e.target);
    if (b && !b.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', (e) => {
    const b = markOf(e.target);
    if (b && !(pinned && current === b)) show(b, false);
  });
  document.addEventListener('focusout', (e) => {
    if (markOf(e.target) && !pinned) hide();
  });
  // Capture: a mark inside a card or a chip opens its rows and does not press the card.
  document.addEventListener(
    'click',
    (e) => {
      const b = markOf(e.target);
      if (b) {
        e.preventDefault();
        e.stopPropagation();
        if (pinned && current === b) hide();
        else show(b, true);
      } else if (pinned && !pop.contains(e.target)) hide();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && current) hide();
      const b = markOf(e.target);
      // A mark drawn as a span (inside a button) answers Enter and Space like a button.
      if (b && b.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        if (pinned && current === b) hide();
        else show(b, true);
      }
    },
    true,
  );
  document.addEventListener('claims-ready', () => current && fill());
  depth.subscribe(() => current && fill());
  addEventListener('resize', () => current && place());
  addEventListener('scroll', () => current && place(), { passive: true });
  return { hide };
}
