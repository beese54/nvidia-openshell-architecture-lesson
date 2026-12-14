#!/usr/bin/env node
// Compiles the audit rows into guide/data/claims.json, the file the teaching page reads to
// show the evidence behind a sentence, and proves that file and the citations are in step.
// The rows are the source of truth; this tool only reads them.
//
//   node tools/build-claims.mjs                    write the file, print one summary line
//   node tools/build-claims.mjs --check            write nothing; exit 1 if the file on disk
//                                                  differs from a fresh build (says which ids)
//   node tools/build-claims.mjs --cites a.json ... check every {{RT41,PL35}} list in the
//                                                  strings of these JSON files against the rows
//   --rows <dir>    read the 0.1.12 row files (and doc_audit.md, if one is there) from <dir>
//                   in place of tasks/audit_v12/. For testing on a scratch copy.
//   --verbose       also list what did not parse cleanly
//
// Sources
//   tasks/audit_v12/XX.md   OpenShell 0.1.12 rows  | ID | Claim | Evidence | Status |
//                           A row is what tools/check-audit.mjs says a row is: a line that
//                           starts with a bar, has at least 4 cells, and whose first cell is
//                           the file's prefix and a number. The cell splitter is the same.
//   tasks/audit_v12/WP.md   the weak-point register (13 columns). Kept apart under
//                           "weakPoints", each with kind "weak-point". Columns map to:
//                           component, category (the Kind column), claim (the Weak point
//                           column), who[], how, stops, check, canCheck, fix, asi[],
//                           sources (the rows named in Evidence), status. No badge.
//   tasks/doc_audit.md      100 rows about OpenShell 0.1.2 (ids like N5, W3), found the way
//                           scripts/check_content.py finds them; the status is the first word
//                           of the Status cell, as there.
//
// Status
//   VERIFIED -> verified, INF -> inferred, UNVERIFIED -> unverified. A claim that begins
//   "Withdrawn:" is withdrawn whatever its Status cell says. In doc_audit.md CORRECTED counts
//   as verified (the row replaces an earlier wrong note) and RECHECK as unverified.
//
// Badge: exactly one per row, decided in this order
//   1. OUR MAPPING     the status is inferred (INF): the row is this project's reasoning.
//   Rows of tasks/doc_audit.md (0.1.2):
//   2. SOURCE 0.1.2    the Status cell says "SRC only": read in the 0.1.2 source, not watched.
//   3. OBSERVED 0.1.2  the Evidence cell has an OBS, OBS-P, OBS-A or OBS-B tag, or begins
//                      "Observed": seen in a real run on 0.1.2.
//   4. SOURCE 0.1.2    otherwise (SRC or DOCS-L).
//   Rows of tasks/audit_v12 (0.1.12): by the FIRST citation in the Evidence cell,
//   5. SRC12 -> DOCS 0.1.12   the docs or source in the v0.1.12 clone.
//      DOC   -> OWASP         a named OWASP document.
//      WEB   -> OWASP         if the address is on owasp.org or is the OWASP GenAI Security
//                             Project's own incident tracker (github GenAI-Security-Project);
//               WEB           any other web page or API (advisories, release notes ...).
//      OBS   -> OBSERVED 0.1.2  the inventory of the author's machine, which runs 0.1.2.
//   6. A row with no citation of its own takes the badge of the first row it names that has
//      one; failing that, WEB in OW.md and VS.md and DOCS 0.1.12 in the other files (what was
//      searched). Such rows are unverified, so they cannot be cited anyway.
//
// Sources of a row: one entry per citation, then one per row it names.
//   { kind: "source",   where: "path:line",  quote }          SRC12, and SRC in doc_audit.md
//   { kind: "web",      where: url,          quote, read }   read = the date it was read;
//                                                            addresses that share a quote each get it
//   { kind: "doc",      where: "document, section, page", quote, url }
//   { kind: "observed", where: evidence file, quote }
//   { kind: "row",      where: "RT113" }                      "CR16 to CR22" is expanded
//   A quote is the words exactly as the row gives them. When a citation gives several pieces
//   ("a" and "b"), the quote is that text as written, with its own quote marks. Words in an
//   Evidence cell that belong to no citation (where the author looked, how the reasoning
//   goes) are kept in the row's optional "note".
//
// Text: in claims and notes, **emphasis** marks are removed and `code` marks are kept (the
// page's rich() turns them into <code>). An escaped bar \| becomes a bar. Quotes are not
// tidied.
//
// The output has no timestamp and a fixed order (by file, then by id number), one row per
// line, so a rebuild from unchanged rows is byte-identical and a diff shows the rows changed.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIT_REL = 'tasks/audit_v12';
const DOC_AUDIT_REL = 'tasks/doc_audit.md';
const OUT_REL = 'guide/data/claims.json';
const OUT = join(ROOT, OUT_REL);
const BADGES = ['OBSERVED 0.1.2', 'SOURCE 0.1.2', 'DOCS 0.1.12', 'OWASP', 'OUR MAPPING', 'WEB'];
const UNCITED_KEYS = new Set(['does', 'doesNot', 'say', 'why', 'plain', 'body', 'text', 'short']);
const UNCITED_MIN = 40;
const UNCITED_CAP = 50;

