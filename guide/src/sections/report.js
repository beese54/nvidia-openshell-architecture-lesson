// Your report: "Read your own Inspector report". The reader picks the JSON report the Inspector
// wrote on their machine (watch/reports/<date>.json). It is read here, in the browser, and goes
// nowhere: FileReader reads it, src/yourreport.js checks it (size, JSON, no prototype names, the
// report's shape), and the page's memory holds it until Clear or until the page is closed. No
// request is made, nothing is stored, nothing in it is shown as HTML, followed as a link or
// loaded as an image: every value is set with textContent.
//
//   { "type": "report", "title": "...", "body": "...", "getIt"?: { "text", "link", "url" },
//     "weakPoints": "../data/weakmap.json", "example": "../data/example-report.json", "forMe": "..." }
//
// "Try a made-up example" is the first button: most readers have no report yet. getIt is one plain
// line on where the Inspector comes from (getItHtml, used by the further section too).
//
// "Try a made-up example" loads the example report built by tools/build-weakmap.mjs --example
// from the Inspector's test fixtures. It is fetched with the page, before the reader does
// anything, so loading it later makes no request either.
//
// Once a report is loaded, the weak-point map shows the reader's answer on every entry and every
// square, and this section lists the weak findings first. Class names start with "yr-" ("your
// report"); "rp-" belongs to the recap.

import { h, esc, sentences } from '../markup.js';
import { oursMark } from '../ours.js';
import { loadFile } from '../setup.js';
import { checkReport, yourReport, splitText, ANSWER_WORDS, MAX_BYTES } from '../yourreport.js';

const t = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
};
const EXAMPLE = 'the made-up example';
// A weak point's title, as the map gives it: in plain words with the detail off when the map's data
// carries them (an entry's `plain`), the register's own title with the detail on.
const titled = (el, e, fallback) => {
  const reg = e.title || fallback;
  if (!e.plain) el.textContent = reg;
  else el.append(t('span', 'd1', sentences(e.plain.weak)[0] || e.plain.weak), t('span', 'd2', reg));
  return el;
};

// One plain line on where the Inspector comes from, with a link to it, marked as this project's own.
export function getItHtml(g, lesson) {
  if (!g) return '';
  return `<p class="get-it">${esc(g.text)}${oursMark(lesson)} <a class="get-it-a" href="${esc(g.url)}" rel="noopener">${esc(g.link)}</a></p>`;
}

