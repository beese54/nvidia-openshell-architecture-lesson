// Sentences that are this project's own design, and sentences that come from the sources.
//
// In the loop and the "further" sections a text is read one sentence at a time:
//   - a sentence that ends with a row list, {{UP93}}, is drawn with its source mark;
//   - a sentence with no row list is a statement about what this project built or designed. It
//     gets an "ours" mark: a glossary button (the lesson's "our design" entry) that says so.
// A list of { text, gap } items is read the same way, except that an item with no row list and a
// `gap` list gets a "what the docs leave unsaid" mark for those rows instead: it is a sentence
// about what was looked for and not found.

import { esc, rich, sentences } from './markup.js';

export const OURS_TERM = 'our design';
const HAS_ROWS = /\{\{[^}]+\}\}/;

export function oursMark(lesson) {
  const has = Object.keys(lesson.glossary || {}).some((k) => k.toLowerCase() === OURS_TERM);
  return has
    ? `<button type="button" class="term ours-mark" data-term="${esc(OURS_TERM)}" aria-label="ours: this project's own design">ours</button>`
    : '<span class="ours-mark">ours</span>';
}

// The last word of a sentence and its mark stay on one line. A `code` span is never split.
function withMark(text, lesson, markHtml) {
  const s = String(text).trim();
  let cut = s.lastIndexOf(' ');
  while (cut > 0 && (s.slice(0, cut).match(/`/g) || []).length % 2) cut = s.lastIndexOf(' ', cut - 1);
  const head = cut > 0 ? s.slice(0, cut) : '';
  const last = cut > 0 ? s.slice(cut + 1) : s;
  return `${head ? rich(head, lesson) + ' ' : ''}<span class="nw">${rich(last, lesson)}${markHtml}</span>`;
}

// One sentence, or one { text, gap } item, with its mark.
export function sentenceHtml(item, lesson) {
  const text = typeof item === 'string' ? item : item.text;
  const gap = typeof item === 'string' ? null : item.gap;
  if (HAS_ROWS.test(text)) return rich(text, lesson) + (gap && gap.length ? rich(`{{${gap.join(',')}}}`, lesson, { kind: 'gap' }) : '');
  if (gap && gap.length) return withMark(text, lesson, rich(`{{${gap.join(',')}}}`, lesson, { kind: 'gap' }).replace(/^⁠/, ''));
  return withMark(text, lesson, oursMark(lesson));
}

// A text (split into sentences) or a list of items, as one run of prose.
export function proseHtml(textOrItems, lesson) {
  const list = Array.isArray(textOrItems) ? textOrItems : sentences(textOrItems);
  return list.map((x) => sentenceHtml(x, lesson)).join(' ');
}