// ---- arguments ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
const opt = { check: false, verbose: false, rows: null, cites: null };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--check') opt.check = true;
  else if (a === '--verbose') opt.verbose = true;
  else if (a === '--rows') opt.rows = argv[++i];
  else if (a === '--cites') {
    opt.cites = [];
    while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt.cites.push(argv[++i]);
  } else usage(`unknown argument: ${a}`);
}
if (opt.rows === undefined) usage('--rows needs a directory');
if (opt.cites && !opt.cites.length) usage('--cites needs at least one JSON file');
if (opt.rows && !opt.check && !opt.cites) usage('--rows is for --check and --cites: a build from a scratch copy is never written');

function usage(msg) {
  console.error(`${msg}\nusage: node tools/build-claims.mjs [--check] [--cites <file.json> ...] [--rows <dir>] [--verbose]`);
  process.exit(2);
}

const AUDIT = opt.rows ? resolve(opt.rows) : join(ROOT, AUDIT_REL);
if (!existsSync(AUDIT)) usage(`no such directory: ${AUDIT}`);
const DOC_AUDIT = opt.rows && existsSync(join(AUDIT, 'doc_audit.md'))
  ? join(AUDIT, 'doc_audit.md')
  : join(ROOT, DOC_AUDIT_REL);

// ---- reading a table row (the same splitter as tools/check-audit.mjs) ---------------------

// Split a table row on bars that are not escaped and not inside backticks.
function cells(line) {
  const out = [];
  let cur = '';
  let tick = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '`') tick = !tick;
    if (c === '\\' && line[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '|' && !tick) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out.slice(1, -1).map(s => s.trim());
}

const unbar = s => s.replace(/\\\|/g, '|');
const squash = s => s.replace(/\s+/g, ' ').trim();

// Prose (claims, notes, places): emphasis marks out, code marks kept, escaped bars plain.
function tidy(s) {
  return squash(
    unbar(s)
      .replace(/<br\s*\/?>/gi, ' ')
      .split(/(`[^`]*`)/)
      .map((part, i) => (i % 2
        ? part
        : part.replace(/\*\*/g, '').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1$2')))
      .join('')
  );
}

// Find the "quoted" and `code` pieces of a cell. Returns them with their positions, and the
// cell with those pieces blanked out, so that tags, addresses and row names are only ever
// looked for in the author's own words and never inside a quote.
function scan(s) {
  const spans = [];
  let masked = '';
  let unbalanced = false;
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    let end = -1;
    if (c === '`') {
      end = s.indexOf('`', i + 1);
    } else if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      end = j < s.length ? j : -1;
    } else {
      masked += c;
      i++;
      continue;
    }
    if (end < 0) { unbalanced = true; masked += c; i++; continue; }
    spans.push({ type: c === '`' ? 'c' : 'q', start: i, end: end + 1, inner: s.slice(i + 1, end) });
    masked += '\u0000'.repeat(end + 1 - i);
    i = end + 1;
  }
  return { s, masked, spans, unbalanced };
}

