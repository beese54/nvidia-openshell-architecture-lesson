// Weak-point map: "Where it can still break". The register's weak points (guide/data/weakmap.json,
// built by tools/build-weakmap.mjs) as a grid: the nine stages across, four kinds of thing down
// (software, settings, routines, people). Each square shows how many weak points it holds and a mark
// for the weakest evidence among them; beside the grid, a reading column lists them in plain words.
//
//   { "type": "weakMap", "title": "...", "body": "...", "weakPoints": "../data/weakmap.json",
//     "data": "parts/situation.json", "stages": [9 plain names], "rows": [{ kind, name, note }],
//     "forMe": "..." }
//
// A square is picked by pointing at it (a preview), clicking or tapping it (it stays), or from the
// keyboard: Tab reaches the grid, the arrow keys, Home and End move, and the square with focus is the
// one read. On a wide window the reading is a column of fixed size beside the grid, so nothing moves
// when the pointer does; below 981 px the grid turns (stages down) and the reading opens under the
// row of the square that was tapped.
//
// Three filters, each a switch: "only what my answers make relevant" (the rule is written in
// tools/build-weakmap.mjs, RELEVANCE; it uses the answers of the situation section, from the
// address), "only people" (a person is the weak point or a way in) and "only what the Inspector
// checks". With a report loaded (src/yourreport.js), every entry and every square also shows the
// reader's own answer: sound, weak, unknown or cannot be checked. Report text is set as text only.
//
// Plain words: when the data carries them (an entry's `plain`, from guide/data/weakmap-plain.json),
// an entry's title, weak point, how it is used and fix are said in them with the detail off, and the
// register's own text replaces them with the detail on. The evidence status shows in both.

import { esc, h, rich, sentences, mark as srcMark } from '../markup.js';
import { figureChrome } from '../figure.js';
import { dress } from '../cite.js';
import { loadFile, setupFor } from '../setup.js';
import { yourReport, worstAnswer, splitText, ANSWER_WORDS } from '../yourreport.js';

export const STATUS_WORDS = {
  verified: { word: 'Checked in the source', short: 'checked in the source' },
  inferred: { word: 'Our reasoning', short: 'our reasoning' },
  unverified: { word: 'Not yet checked', short: 'not yet checked' },
};
const STATUS_ORDER = ['unverified', 'inferred', 'verified']; // weakest evidence first
const USED_BY = {
  supplier: 'someone who makes or ships a part, or has broken into them',
  'hijacked agent': 'the agent itself, once something it read has taken it over',
  outsider: 'someone outside, with no account',
  'compromised user': 'someone with your stolen account, keys or laptop',
  'tricked user': 'you, talked into it',
  insider: 'someone on your team',
};
const WHO = { you: 'You', team: 'Your team', either: 'You or your team' };

// The rule behind "only what my answers make relevant" (tools/build-weakmap.mjs, RELEVANCE).
export const relevant = (e, answers) => !e.only || e.only.some((alt) => Object.entries(alt).every(([q, cs]) => cs.includes([].concat(answers[q])[0])));

const sentencesHtml = (list, lesson, { skip = null } = {}) =>
  list
    .filter(([s]) => s !== skip)
    .map(([s, tech]) => (tech ? `<span class="d2">${rich(s, lesson)} </span>` : `${rich(s, lesson)} `))
    .join('')
    .trim();
const hasPlain = (list, skip) => list.some(([s, t]) => !t && s !== skip);

