// Plain-words notes for glossary terms.
//
// Any <button class="term" data-term="..."> in the page shows its meaning on mouse hover, on
// keyboard focus and on tap. A click or tap pins the note open; Esc, a click elsewhere or a
// second tap closes it. One note element is shared by the whole page.

import { glossaryIndex, esc, rich } from './markup.js';

export function initNotes(lesson) {
  const index = glossaryIndex(lesson);
  const note = document.createElement('div');
  note.className = 'note';
  note.id = 'term-note';
  note.setAttribute('role', 'tooltip');
  note.hidden = true;
  document.body.appendChild(note);

  let current = null; // the term button the note belongs to
  let pinned = false;

  function show(term, pin) {
    const entry = index.get((term.dataset.term || '').toLowerCase());
    if (!entry) return;
    if (current && current !== term) release();
    current = term;
    pinned = !!pin;
    note.innerHTML = `<span class="note-term">${esc(entry.term)}</span><span class="note-text">${rich(entry.meaning, null)}</span>`;
    note.hidden = false;
    note.classList.toggle('is-pinned', pinned);
    term.setAttribute('aria-describedby', note.id);
    term.classList.add('is-open');
    place();
  }

  function release() {
    if (!current) return;
    current.removeAttribute('aria-describedby');
    current.classList.remove('is-open');
    current = null;
  }

  function hide() {
    release();
    pinned = false;
    note.hidden = true;
  }

  // Put the note under the term, or above it when there is no room below, and keep it on screen.
  function place() {
    if (!current) return;
    const r = current.getBoundingClientRect();
    const gap = 10;
    const margin = 12;
    note.style.left = '0px';
    note.style.top = '0px';
    const w = note.offsetWidth;
    const hgt = note.offsetHeight;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(margin, Math.min(left, innerWidth - w - margin));
    const below = r.bottom + gap + hgt <= innerHeight - margin;
    const top = below ? r.bottom + gap : r.top - gap - hgt;
    note.style.left = `${Math.round(left + scrollX)}px`;
    note.style.top = `${Math.round(top + scrollY)}px`;
    note.dataset.side = below ? 'below' : 'above';
    note.style.setProperty('--arrow-x', `${Math.round(r.left + r.width / 2 - left)}px`);
  }

  const termOf = (target) => (target instanceof Element ? target.closest('.term') : null);

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    const term = termOf(e.target);
    if (term) show(term, false);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    if (termOf(e.target)) hide();
  });
  document.addEventListener('focusin', (e) => {
    const term = termOf(e.target);
    if (term && !pinned && term.matches(':focus-visible')) show(term, false);
  });
  document.addEventListener('focusout', (e) => {
    if (termOf(e.target) && !pinned) hide();
  });
  document.addEventListener('click', (e) => {
    const term = termOf(e.target);
    if (term) {
      if (pinned && current === term) hide();
      else show(term, true);
    } else if (pinned && !note.contains(e.target)) {
      hide();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) hide();
  });
  addEventListener('resize', place);
  addEventListener('scroll', () => current && place(), { passive: true });

  return { hide };
}