const unwrap = sp => (sp.type === 'q' ? unbar(sp.inner.replace(/\\"/g, '"')) : unbar(sp.inner)).trim();
const spansIn = (sc, a, b) => sc.spans.filter(sp => sp.start >= a && sp.end <= b);
const verbatim = (sc, a, b) => squash(unbar(sc.s.slice(a, b)));

// Move a past leading separators, b back over trailing ones.
function trimRange(sc, a, b) {
  while (a < b && /[\s:;,]/.test(sc.masked[a])) a++;
  while (b > a && /[\s;,]/.test(sc.masked[b - 1])) b--;
  return [a, b];
}

// Does a piece of prose say something beyond naming rows?
const FILLER = new Set(['rests', 'rest', 'on', 'and', 'to', 'see', 'for', 'the', 'other', 'three', 'of', 'row', 'rows', 'none', 'with', 'tracker', 'advisory', 'in']);
function substantive(text) {
  const words = (text.replace(/\b[A-Z]{1,2}\d+\b/g, ' ').match(/[A-Za-z][A-Za-z'-]+/g) || [])
    .filter(w => !FILLER.has(w.toLowerCase()));
  return words.length >= 3;
}

// Prose kept for a row's note: tidied, with the separators at either end removed.
const proseOf = text => tidy(text).replace(/^[\s.:;,]+|[\s:;,]+$/g, '');

// The words of [a, b), up to and including its last quoted piece, are the quote; what
// follows is prose. One piece alone is returned without its quote marks.
function quoteAndTail(sc, a, b) {
  [a, b] = trimRange(sc, a, b);
  const sp = spansIn(sc, a, b);
  if (!sp.length) return { tail: verbatim(sc, a, b) };
  const last = sp[sp.length - 1];
  let e = last.end;
  const single = sp.length === 1 && sp[0].start === a;
  if (!single) while (e < b && sc.masked[e] === ')') e++;
  const quote = single ? unwrap(last) : verbatim(sc, a, e);
  let t = e;
  while (t < b && /[\s.;,:]/.test(sc.masked[t])) t++;
  return { quote, tail: verbatim(sc, t, b) };
}

// A place followed by a quote, as DOC and OBS citations are written:
//   "Document name" v1.1, "Section", p. 17 "the quote" … "more of it"
// The quote is the last quoted piece (with any joined to it by an ellipsis); the place is
// everything before it, with its quote marks removed.
function placeAndQuote(sc, a, b) {
  [a, b] = trimRange(sc, a, b);
  while (b > a && /[\s.;,]/.test(sc.masked[b - 1])) b--;
  const sp = spansIn(sc, a, b);
  let run = -1;
  if (sp.length && sp[sp.length - 1].end === b) {
    run = sp.length - 1;
    while (run > 0 && /^\s*(…|\.\.\.)\s*$/.test(sc.masked.slice(sp[run - 1].end, sp[run].start))) run--;
  }
  const placeEnd = run < 0 ? b : sp[run].start;
  let place = '';
  let at = a;
  for (const p of sp) {
    if (p.start >= placeEnd) break;
    place += sc.s.slice(at, p.start) + (p.type === 'c' ? p.inner : unwrap(p));
    at = p.end;
  }
  place += sc.s.slice(at, placeEnd);
  const out = { where: tidy(place).replace(/[\s,;:]+$/, '') };
  if (run >= 0) out.quote = run === sp.length - 1 ? unwrap(sp[run]) : verbatim(sc, sp[run].start, b);
  return out;
}

// Row names in the author's own words. "CR16 to CR22" and "C1-C3" name every row between.
function rowRefs(masked, isId, self) {
  const out = [];
  const add = id => { if (id !== self && isId(id) && !out.includes(id)) out.push(id); };
  const RANGE = /\b([A-Z]{1,2})(\d+)\s*(?:to|-|–)\s*\1(\d+)\b/g;
  const rest = masked.replace(RANGE, (m, p, from, to) => {
    const lo = Number(from);
    const hi = Number(to);
    if (isId(p + from) && isId(p + to) && hi > lo && hi - lo < 100) {
      for (let n = lo; n <= hi; n++) add(p + n);
      return ' '.repeat(m.length);
    }
    return m;
  });
  for (const m of rest.matchAll(/\b[A-Z]{1,2}\d+\b/g)) add(m[0]);
  return out;
}

// Cut a cell into the prose before the first tag and one piece per tag.
function segments(sc, tagRe) {
  const hits = [...sc.masked.matchAll(tagRe)].map(m => ({ tag: m[0], start: m.index, bodyStart: m.index + m[0].length }));
  hits.forEach((h, i) => { h.end = i + 1 < hits.length ? hits[i + 1].start : sc.s.length; });
  return { prefixEnd: hits.length ? hits[0].start : sc.s.length, hits };
}

const URL_RE = /https?:\/\/[^\s\u0000)]+/g;
const stripUrl = u => u.replace(/[.,;:]+$/, '');

// ---- the 0.1.12 rows ---------------------------------------------------------------------

const notes = []; // what did not parse cleanly
const note = (file, id, msg) => notes.push(`${file} ${id}: ${msg}`);

const STATUS = { VERIFIED: 'verified', INF: 'inferred', UNVERIFIED: 'unverified', CORRECTED: 'verified', RECHECK: 'unverified' };

function parseEvidence12(ev, file, id, isId, statusCell) {
  const sc = scan(ev);
  if (sc.unbalanced) note(file, id, 'a quote mark or backtick in the Evidence cell has no partner');
  const { prefixEnd, hits } = segments(sc, /\b(?:SRC12|WEB|DOC|OBS)\b(?=\s)/g);
  const sources = [];
  const prose = [];
  const keep = text => { if (text && substantive(text)) prose.push(proseOf(text)); };
  keep(sc.s.slice(0, prefixEnd));

  for (const h of hits) {
    const a = h.bodyStart;
    const b = h.end;
    const sp = spansIn(sc, a, b);
    if (h.tag === 'SRC12') {
      // SRC12 `path:line` "quote"
      const loc = sp[0];
      if (!loc || loc.type !== 'c' || sc.masked.slice(a, loc.start).trim() || !/^[^:]+:\d+(-\d+)?$/.test(loc.inner.trim())) {
        note(file, id, 'an SRC12 citation is not in the form  SRC12 `path:line` "quote"');
        sources.push({ kind: 'source', where: verbatim(sc, ...trimRange(sc, a, b)) });
        continue;
      }
      const src = { kind: 'source', where: loc.inner.trim() };
      const q = sp[1];
      let restFrom = loc.end;
      if (q && !sc.masked.slice(loc.end, q.start).trim()) { src.quote = unwrap(q); restFrom = q.end; }
      else note(file, id, `the SRC12 citation of ${src.where} has no quote`);
      sources.push(src);
      keep(sc.s.slice(restFrom, b));
    } else if (h.tag === 'WEB') {
      // WEB <url> (read date) "quote"
      const urls = [];
      for (const m of sc.masked.slice(a, b).matchAll(URL_RE)) urls.push({ at: a + m.index, end: a + m.index + stripUrl(m[0]).length, url: stripUrl(m[0]) });
      for (const p of sp) if (p.type === 'c' && /^https?:\/\//.test(p.inner)) urls.push({ at: p.start, end: p.end, url: p.inner.trim() });
      urls.sort((x, y) => x.at - y.at);
      // The body starts after the bracket that holds the read date, or after the address.
      let bodyStart = urls.length ? urls[0].end : a;
      let read;
      const rd = /\bread (\d{4}-\d{2}-\d{2})\b/.exec(sc.masked.slice(a, b));
      if (rd) {
        read = rd[1];
        const at = a + rd.index;
        const open = [];
        for (let i = a; i < at; i++) {
          if (sc.masked[i] === '(') open.push(i);
          else if (sc.masked[i] === ')') open.pop();
        }
        let close = at + rd[0].length;
        if (open.length) {
          let depth = 1;
          while (close < b && depth) { if (sc.masked[close] === '(') depth++; else if (sc.masked[close] === ')') depth--; close++; }
        }
        bodyStart = Math.max(bodyStart, close);
      } else note(file, id, 'a WEB citation gives no read date');
      if (!urls.length) note(file, id, 'a WEB citation gives no address');
      const lead = urls.filter(u => u.at < bodyStart);
      const { quote, tail } = quoteAndTail(sc, bodyStart, b);
      // Several addresses before one quote ("A, B and C each ...") share that quote.
      const places = lead.length ? lead.map(u => u.url) : [verbatim(sc, ...trimRange(sc, a, bodyStart))];
      for (const where of places) {
        const src = { kind: 'web', where };
        if (quote) src.quote = quote;
        if (read) src.read = read;
        sources.push(src);
      }
      keep(tail);
    } else {
      // DOC "name", section, p. N "quote" <url>      OBS `file`, row "x" "quote"
      const kind = h.tag === 'DOC' ? 'doc' : 'observed';
      const urls = [...sc.masked.slice(a, b).matchAll(URL_RE)];
      const u = urls[urls.length - 1];
      const src = { kind, ...placeAndQuote(sc, a, u ? a + u.index : b) };
      if (u) {
        src.url = stripUrl(u[0]);
        keep(sc.s.slice(a + u.index + src.url.length, b));
      }
      if (kind === 'doc' && !src.quote) note(file, id, 'a DOC citation has no quote');
      sources.push(src);
    }
  }
  const first = hits.length ? hits[0].tag : null;
  const refs = rowRefs(sc.masked + ' ; ' + scan(statusCell).masked, isId, id);
  for (const r of refs) sources.push({ kind: 'row', where: r });
  return { sources, note: prose.join('; '), first, refs };
}

function isOwasp(url) {
  return /^https?:\/\/([a-z0-9-]+\.)*owasp\.org\//i.test(url) || /^https?:\/\/(raw\.githubusercontent\.com|github\.com)\/GenAI-Security-Project\//i.test(url);
}

function readAudit12() {
  const files = readdirSync(AUDIT).filter(f => /^[A-Z]{2}\.md$/.test(f)).sort();
  if (!files.length) usage(`no row files (XX.md) in ${AUDIT}`);
  const texts = new Map(files.map(f => [f, readFileSync(join(AUDIT, f), 'utf8')]));
  // Every row of every file: [file, cells]
  const raw = [];
  const counts = new Map();
  const ids = new Set();
  for (const f of files) {
    const prefix = f.slice(0, 2);
    const idRe = new RegExp(`^${prefix}\\d+$`);
    counts.set(f, 0);
    for (const line of texts.get(f).split(/\r?\n/)) {
      if (!line.startsWith('|')) continue;
      const c = cells(line);
      if (c.length < 4 || !idRe.test(c[0])) continue; // header, rule, or another table
      counts.set(f, counts.get(f) + 1);
      if (ids.has(c[0])) note(f, c[0], 'the id appears twice; the later row is used');
      ids.add(c[0]);
      raw.push([f, c]);
    }
  }
  const isId = id => ids.has(id);
  const rows = {};
  const weakPoints = {};
  const first = {}; // id -> tag of its first citation
  const named = {}; // id -> rows it names
  for (const [f, c] of raw) {
    const id = c[0];
    const file = `${AUDIT_REL}/${f}`;
    const statusCell = c[c.length - 1];
    const word = statusCell.split(/[\s(]/)[0];
    let status = STATUS[word];
    if (!status || word === 'CORRECTED' || word === 'RECHECK') {
      note(f, id, `status "${statusCell}" is not VERIFIED, INF or UNVERIFIED; taken as unverified`);
      status = 'unverified';
    }
    if (f === 'WP.md') {
      if (c.length !== 13) note(f, id, `${c.length} cells where the register has 13; columns read from each end`);
      const col = i => tidy(c[i] ?? '');
      const list = s => (s && s !== 'none' ? s.split(/\s*,\s*/).filter(Boolean) : []);
      const ev = c[c.length - 2];
      const refs = rowRefs(scan(ev + ' ; ' + statusCell).masked, isId, id);
      const left = ev.replace(/\b[A-Z]{2}\d+\b/g, '').replace(/[\s,;.]|\bnone\b|\band\b/g, '');
      if (left) note(f, id, `the Evidence cell holds more than row names: "${ev.slice(0, 80)}"`);
      const claim = col(3);
      weakPoints[id] = {
        kind: 'weak-point',
        claim,
        status: /^withdrawn:/i.test(claim) ? 'withdrawn' : status,
        file,
        component: col(1),
        category: col(2),
        who: list(col(4)),
        how: col(5),
        stops: col(6),
        check: col(7),
        canCheck: col(8),
        fix: col(9),
        asi: list(col(10)),
        sources: refs.map(r => ({ kind: 'row', where: r })),
      };
      continue;
    }
    if (c.length !== 4) note(f, id, `${c.length} cells where a row has 4; the middle ones are read as Evidence`);
    const claim = tidy(c[1]);
    const ev = parseEvidence12(c.slice(2, c.length - 1).join(' | '), f, id, isId, statusCell);
    if (/^withdrawn:/i.test(claim)) status = 'withdrawn';
    first[id] = ev.first;
    named[id] = ev.refs;
    const row = { claim, status, badge: null, file, sources: ev.sources };
    if (ev.note) row.note = ev.note;
    rows[id] = row;
    if (!ev.sources.length) note(f, id, `no citation and no row named in the Evidence cell: "${squash(c[2]).slice(0, 80)}"`);
  }
  // Badges, once every row is known (a row with no citation looks at the rows it names).
  const byTag = id => {
    const r = rows[id];
    if (first[id] === 'SRC12') return 'DOCS 0.1.12';
    if (first[id] === 'DOC') return 'OWASP';
    if (first[id] === 'OBS') return 'OBSERVED 0.1.2';
    if (first[id] === 'WEB') return isOwasp(r.sources.find(s => s.kind === 'web')?.where || '') ? 'OWASP' : 'WEB';
    return null;
  };
  const fallback = f => (f.endsWith('/OW.md') || f.endsWith('/VS.md') ? 'WEB' : 'DOCS 0.1.12');
  for (const id of Object.keys(rows)) {
    const r = rows[id];
    if (r.status === 'inferred') { r.badge = 'OUR MAPPING'; continue; }
    r.badge = byTag(id);
    if (r.badge) continue;
    const seen = new Set([id]);
    const queue = [...named[id]];
    while (queue.length && !r.badge) {
      const n = queue.shift();
      if (seen.has(n) || !rows[n]) continue;
      seen.add(n);
      r.badge = byTag(n);
      queue.push(...named[n]);
    }
    if (!r.badge) r.badge = fallback(r.file);
  }
  return { rows, weakPoints, counts };
}

// ---- the 0.1.2 rows (tasks/doc_audit.md) --------------------------------------------------

function readDocAudit() {
  const text = readFileSync(DOC_AUDIT, 'utf8');
  const lines = text.split(/\r?\n/);
  const f = 'doc_audit.md';
  // The legend: | **OBS-A** | meaning | where |
  const legend = {};
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const c = cells(line);
    const m = c.length === 3 && /^\*\*([A-Z-]+)\*\*$/.exec(c[0]);
    if (!m) continue;
    const code = /`([^`]+)`/.exec(c[2]);
    legend[m[1]] = { where: code ? code[1] : tidy(c[2]), meaning: tidy(c[1]) };
  }
  const raw = [];
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const c = cells(line);
    if (c.length >= 4 && /^[A-Z]\d+$/.test(c[0])) raw.push(c);
  }
  // scripts/check_content.py finds rows with this pattern; the two must agree.
  const py = lines.filter(l => /^\| [A-Z]\d+ \|/.test(l)).length;
  if (py !== raw.length) note(f, '-', `${raw.length} rows read here, ${py} by the pattern in scripts/check_content.py`);
  const ids = new Set(raw.map(c => c[0]));
  const isId = id => ids.has(id);
  const rows = {};
  for (const c of raw) {
    const id = c[0];
    if (rows[id]) note(f, id, 'the id appears twice; the later row is used');
    if (c.length !== 4) note(f, id, `${c.length} cells where a row has 4; the middle ones are read as Evidence`);
    const statusCell = c[c.length - 1];
    const word = (/^[A-Z]+/.exec(statusCell) || [''])[0];
    let status = STATUS[word];
    if (!status) { note(f, id, `status "${statusCell}" not understood; taken as unverified`); status = 'unverified'; }
    const claim = tidy(c[1]);
    if (/^withdrawn:/i.test(claim)) status = 'withdrawn';

    const evText = c.slice(2, c.length - 1).join(' | ');
    const sc = scan(evText);
    if (sc.unbalanced) note(f, id, 'a quote mark or backtick in the Evidence cell has no partner');
    const { prefixEnd, hits } = segments(sc, /\b(?:OBS-[PAB]|OBS|SRC|DOCS-L)\b/g);
    const sources = [];
    const prose = [];
    const keep = t => { if (t && substantive(t)) prose.push(proseOf(t)); };
    let observed = false;
    if (!hits.length && /^Observed\b/.test(evText)) {
      // Seen, but with no evidence file named: the row itself is the only record.
      observed = true;
      sources.push({ kind: 'observed', where: DOC_AUDIT_REL, quote: tidy(evText) });
      note(f, id, 'an observation with no tag and no evidence file; the cell is kept as the quote');
    } else keep(sc.s.slice(0, prefixEnd));
    for (const h of hits) {
      let [a, b] = trimRange(sc, h.bodyStart, h.end);
      for (let m; b > a && (m = /(?:^|\s)(?:and|then)$/.exec(sc.masked.slice(a, b)));) b = trimRange(sc, a, a + m.index)[1];
      const sp = spansIn(sc, a, b);
      if (h.tag === 'SRC') {
        const locs = sp.filter(p => p.type === 'c' && /^[\w./-]+:\d/.test(p.inner));
        if (!locs.length) sources.push({ kind: 'source', where: 'OpenShell v0.1.2 source' });
        for (const p of locs) sources.push({ kind: 'source', where: p.inner.trim() });
        let rest = '';
        let at = a;
        for (const p of locs) { rest += sc.s.slice(at, p.start); at = p.end; }
        keep((rest + sc.s.slice(at, b)).replace(/\s*,(?=\s*(?:,|\(|$))/g, ''));
      } else if (h.tag === 'DOCS-L') {
        sources.push({ kind: 'doc', where: (legend['DOCS-L']?.meaning || 'docs.nvidia.com/openshell/latest').split(',')[0] });
        keep(sc.s.slice(a, b));
      } else {
        observed = true;
        const src = { kind: 'observed', where: legend[h.tag]?.where || h.tag };
        if (!legend[h.tag]) note(f, id, `tag ${h.tag} is not in the "Evidence sources" table`);
        const onlyRows = !sc.s.slice(a, b).replace(/\b[A-Z]\d+\b/g, '').replace(/[\s,;.-]/g, '');
        if (b > a && !onlyRows) src.quote = sp.length === 1 && sp[0].start === a && sp[0].end === b ? unwrap(sp[0]) : tidy(sc.s.slice(a, b));
        sources.push(src);
      }
    }
    for (const r of rowRefs(sc.masked + ' ; ' + scan(statusCell).masked, isId, id)) sources.push({ kind: 'row', where: r });
    if (!sources.length) note(f, id, 'no citation and no row named in the Evidence cell');

    let badge;
    if (status === 'inferred') badge = 'OUR MAPPING';
    else if (/SRC only/.test(statusCell)) badge = 'SOURCE 0.1.2';
    else if (observed) badge = 'OBSERVED 0.1.2';
    else badge = 'SOURCE 0.1.2';
    const row = { claim, status, badge, file: DOC_AUDIT_REL, sources };
    if (prose.length) row.note = prose.join('; ');
    rows[id] = row;
  }
  return { rows, count: raw.length, text };
}

// ---- build -------------------------------------------------------------------------------

function build() {
  const a12 = readAudit12();
  const a02 = readDocAudit();
  for (const id of Object.keys(a02.rows)) if (a12.rows[id] || a12.weakPoints[id]) note('doc_audit.md', id, 'the id is also a 0.1.12 id');

  const num = id => Number(id.replace(/^[A-Z]+/, ''));
  const order = (x, y) => (x[1].file < y[1].file ? -1 : x[1].file > y[1].file ? 1
    : x[0].replace(/\d+$/, '') < y[0].replace(/\d+$/, '') ? -1 : x[0].replace(/\d+$/, '') > y[0].replace(/\d+$/, '') ? 1
      : num(x[0]) - num(y[0]));
  const rows = Object.fromEntries([...Object.entries(a12.rows), ...Object.entries(a02.rows)].sort(order));
  const weakPoints = Object.fromEntries(Object.entries(a12.weakPoints).sort(order));

  // The versions, as the files themselves state them.
  const readmePath = existsSync(join(AUDIT, 'README.md')) ? join(AUDIT, 'README.md') : join(ROOT, AUDIT_REL, 'README.md');
  const readme = existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : '';
  const t12 = /tag\s+`(v[\d.]+)`(?:,\s*commit\s+`([0-9a-f]{7,40})`)?/.exec(readme);
  const t02 = /tag\s+`(v[\d.]+)`/.exec(a02.text);
  if (!t12) note('README.md', '-', 'the 0.1.12 tag is not stated');
  if (!t02) note('doc_audit.md', '-', 'the 0.1.2 tag is not stated');

  const from = [...a12.counts].map(([f, n]) => ({ file: `${AUDIT_REL}/${f}`, rows: n }));
  from.push({ file: DOC_AUDIT_REL, rows: a02.count });
  from.sort((x, y) => (x.file < y.file ? -1 : 1));
  const built = {
    from,
    openshell: {
      v012: t02 ? t02[1] : 'v0.1.2',
      v0112: t12 ? (t12[2] ? `${t12[1]} (commit ${t12[2]})` : t12[1]) : 'v0.1.12',
    },
  };
  return { built, rows, weakPoints };
}

// One row per line: small, and a diff shows the rows that changed.
function serialise(data) {
  const block = obj => Object.entries(obj).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  return `{\n "built": ${JSON.stringify(data.built)},\n "rows": {\n${block(data.rows)}\n },\n "weakPoints": {\n${block(data.weakPoints)}\n }\n}\n`;
}

function tally(list, key) {
  const t = {};
  for (const x of list) t[key(x)] = (t[key(x)] || 0) + 1;
  return t;
}

const data = build();
const fresh = serialise(data);
const rowList = Object.values(data.rows);
for (const r of rowList) if (!BADGES.includes(r.badge)) note(r.file, '-', `badge "${r.badge}" is not one of the six`);

function summary(verb) {
  const perFile = data.built.from.map(x => `${x.file.split('/').pop().replace('.md', '')} ${x.rows}`).join(', ');
  const st = tally(rowList, r => r.status);
  const bd = tally(rowList, r => r.badge);
  const wst = tally(Object.values(data.weakPoints), r => r.status);
  const show = (t, keys) => keys.filter(k => t[k]).map(k => `${k} ${t[k]}`).join(', ');
  const STAT = ['verified', 'inferred', 'unverified', 'withdrawn'];
  return `${verb} ${OUT_REL}: ${rowList.length} rows and ${Object.keys(data.weakPoints).length} weak points from ${data.built.from.length} files (${perFile}). ` +
    `Rows: ${show(st, STAT)}. Weak points: ${show(wst, STAT)}. ` +
    `Badges: ${BADGES.map(b => `${b} ${bd[b] || 0}`).join(', ')}. ` +
    `${Buffer.byteLength(fresh)} bytes. ${notes.length} parse notes${notes.length && !opt.verbose ? ' (--verbose lists them)' : ''}.`;
}

// ---- --check -----------------------------------------------------------------------------

function check() {
  if (!existsSync(OUT)) { console.log(`${OUT_REL} is missing. Build it with: node tools/build-claims.mjs`); return 1; }
  const disk = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n');
  if (disk === fresh) { console.log(summary('up to date:')); return 0; }
  let old;
  try { old = JSON.parse(disk); } catch (e) { console.log(`${OUT_REL} is not valid JSON: ${e.message}`); return 1; }
  const diff = [];
  for (const key of ['rows', 'weakPoints']) {
    const a = old[key] || {};
    const b = data[key];
    for (const id of Object.keys(b)) {
      if (!(id in a)) diff.push(`${id}: in the rows, not in the file`);
      else if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) {
        const fields = [...new Set([...Object.keys(a[id]), ...Object.keys(b[id])])].filter(k => JSON.stringify(a[id][k]) !== JSON.stringify(b[id][k]));
        diff.push(`${id}: ${fields.join(', ')} differ${fields.length === 1 ? 's' : ''}`);
      }
    }
    for (const id of Object.keys(a)) if (!(id in b)) diff.push(`${id}: in the file, not in the rows`);
  }
  if (JSON.stringify(old.built) !== JSON.stringify(data.built)) diff.push('built: the file list, row counts or versions differ');
  if (!diff.length) diff.push('the rows are the same; only the order or layout of the file differs');
  console.log(`${OUT_REL} is out of date: ${diff.length} difference${diff.length === 1 ? '' : 's'} from a fresh build.`);
  for (const d of diff.slice(0, 200)) console.log(`  ${d}`);
  if (diff.length > 200) console.log(`  ... and ${diff.length - 200} more`);
  console.log('Rebuild with: node tools/build-claims.mjs');
  return 1;
}

// ---- --cites -----------------------------------------------------------------------------

function cites(files) {
  const all = { ...data.rows, ...data.weakPoints };
  const where = new Map(); // id -> places it is cited
  const empty = [];
  const uncited = [];
  let lists = 0;
  let bad = 0;
  for (const file of files) {
    let json;
    try { json = JSON.parse(readFileSync(resolve(file), 'utf8')); } catch (e) { console.log(`${file}: cannot read as JSON: ${e.message}`); bad++; continue; }
    const inside = relative(process.cwd(), resolve(file)).replace(/\\/g, '/');
    const rel = inside.startsWith('..') ? file.replace(/\\/g, '/').split('/').pop() : inside;
    const walk = (v, key, path) => {
      if (typeof v === 'string') {
        const found = [...v.matchAll(/\{\{([^{}]*)\}\}/g)];
        for (const m of found) {
          lists++;
          const ids = m[1].split(',').map(s => s.trim()).filter(Boolean);
          if (!ids.length) empty.push(`${rel} ${path}`);
          for (const id of ids) {
            if (!where.has(id)) where.set(id, []);
            where.get(id).push(`${rel} ${path}`);
          }
        }
        const says = v.replace(/\{\{[^{}]*\}\}/g, '').trim();
        if (!found.length && UNCITED_KEYS.has(key) && v.length > UNCITED_MIN && !says.endsWith('?') && (says.match(/[A-Za-z]{2,}/g) || []).length >= 5) {
          uncited.push(`${rel} ${path} (${v.length} chars): "${v.length > 70 ? v.slice(0, 67) + '...' : v}"`);
        }
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, key, `${path}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k, path ? `${path}.${k}` : k);
    };
    walk(json, '', '');
  }
  const idOrder = (x, y) => x.replace(/\d+$/, '').localeCompare(y.replace(/\d+$/, '')) || Number(x.replace(/\D+/g, '')) - Number(y.replace(/\D+/g, ''));
  const cited = [...where.keys()].sort(idOrder);
  const at = id => { const p = where.get(id); return `${p[0]}${p.length > 1 ? ` and ${p.length - 1} more` : ''}`; };
  const pick = test => cited.filter(id => (all[id] ? test(all[id]) : false));
  const missing = cited.filter(id => !all[id]);
  const withdrawn = pick(r => r.status === 'withdrawn');
  const unverified = pick(r => r.status === 'unverified');
  const inferred = pick(r => r.status === 'inferred');
  const old = pick(r => r.file === DOC_AUDIT_REL);

  console.log(`${files.length} file${files.length === 1 ? '' : 's'}: ${lists} citation lists, ${cited.length} distinct rows cited (of ${Object.keys(all).length}).`);
  const section = (title, ids, line) => {
    if (!ids.length) return;
    console.log(`${title} (${ids.length}):`);
    for (const id of ids) console.log(`  ${line(id)}`);
  };
  section('ERROR, cited but not a row', missing, id => `${id}   at ${at(id)}`);
  section('ERROR, cited but withdrawn', withdrawn, id => `${id}   at ${at(id)}   ${all[id].claim.slice(0, 70)}`);
  section('ERROR, cited but unverified', unverified, id => `${id}   at ${at(id)}   ${all[id].claim.slice(0, 70)}`);
  section('ERROR, an empty citation list', empty, p => p);
  section('WARNING, inferred rows: check that each sentence reads as reasoning', inferred, id => `${id}   at ${at(id)}   ${all[id].claim.slice(0, 70)}`);
  console.log(`Rows of ${DOC_AUDIT_REL} (0.1.2) cited, to re-check against 0.1.12 (${old.length}): ${old.join(', ') || 'none'}`);
  if (uncited.length) {
    console.log(`WARNING, statements with no citation list (${uncited.length}; fields ${[...UNCITED_KEYS].join(', ')} over ${UNCITED_MIN} characters):`);
    for (const u of uncited.slice(0, UNCITED_CAP)) console.log(`  ${u}`);
    if (uncited.length > UNCITED_CAP) console.log(`  ... and ${uncited.length - UNCITED_CAP} more`);
  }
  const disk = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : null;
  if (disk !== fresh) console.log(`WARNING, ${OUT_REL} on disk is ${disk === null ? 'missing' : 'not what these rows build'}: the ids were checked against the rows, not the file. Run --check.`);
  const errors = missing.length + withdrawn.length + unverified.length + empty.length + bad;
  console.log(errors ? `${errors} citation problem${errors === 1 ? '' : 's'}.` : `Citations OK${inferred.length ? `, ${inferred.length} inferred to read` : ''}.`);
  return errors ? 1 : 0;
}

// ---- run ---------------------------------------------------------------------------------

let code = 0;
if (opt.check) code = Math.max(code, check());
if (opt.cites) code = Math.max(code, cites(opt.cites));
if (!opt.check && !opt.cites) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, fresh);
  console.log(summary('wrote'));
}
if (opt.verbose) for (const n of notes) console.error(`note: ${n}`);
process.exit(code);
