// Text helpers shared by every section.
//
// Lesson text may mark a glossary term as [[term]] or [[shown text|term]], a command or file
// name as `code`, and end a sentence with a list of evidence rows as {{RT16,RT31}}. rich() turns
// that into safe HTML: the term becomes a button that notes.js attaches a plain-words note to,
// and each row list becomes a small source mark that cite.js opens.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const indexes = new WeakMap();

export function glossaryIndex(lesson) {
  if (!lesson) return new Map();
  let index = indexes.get(lesson);
  if (!index) {
    index = new Map();
    for (const [term, meaning] of Object.entries((lesson && lesson.glossary) || {})) {
      index.set(term.toLowerCase(), { term, meaning });
    }
    indexes.set(lesson, index);
  }
  return index;
}

// Every row id a mark has been drawn for. cite.js checks each one against the evidence file and
// says so on the console when a row is missing or withdrawn, so a bad id never passes silently.
export const citedIds = new Set();
const citeListeners = new Set();
export const onCite = (fn) => citeListeners.add(fn);

const ROW_LIST = /\s*\{\{([^}]*)\}\}/g;

// One source mark for a list of row ids. `kind` "gap" marks rows that record what the docs do not
// say. Inside a button a mark cannot be a button itself, so there it is a focusable span.
export function mark(rows, { kind = '', inButton = false } = {}) {
  const ids = [].concat(rows || []).map((r) => String(r).trim()).filter(Boolean);
  if (!ids.length) return '';
  for (const id of ids) {
    if (!citedIds.has(id)) {
      citedIds.add(id);
      for (const fn of citeListeners) fn(id);
    }
  }
  const n = ids.length;
  const what = kind === 'gap' ? `what the docs leave unsaid, ${n} ${n === 1 ? 'row' : 'rows'}` : `${n} ${n === 1 ? 'source' : 'sources'}`;
  const cls = `src${kind ? ' src--' + kind : ''}`;
  const attrs = `class="${cls}" data-rows="${esc(ids.join(','))}" aria-label="Open ${what}" aria-expanded="false"`;
  return inButton
    ? `<span ${attrs} role="button" tabindex="0"><i aria-hidden="true"></i>${n}</span>`
    : `<button type="button" ${attrs}><i aria-hidden="true"></i>${n}</button>`;
}

export function rich(text, lesson, opts = {}) {
  const index = glossaryIndex(lesson);
  // A mark must never start a line on its own. The plain word before it is held with it (marked
  // here, before escaping, and wrapped after); a word that is itself markup keeps a word joiner.
  const held = String(text ?? '').replace(/([^\s[\]`\u0003\u0004]+)\s*(\{\{[^}]*\}\})/g, '\u0003$1\u0004$2');
  return esc(held)
    .replace(/\u0003([^\u0003\u0004]*)\u0004\s*\{\{([^}]*)\}\}/g, (_, word, ids) => `<span class="nw">${word}${mark(ids.split(','), opts)}</span>`)
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner) => {
      const [shown, key = shown] = inner.split('|');
      const entry = index.get(key.trim().toLowerCase());
      if (!entry || opts.inButton) return shown;
      return `<button type="button" class="term" data-term="${esc(entry.term)}">${shown}</button>`;
    })
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // A word joiner keeps the mark on the line of the word before it.
    .replace(ROW_LIST, (_, ids) => '⁠' + mark(ids.split(','), opts));
}

// The same text with the marks removed, for labels and aria text.
export function plain(text) {
  return String(text ?? '')
    .replace(ROW_LIST, '')
    .replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

// The row ids a text cites, in order.
export const rowsIn = (text) => [...String(text ?? '').matchAll(ROW_LIST)].flatMap((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));

// The first sentence of a text, with the row list that ends it.
export function firstSentence(text) {
  const m = /^.*?[.!?](?:\s*\{\{[^}]+\}\})?(?=\s|$)/.exec(String(text ?? ''));
  return m ? m[0] : String(text ?? '');
}

// A string that reads as a command, a file path or a setting name: kept for the second depth.
// The same test is made by tools/validate-lesson.mjs on lesson files.
export const TECHNICAL = /`|(^|[\s"“(])openshell\s+[a-z]|(^|[\s(])\/[a-z0-9_.-]+(\/|\b)|(^|\s)--[a-z]|\b[a-z]+_[a-z0-9_]+\b|\b_[a-z]+_\b/;
export const looksTechnical = (text) => /`/.test(String(text ?? '')) || TECHNICAL.test(plain(text).replace(/\bhttps?:\/\/\S+/g, ''));

// Split a text into sentences (each keeps the row list that ends it). Used to keep a technical
// sentence out of the first depth while the rest of the text still reads, and to mark each
// sentence of a loop step (src/ours.js).
//
// A sentence ends at . ! or ?, with any closing quote or bracket and the row list after it, when a
// space or the end of the text follows. A stop inside a `code` span, or one followed directly by
// another character (weak-points.json, 0.1.12, e.g.), ends nothing: splitting there cut a code
// span in two and left its halves unbalanced.
export function sentences(text) {
  const s = String(text ?? '');
  const out = [];
  let start = 0;
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '`') code = !code;
    if (code || !'.!?'.includes(c)) continue;
    let j = i;
    while ('.!?"”)'.includes(s[j + 1] || ' ')) j++;
    const rows = /^\s*\{\{[^}]+\}\}/.exec(s.slice(j + 1));
    if (rows) j += rows[0].length;
    if (j + 1 < s.length && !/\s/.test(s[j + 1])) continue;
    out.push(s.slice(start, j + 1).trim());
    start = j + 1;
    i = j;
  }
  out.push(s.slice(start).trim());
  return out.filter(Boolean);
}

// Build one element from an HTML string.
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const pad2 = (n) => String(n).padStart(2, '0');