export default {
  type: 'report',
  label: () => 'Your report',
  load: async (section, ctx) => {
    const [map, example] = await Promise.all([
      loadFile(ctx.getJson, section.weakPoints),
      fetch(`lessons/${section.example}`, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${section.example}: ${r.status}`)))),
    ]);
    return { map, example };
  },
  render(section, { lesson }) {
    return h(`<div class="yr">
      <div class="yr-open">
        <div class="yr-btns">
          <button type="button" class="btn yr-example">Try a made-up example</button>
          <label class="btn btn-quiet yr-pick"><input type="file" class="yr-file" accept=".json,application/json">Choose your report file</label>
          <button type="button" class="btn btn-quiet yr-clear" disabled>Clear</button>
        </div>
        ${getItHtml(section.getIt, lesson)}
        <p class="yr-msg" role="status" aria-live="polite"></p>
        <ul class="yr-promise">
          <li><b>Read here, sent nowhere.</b> Your browser reads the file on this page. It is not uploaded, and the page asks no server for anything while it reads it.</li>
          <li><b>Kept only while the page is open.</b> Nothing is saved on your device or in the address. Clear forgets it at once.</li>
          <li><b>Shown as plain text.</b> Whatever the file holds is shown as words: no link in it is followed and nothing in it runs.</li>
        </ul>
      </div>
      <div class="yr-sum" aria-live="polite"></div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { map, example } = ctx.data;
    const byId = new Map(map.entries.map((e) => [e.id, e]));
    const wm = ctx.lesson.sections.find((s) => s.type === 'weakMap' && !s.hold);
    const stageNames = wm ? wm.stages : map.stages.map((s) => s.name);
    const box = wrap.querySelector('.yr'); // data-loaded: yes or no
    const input = wrap.querySelector('.yr-file');
    const msg = wrap.querySelector('.yr-msg');
    const sum = wrap.querySelector('.yr-sum');
    const clearBtn = wrap.querySelector('.yr-clear');

    function say(text, kind) {
      msg.textContent = text;
      msg.dataset.kind = kind || '';
    }
    function take(text, name) {
      const r = checkReport(text);
      if (!r.ok) {
        say(r.why, 'refused');
        return false;
      }
      yourReport.set(r.report, name);
      say(`Opened ${name}. It is held in this page only.`, 'ok');
      return true;
    }

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const name = file.name.length > 80 ? `${file.name.slice(0, 77)}...` : file.name;
      if (file.size > MAX_BYTES) {
        say(`This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. An Inspector report is much smaller, so it was not opened.`, 'refused');
        input.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => take(String(reader.result), `“${name}”`);
      reader.onerror = () => say('The file could not be read.', 'refused');
      reader.readAsText(file);
      input.value = '';
    });
    wrap.querySelector('.yr-example').addEventListener('click', () => take(example, EXAMPLE));
    clearBtn.addEventListener('click', () => {
      yourReport.clear();
      input.value = '';
      say('Cleared. The page has forgotten the report.', 'ok');
    });

    // The summary: built from elements and text nodes only.
    function draw(cur) {
      sum.replaceChildren();
      clearBtn.disabled = !cur;
      box.dataset.loaded = cur ? 'yes' : 'no';
      if (!cur) return;
      const rep = cur.report;
      const onMap = rep.findings.filter((f) => byId.has(f.id));
      const offMap = rep.findings.length - onMap.length;

      const head = t('div', 'yr-head');
      const when = t('p', 'yr-when');
      when.append('Written ', t('b', null, rep.when.slice(0, 10)), rep.openshell ? `, for OpenShell ${rep.openshell}.` : '.');
      head.append(t('p', 'yr-kick', cur.name === EXAMPLE ? 'The made-up example' : 'Your report'), when);
      if (rep.openshell && rep.registerDescribes && rep.openshell !== rep.registerDescribes) head.append(t('p', 'yr-note', `The map describes OpenShell ${rep.registerDescribes}; this report is from ${rep.openshell}. Where the two differ, trust the report's own words.`));
      sum.append(head);

      // the four answers, weak first
      const counts = t('ul', 'yr-counts');
      for (const a of ['weak', 'unknown', 'cannot-be-checked', 'sound']) {
        const li = t('li', `yr-count yr-count--${a}`);
        li.dataset.answer = a;
        li.append(t('b', null, String(rep.counts[a])), t('span', 'yr-cw', ANSWER_WORDS[a].word), t('span', 'yr-cs', ANSWER_WORDS[a].say));
        counts.append(li);
      }
      sum.append(counts);

      const weak = onMap.filter((f) => f.answer === 'weak');
      const changeable = weak.filter((f) => f.family !== 'fixed').sort((a, b) => a.serious - b.serious || (a.stage || 0) - (b.stage || 0));
      const built = weak.filter((f) => f.family === 'fixed');
      const list = t('div', 'yr-weak');
      list.append(t('h3', 'yr-h', changeable.length ? `Weak, most serious first (${changeable.length})` : 'Nothing found weak that a setting changes'));
      if (!changeable.length) list.append(t('p', 'yr-none', `That is not a clean bill of health: ${rep.counts.unknown} could not be told, and ${rep.counts['cannot-be-checked']} are questions only you can answer.`));
      const ol = t('ol', 'yr-list');
      for (const f of changeable) {
        const e = byId.get(f.id);
        const li = t('li', 'yr-item');
        li.dataset.entry = f.id;
        li.append(t('p', 'yr-where', `Stage ${e.stage} · ${stageNames[e.stage - 1]}`), titled(t('p', 'yr-title'), e, 'A named setting or file; its words are in the detail.'));
        if (f.means) li.append(splitText(t('p', 'yr-means'), f.means));
        if (f.seen) {
          const seen = t('p', 'yr-seen d2');
          seen.append(t('b', null, 'What was seen: '), document.createTextNode(f.seen));
          li.append(seen);
        }
        const go = t('button', 'yr-go', 'Show on the map');
        go.type = 'button';
        go.addEventListener('click', () => document.dispatchEvent(new CustomEvent('weakmap:show', { detail: { id: f.id } })));
        li.append(go);
        ol.append(li);
      }
      list.append(ol);
      sum.append(list);

      if (built.length) {
        const d = t('details', 'yr-more');
        d.append(t('summary', null, `Built into OpenShell: ${built.length} weak points no setting changes`));
        const ul = t('ul', 'yr-built');
        for (const f of built) ul.append(titled(t('li'), byId.get(f.id), 'A named setting or file.'));
        d.append(ul);
        sum.append(d);
      }
      if (rep.couldNotSee.length) {
        const d = t('details', 'yr-more');
        d.append(t('summary', null, `What this run could not see (${rep.couldNotSee.length})`));
        const ul = t('ul', 'yr-cns');
        for (const s of rep.couldNotSee) ul.append(splitText(t('li'), s));
        d.append(ul);
        sum.append(d);
      }
      if (offMap) sum.append(t('p', 'yr-note', `${offMap} finding${offMap === 1 ? ' names a weak point' : 's name weak points'} this map does not show; ${offMap === 1 ? 'it is' : 'they are'} in the report file itself.`));
    }
    yourReport.subscribe(draw);
    draw(yourReport.value);
  },
};