export default {
  type: 'weakMap',
  label: () => 'Weak points',
  load: async (section, ctx) => {
    const [map, file] = await Promise.all([loadFile(ctx.getJson, section.weakPoints), section.data ? loadFile(ctx.getJson, section.data) : null]);
    return { map, file };
  },
  render(section, { index, data }) {
    const n = data.map.entries.length;
    return h(`<div class="wm">
      <div class="wm-grid">
        <figure class="fig wm-fig">
          ${figureChrome(index + 1, `${n} weak points, stage by stage`)}
          <div class="wm-tools" role="group" aria-label="Filters">
            <button type="button" class="wm-chip" data-filter="mine" aria-pressed="false"><i aria-hidden="true"></i>Only what my answers make relevant</button>
            <button type="button" class="wm-chip" data-filter="people" aria-pressed="false"><i aria-hidden="true"></i>Only people</button>
            <button type="button" class="wm-chip" data-filter="inspector" aria-pressed="false"><i aria-hidden="true"></i>Only what the Inspector checks</button>
          </div>
          <p class="wm-status" aria-live="polite"></p>
          <div class="wm-matrix" role="group" aria-label="Weak points by stage. Arrow keys move from square to square."></div>
          <div class="wm-legend">
            <p class="wm-leg-ev"><span class="wm-lk"><i class="wm-ev wm-ev--verified"></i>checked in the source</span><span class="wm-lk"><i class="wm-ev wm-ev--inferred"></i>our reasoning</span><span class="wm-lk"><i class="wm-ev wm-ev--unverified"></i>not yet checked</span><span class="wm-lk-note">each square shows its weakest evidence</span></p>
            <p class="wm-leg-rp"></p>
          </div>
        </figure>
        <div class="wm-read" tabindex="-1"></div>
      </div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { lesson } = ctx;
    const { map, file } = ctx.data;
    const entries = map.entries;
    const stageNames = section.stages;
    const rows = section.rows;
    const S = file ? setupFor(file, lesson.parts.map((p) => p.id)) : null;
    const qs = file ? file.situation.questions : [];
    const matrix = wrap.querySelector('.wm-matrix');
    const read = wrap.querySelector('.wm-read');
    const grid = wrap.querySelector('.wm-grid');
    const statusEl = wrap.querySelector('.wm-status');
    const legRp = wrap.querySelector('.wm-leg-rp');
    const chips = [...wrap.querySelectorAll('.wm-chip')];
    const narrow = matchMedia('(max-width: 980px)');
    const filters = { mine: false, people: false, inspector: false };
    const byCell = new Map(); // "stage:kind" -> entries (all)
    for (const e of entries) {
      const k = `${e.stage}:${e.kind}`;
      if (!byCell.has(k)) byCell.set(k, []);
      byCell.get(k).push(e);
    }
    const keyOf = (stage, kind) => `${stage}:${kind}`;
    const answers = () => (S ? S.answers.value : {});
    const shownOf = (list) => list.filter((e) => (!filters.mine || relevant(e, answers())) && (!filters.people || e.people) && (!filters.inspector || e.inspector));
    const rp = () => yourReport.value;
    const answerOf = (e) => (rp() && rp().byId.get(e.id) ? rp().byId.get(e.id).answer : null);
    const maxCount = Math.max(...[...byCell.values()].map((l) => l.length));

    let pinned = keyOf(1, rows[0].kind);
    let shown = null;
    let paints = 0;
    let openId = null; // an entry to open when its square is drawn (from the report's summary)

    // ---------------------------------------------------------------- the grid
    function cellHtml(stage, row) {
      const k = keyOf(stage, row.kind);
      return `<button type="button" class="wm-cell" data-cell="${k}" data-stage="${stage}" data-kind="${esc(row.kind)}" tabindex="-1" aria-pressed="false"><span class="wm-n"></span><i class="wm-ev" aria-hidden="true"></i><span class="wm-ans" aria-hidden="true"></span></button>`;
    }
    const stageHead = (i) => `<span class="wm-sh"><b>${i + 1}</b>${esc(stageNames[i])}</span>`;
    const rowHead = (r) => `<span class="wm-rh"><b>${esc(r.name)}</b><span>${esc(r.note)}</span></span>`;
    function build() {
      const tall = narrow.matches;
      matrix.dataset.mode = tall ? 'tall' : 'wide';
      if (!tall) {
        matrix.innerHTML = `<div class="wm-row wm-row--head"><span class="wm-corner" aria-hidden="true"></span>${stageNames.map((_, i) => stageHead(i)).join('')}</div>${rows
          .map((r) => `<div class="wm-row" data-kind="${esc(r.kind)}">${rowHead(r)}${stageNames.map((_, i) => cellHtml(i + 1, r)).join('')}</div>`)
          .join('')}`;
      } else {
        matrix.innerHTML = `<div class="wm-row wm-row--head"><span class="wm-corner" aria-hidden="true"></span>${rows.map((r) => `<span class="wm-ch">${esc(r.name)}</span>`).join('')}</div>${stageNames
          .map((_, i) => `<div class="wm-row" data-stage="${i + 1}">${stageHead(i)}${rows.map((r) => cellHtml(i + 1, r)).join('')}</div>`)
          .join('')}`;
      }
      // the reading sits beside the grid when wide, under the picked square's row when tall
      if (!tall) grid.appendChild(read);
      count();
      press(pinned, false);
    }
    const cells = () => [...matrix.querySelectorAll('.wm-cell')];
    const cellEl = (k) => matrix.querySelector(`.wm-cell[data-cell="${k}"]`);

    // Numbers, marks and answers in every square, for the filters and the report as they stand.
    function count() {
      let total = 0;
      const rpNow = rp();
      for (const c of cells()) {
        const [stage, kind] = c.dataset.cell.split(':');
        const all = byCell.get(c.dataset.cell) || [];
        const list = shownOf(all);
        total += list.length;
        const worst = STATUS_ORDER.find((s) => list.some((e) => e.status === s)) || null;
        c.querySelector('.wm-n').textContent = list.length ? String(list.length) : '·';
        c.dataset.count = String(list.length);
        c.dataset.worst = worst || '';
        c.classList.toggle('is-empty', !list.length);
        c.style.setProperty('--heat', String(list.length ? 0.18 + (0.82 * list.length) / maxCount : 0));
        const ev = c.querySelector('.wm-ev');
        ev.className = `wm-ev${worst ? ` wm-ev--${worst}` : ''}`;
        const ans = c.querySelector('.wm-ans');
        const tally = rpNow ? tallyOf(list) : null;
        const w = tally ? worstAnswer(Object.keys(tally).filter((a) => tally[a])) : null;
        c.dataset.answer = w || '';
        ans.textContent = w === 'weak' ? `${tally.weak} weak` : '';
        const stageName = stageNames[Number(stage) - 1];
        const rowName = rows.find((r) => r.kind === kind).name;
        c.setAttribute(
          'aria-label',
          `Stage ${stage}, ${stageName}. ${rowName}: ${list.length ? `${list.length} weak point${list.length === 1 ? '' : 's'}, weakest evidence ${STATUS_WORDS[worst].short}` : 'none listed'}${tally && list.length ? `. Your report: ${tallyWords(tally)}` : ''}.`,
        );
      }
      statusEl.textContent = filterSay(total);
      legRp.innerHTML = rpNow
        ? `<span class="wm-lk"><i class="wm-a wm-a--weak"></i>weak</span><span class="wm-lk"><i class="wm-a wm-a--unknown"></i>unknown</span><span class="wm-lk"><i class="wm-a wm-a--cannot-be-checked"></i>a question for you</span><span class="wm-lk"><i class="wm-a wm-a--sound"></i>sound</span><span class="wm-lk-note">the line under a square: your report's worst answer there</span>`
        : `<span class="wm-lk-note">Open your own Inspector report in the next section, and each square shows what it found.</span>`;
      matrix.dataset.report = rpNow ? 'yes' : 'no';
      return total;
    }
    const tallyOf = (list) => {
      const t = { weak: 0, unknown: 0, 'cannot-be-checked': 0, sound: 0, none: 0 };
      for (const e of list) t[answerOf(e) || 'none']++;
      return t;
    };
    const tallyWords = (t) =>
      ['weak', 'unknown', 'cannot-be-checked', 'sound']
        .filter((a) => t[a])
        .map((a) => `${t[a]} ${a === 'cannot-be-checked' ? 'cannot be checked' : a}`)
        .concat(t.none ? [`${t.none} not in the report`] : [])
        .join(', ') || 'nothing';
    function filterSay(total) {
      const on = Object.keys(filters).filter((k) => filters[k]);
      if (!on.length) return `Showing all ${entries.length} weak points the register lists.`;
      return `Showing ${total} of ${entries.length}, with ${on.length === 1 ? 'one filter' : `${on.length} filters`} on.`;
    }
    function answersSay() {
      if (!S) return '';
      const a = answers();
      const label = (qid) => {
        const q = qs.find((x) => x.id === qid);
        const c = q && q.choices.find((x) => x.id === [].concat(a[qid])[0]);
        return c ? c.label : '';
      };
      const p = new URLSearchParams(location.search);
      const given = qs.some((q) => p.has(q.id));
      const sit = [...document.querySelectorAll('.sec')].find((x) => x.dataset.type === 'situation');
      return `<p class="wm-rule"><b>For your answers</b> (${esc(label('where'))}; ${esc(label('who'))})${given ? '' : ', the starting answers until you answer the questions in “Fit the room to your situation”'}: a weak point is left out only when it is tied to a way of building the room you did not pick, or to a team's sign-in when only you use it. Everything else can reach any setup, so it stays.${sit ? ` <a class="wm-go" href="#${sit.id}">Change your answers</a>` : ''}</p>`;
    }

    // ---------------------------------------------------------------- the reading
    function entryHtml(e, open) {
      const st = STATUS_WORDS[e.status];
      const ans = answerOf(e);
      const regTitle = e.title ? rich(e.title, lesson) : 'This weak point is about a named setting or file. Its words are in the detail.';
      // With plain words (e.plain, from guide/data/weakmap-plain.json) the title, the weak point,
      // how it is used and the fix are said in them with the detail off, and the register's own
      // text takes their place only with the detail on. Without them, as before: the register's
      // plain sentences at the first depth, its technical ones in the detail.
      const pl = e.plain || null;
      const plainWeak = pl ? sentences(pl.weak) : [];
      const title = pl ? `<span class="d1">${rich(plainWeak[0] || pl.weak, lesson)}</span><span class="d2">${regTitle}</span>` : regTitle;
      const field = (label, list, skip, fallback, depth = '') => {
        if (!list.length) return '';
        if (!hasPlain(list, skip)) {
          const tech = sentencesHtml(list, lesson, { skip });
          if (!tech && !fallback) return '';
          return `<div class="wm-f${fallback ? depth : ' d2'}"><dt>${label}</dt><dd>${fallback ? `<span class="wm-fall">${fallback}</span>` : ''}${tech}</dd></div>`;
        }
        return `<div class="wm-f${depth}"><dt>${label}</dt><dd>${sentencesHtml(list, lesson, { skip })}</dd></div>`;
      };
      // One of the three fields: the plain words at the first depth and the register's text in the
      // detail when there are plain words; the register's text alone when there are none.
      const told = (label, list, skip, words, fallback) =>
        pl
          ? `${words && words.trim() ? `<div class="wm-f d1"><dt>${label}</dt><dd>${rich(words, lesson)}</dd></div>` : ''}${field(label, list, skip, null, ' d2')}`
          : field(label, list, skip, fallback);
      const stops = e.stopped
        ? field('What stops it', e.stops, null, 'Something does: it is a setting or a file, named in the detail.')
        : `<div class="wm-f"><dt>What stops it</dt><dd><b class="wm-none">Nothing in OpenShell.</b> ${sentencesHtml(
            e.stops.map(([s, t], i) => [i === 0 ? s.replace(/^nothing in OpenShell\b[\s,;:.]*/i, '').replace(/^./, (c) => c.toUpperCase()) : s, t]).filter(([s]) => s.trim() && !/^\(?\)?\.?$/.test(s)),
            lesson,
          )}</dd></div>`;
      const insp = e.inspector
        ? e.canRun === 'partly'
          ? 'The Inspector checks this, as far as a machine can; the rest is a question for you.'
          : 'The Inspector checks this.'
        : e.canRun === 'no'
          ? 'A machine cannot check this. It is a question for you.'
          : 'A machine could check this, but the Inspector has no check for it yet.';
      const who = e.kind === 'person' ? `<span class="wm-who">${esc(WHO[e.who] || 'You')}</span>` : '';
      return `<li class="wm-e" data-entry="${esc(e.id)}"${ans ? ` data-answer="${ans}"` : ''}>
        <details${open ? ' open' : ''}>
          <summary>
            <span class="wm-tags"><span class="wm-evt wm-evt--${e.status}">${esc(st.word)}</span>${ans ? `<span class="wm-ant wm-ant--${ans}">Your report: ${esc(ANSWER_WORDS[ans].word)}</span>` : ''}${who}</span>
            <span class="wm-t">${title}</span>
          </summary>
          <dl class="wm-dl">
            ${told('The weak point', e.weak, e.titleFrom === 'weak' ? e.title : null, plainWeak.slice(1).join(' '))}
            <div class="wm-f"><dt>Who can use it</dt><dd>${e.usedBy.map((u) => esc(USED_BY[u] || u)).join('; ')}.</dd></div>
            ${told('How it is used', e.how, e.titleFrom === 'how' ? e.title : null, pl && pl.how)}
            ${stops}
            <div class="wm-f"><dt>How to check it</dt><dd><span class="wm-insp">${insp}</span> ${sentencesHtml(e.check, lesson)}</dd></div>
            ${told('The fix', e.fix, null, pl && pl.fix, 'The fix names a setting or a file; it is in the detail.')}
            ${ans ? `<div class="wm-f wm-f--rp"><dt>Your report</dt><dd class="wm-rp" data-entry="${esc(e.id)}"></dd></div>` : ''}
          </dl>
          <p class="wm-src"><span class="wm-src-w">${esc(st.word)}${e.status === 'inferred' ? ': this project’s reasoning from the sources, not a statement by them' : e.status === 'unverified' ? ': looked for and not found, so treat it as a lead, not a fact' : ''}</span>${srcMark(e.rows)}</p>
          <p class="wm-reg d2">In the register: ${esc(e.id)} · ${rich(e.component, lesson)}${e.asi.length ? ` · OWASP ${esc(e.asi.join(', '))}` : ''}</p>
        </details>
      </li>`;
    }
    // The report's own words for an entry, set as text: never as HTML.
    function fillReport(root) {
      for (const dd of root.querySelectorAll('.wm-rp')) {
        const got = rp() && rp().byId.get(dd.dataset.entry);
        if (!got) continue;
        for (const f of got.findings) {
          const p = document.createElement('p');
          const b = document.createElement('b');
          b.textContent = `${ANSWER_WORDS[f.answer].word}. `;
          p.appendChild(b);
          if (f.means) splitText(p, f.means);
          if (f.seen) {
            const s = document.createElement('span');
            s.className = 'wm-seen';
            s.appendChild(document.createTextNode(f.means ? ' What was seen: ' : 'What was seen: '));
            splitText(s, f.seen);
            p.appendChild(s);
          }
          dd.appendChild(p);
        }
      }
    }

    function paint(k, committed) {
      shown = k;
      paints++;
      const [stage, kind] = k.split(':');
      const all = byCell.get(k) || [];
      let list = shownOf(all);
      if (rp()) list = [...list].sort((a, b) => ['weak', 'unknown', 'cannot-be-checked', 'sound', null].indexOf(answerOf(a)) - ['weak', 'unknown', 'cannot-be-checked', 'sound', null].indexOf(answerOf(b)));
      const row = rows.find((r) => r.kind === kind);
      const worst = STATUS_ORDER.find((s) => list.some((e) => e.status === s));
      const tally = rp() ? tallyOf(list) : null;
      const openFirst = openId && list.some((e) => e.id === openId) ? openId : list[0] && list[0].id;
      read.innerHTML = `<div class="wm-rhead">
          <p class="wm-kick">Stage ${stage} · ${esc(stageNames[Number(stage) - 1])}</p>
          <h3 class="wm-rtitle">${esc(row.name)}: ${list.length ? `${list.length} weak point${list.length === 1 ? '' : 's'}` : 'none listed'}</h3>
          ${list.length ? `<p class="wm-rsub">Weakest evidence here: <span class="wm-evt wm-evt--${worst}">${esc(STATUS_WORDS[worst].short)}</span>${all.length !== list.length ? ` · ${all.length - list.length} more with the filters off` : ''}</p>` : ''}
          ${tally && list.length ? `<p class="wm-rsub wm-rsub--rp">Your report: ${esc(tallyWords(tally))}</p>` : ''}
          ${filters.mine ? answersSay() : ''}
        </div>
        ${
          list.length
            ? `<ol class="wm-list">${list.map((e) => entryHtml(e, e.id === openFirst)).join('')}</ol>`
            : `<p class="wm-empty">${all.length ? 'The filters leave nothing here. Turn one off to see the rest.' : 'The register lists no weak point here. That is not the same as nothing here being able to break: the register lists what the evidence showed, and says what it cannot see.'}</p>`
        }`;
      read.dataset.cell = k;
      read.dataset.paints = String(paints);
      read.classList.toggle('is-preview', !committed);
      read.scrollTop = 0;
      fillReport(read);
      dress(read);
      openId = null;
    }

    // ---------------------------------------------------------------- picking a square
    function press(k, focus, force = false) {
      const same = k === pinned && shown === k && !read.classList.contains('is-preview');
      pinned = k;
      for (const c of cells()) {
        const on = c.dataset.cell === k;
        c.setAttribute('aria-pressed', String(on));
        c.tabIndex = on ? 0 : -1;
      }
      const el = cellEl(k);
      if (narrow.matches && el) {
        const r = el.closest('.wm-row');
        if (r.nextElementSibling !== read) r.after(read);
      }
      if (!same || force) paint(k, true);
      if (focus && el) el.focus({ preventScroll: true });
    }
    function moveBy(el, key) {
      const tall = narrow.matches;
      const st = Number(el.dataset.stage);
      const ri = rows.findIndex((r) => r.kind === el.dataset.kind);
      let [x, y] = tall ? [ri, st - 1] : [st - 1, ri];
      const W = tall ? rows.length : stageNames.length;
      const H = tall ? stageNames.length : rows.length;
      if (key === 'ArrowRight') x = Math.min(W - 1, x + 1);
      else if (key === 'ArrowLeft') x = Math.max(0, x - 1);
      else if (key === 'ArrowDown') y = Math.min(H - 1, y + 1);
      else if (key === 'ArrowUp') y = Math.max(0, y - 1);
      else if (key === 'Home') [x, y] = [0, 0];
      else if (key === 'End') [x, y] = [W - 1, H - 1];
      else return null;
      const [stage, r] = tall ? [y + 1, rows[x]] : [x + 1, rows[y]];
      return keyOf(stage, r.kind);
    }
    matrix.addEventListener('click', (ev) => {
      const c = ev.target.closest('.wm-cell');
      if (!c) return;
      press(c.dataset.cell, false);
      if (narrow.matches) requestAnimationFrame(() => read.scrollIntoView({ block: 'nearest', behavior: ctx.reducedMotion.matches ? 'auto' : 'smooth' }));
    });
    matrix.addEventListener('keydown', (ev) => {
      const c = ev.target.closest('.wm-cell');
      if (!c) return;
      const k = moveBy(c, ev.key);
      if (!k) return;
      ev.preventDefault();
      press(k, true);
    });
    matrix.addEventListener('focusin', (ev) => {
      const c = ev.target.closest('.wm-cell');
      if (c && c.dataset.cell !== pinned) press(c.dataset.cell, false);
    });
    // A preview under a mouse: the reading changes once per square, and goes back to the picked
    // square when the pointer leaves the grid. Nothing in the grid changes size. It follows the
    // pointer's own moves only (pointermove, not pointerover), so a grid scrolled under a still
    // pointer, as "Show on the map" does, previews nothing.
    matrix.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse' || narrow.matches) return;
      const c = ev.target.closest('.wm-cell');
      if (c && c.dataset.cell !== shown) paint(c.dataset.cell, c.dataset.cell === pinned);
    });
    matrix.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType !== 'mouse' || narrow.matches) return;
      if (shown !== pinned) paint(pinned, true);
    });

    // ---------------------------------------------------------------- filters, answers, report
    for (const chip of chips) {
      chip.addEventListener('click', () => {
        const k = chip.dataset.filter;
        filters[k] = !filters[k];
        chip.setAttribute('aria-pressed', String(filters[k]));
        count();
        paint(pinned, true);
      });
    }
    if (S)
      S.subscribe(() => {
        if (!filters.mine) return;
        count();
        paint(pinned, true);
      });
    yourReport.subscribe(() => {
      count();
      paint(pinned, true);
    });
    // "Show on the map", from the report's summary
    document.addEventListener('weakmap:show', (ev) => {
      const e = entries.find((x) => x.id === ev.detail.id);
      if (!e) return;
      for (const k of Object.keys(filters)) {
        filters[k] = false;
        chips.find((c) => c.dataset.filter === k).setAttribute('aria-pressed', 'false');
      }
      count();
      openId = e.id;
      press(keyOf(e.stage, e.kind), false, true);
      const li = read.querySelector(`.wm-e[data-entry="${e.id}"]`);
      const behavior = ctx.reducedMotion.matches ? 'auto' : 'smooth';
      cellEl(pinned)?.focus({ preventScroll: true });
      // wide: the grid at the top, the entry scrolled to inside the reading; tall: the entry itself
      if (narrow.matches) (li || read).scrollIntoView({ block: 'start', behavior });
      else {
        wrap.querySelector('.wm-grid').scrollIntoView({ block: 'start', behavior });
        if (li) read.scrollTop = li.offsetTop - read.querySelector('.wm-list').offsetTop;
      }
    });
    narrow.addEventListener('change', build);
    build();
  },
};
