#!/usr/bin/env node
// Check lesson files against the format the page engine reads.
//
//   node tools/validate-lesson.mjs guide/lessons/osi-model.json [more.json ...]
//
// Errors stop the page from working or make it teach something wrong (exit 1).
// Warnings are text that is too long for an uncramped layout (exit 0).
//
// Two depths. A field named `detail` is shown only when the reader asks for the detail; every
// other field is first depth, where no command, file path or setting name may appear (the test is
// the one the page uses, TECHNICAL in guide/src/markup.js). Sections whose purpose is to take a
// command apart (decoder, twoPlaces) are exempt.
// Sources. Every {{ID,ID}} list in a text, and every id in a "rows" list, must be a row of
// guide/data/claims.json that is not withdrawn.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { looksTechnical } from '../guide/src/markup.js';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MEDIA = /^media\/[\w./-]+\.(png|webp|jpe?g|avif)$/i;
const MOVES = ['sway', 'bob', 'rock', 'breathe', 'turn'];

const SHAPES = ['stack', 'chain'];
const SECTION_TYPES = ['hero', 'bigPicture', 'mnemonic', 'explorer', 'journey', 'decoder', 'twoPlaces', 'compare', 'recall', 'recap', 'situation', 'plan', 'threatMap', 'loop', 'further', 'weakMap', 'report'];
// Sections that exist to show commands, and fields that are never shown as reading text.
const COMMAND_SECTIONS = ['decoder', 'twoPlaces'];
const NOT_SHOWN = new Set(['detail', 'rows', 'sources', 'url', 'id', 'type', 'data', 'threats', 'part', 'picture', 'image', 'shape', 'hold', 'gap', 'weakPoints', 'example']);
const CLAIMS = join(ROOT, 'guide', 'data', 'claims.json');
let claimRows = null;
function claims() {
  if (claimRows === null) claimRows = existsSync(CLAIMS) ? JSON.parse(readFileSync(CLAIMS, 'utf8')).rows || {} : false;
  return claimRows;
}
const ACTS = ['a', 'b', 'copy', 'both', 'restart', 'none'];
// Length budgets, in characters. They are what keeps one idea to one viewport.
const BUDGET = {
  'meta.title': 40,
  'meta.promise': 170,
  'part.name': 22,
  'part.short': 70,
  'part.plain': 280,
  'part.analogy': 90,
  'word.scene': 90,
  'word.why': 90,
  'job.story': 70,
  'section.title': 60,
  'section.body': 380,
  'section.label': 14,
  'place.name': 16,
  'place.nick': 20,
  'place.where': 30,
  'place.keeps': 44,
  'places.link': 56,
  'places.oneWay': 70,
  'places.readout': 40,
  'places.readoutNote': 34,
  'value': 26,
  'row.what': 30,
  'row.cell': 70,
  'compare.note': 260,
  'say': 32,
  'step.title': 44,
  'step.text': 240,
  'step.alt': 240,
  'fork.ask': 60,
  'fork.button': 34,
  'fork.short': 12,
  'token.means': 160,
  'item.why': 220,
  'question.q': 140,
  'question.why': 260,
  'recap.point': 110,
  'glossary': 170,
  'forMe': 200,
  'loop.rule': 70,
  'further.what': 50,
  'further.cell': 420,
  'weakmap.stage': 20,
  'weakmap.row': 14,
  'weakmap.note': 34,
};

export function validateLesson(lesson, fileName) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const budget = (key, text, where) => {
    if (typeof text === 'string' && plain(text).length > BUDGET[key]) {
      warnings.push(`${where} is ${plain(text).length} characters; keep it under ${BUDGET[key]}`);
    }
  };
  const str = (v, where) => {
    if (typeof v !== 'string' || !v.trim()) {
      err(`${where} must be a non-empty string`);
      return false;
    }
    return true;
  };

  // A row named in a `gap` list records what the docs leave unsaid: it must exist and not be withdrawn.
  const checkGapRow = (id, where) => {
    const known = claims();
    if (!known) return;
    if (!known[id]) err(`${where}: row ${id} is not in guide/data/claims.json`);
    else if (known[id].status === 'withdrawn') err(`${where}: row ${id} is withdrawn and must not be cited`);
  };

  if (lesson.schema !== 1) err('schema must be 1');
  if (str(lesson.id, 'id')) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lesson.id)) err('id must be kebab-case');
    if (fileName && lesson.id !== basename(fileName, '.json')) err(`id "${lesson.id}" must equal the file name`);
  }

  const meta = lesson.meta || {};
  for (const k of ['kicker', 'title', 'promise']) str(meta[k], `meta.${k}`);
  budget('meta.title', meta.title, 'meta.title');
  budget('meta.promise', meta.promise, 'meta.promise');
  if (typeof meta.minutes !== 'number') err('meta.minutes must be a number');

  if (!SHAPES.includes(lesson.shape)) err(`shape must be one of: ${SHAPES.join(', ')}`);
  str(lesson.partWord, 'partWord');
  if (!lesson.analogy || !str(lesson.analogy.title, 'analogy.title') || !str(lesson.analogy.intro, 'analogy.intro')) {
    err('analogy needs a title and an intro');
  }

  // Parts
  const parts = Array.isArray(lesson.parts) ? lesson.parts : [];
  if (parts.length < 3 || parts.length > 9) err(`parts: need 3 to 9, found ${parts.length}`);
  const partIds = new Set();
  parts.forEach((p, i) => {
    const w = `parts[${i}]`;
    if (str(p.id, `${w}.id`)) {
      if (partIds.has(p.id)) err(`${w}.id "${p.id}" is used twice`);
      partIds.add(p.id);
    }
    if (p.n !== i + 1) err(`${w}.n must be ${i + 1} (parts are listed in order from 1)`);
    for (const k of ['name', 'short', 'plain', 'analogy']) {
      str(p[k], `${w}.${k}`);
      budget(`part.${k}`, p[k], `${w}.${k}`);
    }
    if (!Array.isArray(p.examples) || p.examples.length < 1 || p.examples.length > 4) err(`${w}.examples: need 1 to 4`);
    if (!Array.isArray(p.facts) || p.facts.length > 3) err(`${w}.facts: need a list of at most 3`);
    else p.facts.forEach((f, j) => (str(f.label, `${w}.facts[${j}].label`), str(f.value, `${w}.facts[${j}].value`)));
  });

  // Mnemonic
  const mn = lesson.mnemonic;
  if (!mn) err('mnemonic is missing');
  else {
    for (const k of ['phrase', 'how', 'direction']) str(mn[k], `mnemonic.${k}`);
    const words = Array.isArray(mn.words) ? mn.words : [];
    if (words.length !== parts.length) err(`mnemonic.words: need one word per part (${parts.length}), found ${words.length}`);
    words.forEach((wd, i) => {
      const w = `mnemonic.words[${i}]`;
      for (const k of ['word', 'part', 'picture', 'scene', 'why', 'prompt']) str(wd[k], `${w}.${k}`);
      budget('word.scene', wd.scene, `${w}.scene`);
      budget('word.why', wd.why, `${w}.why`);
      const part = parts[i];
      if (part && wd.part !== part.id) err(`${w}.part is "${wd.part}" but part ${i + 1} is "${part.id}" (words follow the order of the parts)`);
      if (part && typeof wd.word === 'string' && typeof part.name === 'string' && wd.word[0].toUpperCase() !== part.name[0].toUpperCase()) {
        err(`${w}: "${wd.word}" does not start with the same letter as "${part.name}"`);
      }
      if (typeof wd.picture === 'string' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(wd.picture)) err(`${w}.picture must be kebab-case`);
    });
    // A second phrase for what each part does (optional), word for word beside the first.
    const jobs = mn.jobs;
    if (jobs !== undefined) {
      str(jobs.phrase, 'mnemonic.jobs.phrase');
      const jw = Array.isArray(jobs.words) ? jobs.words : [];
      if (jw.length !== words.length) err(`mnemonic.jobs.words: need one per word (${words.length}), found ${jw.length}`);
      jw.forEach((j, i) => {
        const w = `mnemonic.jobs.words[${i}]`;
        for (const k of ['word', 'verb', 'story']) str(j[k], `${w}.${k}`);
        budget('job.story', j.story, `${w}.story`);
        if (typeof j.word === 'string' && typeof j.verb === 'string' && j.word[0].toUpperCase() !== j.verb[0].toUpperCase()) {
          err(`${w}: "${j.word}" does not start with the same letter as "${j.verb}"`);
        }
      });
      if (typeof jobs.phrase === 'string') {
        const said = jobs.phrase.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).join(' ').toLowerCase();
        if (said !== jw.map((j) => j.word).join(' ').toLowerCase()) err(`mnemonic.jobs.phrase ("${jobs.phrase}") does not match its words`);
      }
    }

    // The scene: one picture for the whole phrase (optional). See src/scene.js.
    const sc = mn.scene;
    if (sc !== undefined) {
      const nums = (a, n) => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x));
      const file = (p, where) => {
        if (typeof p !== 'string' || !MEDIA.test(p)) err(`${where} must be a picture under media/`);
        else if (!existsSync(join(ROOT, 'guide', p))) err(`${where}: the file ${p} is not there`);
      };
      if (!nums(sc.size, 2) || sc.size.some((x) => x <= 0)) err('mnemonic.scene.size must be [width, height]');
      if (sc.view !== undefined && (!nums(sc.view, 4) || sc.view[2] <= 0 || sc.view[3] <= 0 || sc.view[0] < 0 || sc.view[1] < 0 || (nums(sc.size, 2) && (sc.view[0] + sc.view[2] > sc.size[0] || sc.view[1] + sc.view[3] > sc.size[1])))) err('mnemonic.scene.view must be [x, y, width, height] inside the picture');
      file(sc.background, 'mnemonic.scene.background');
      str(sc.alt, 'mnemonic.scene.alt');
      const groups = Array.isArray(sc.groups) ? sc.groups : [];
      if (groups.length !== words.length) err(`mnemonic.scene.groups: need one per word (${words.length}), found ${groups.length}`);
      const [SW, SH] = nums(sc.size, 2) ? sc.size : [Infinity, Infinity];
      const inside = (x, y) => x >= 0 && y >= 0 && x <= SW && y <= SH;
      groups.forEach((g, i) => {
        const w = `mnemonic.scene.groups[${i}]`;
        if (!nums(g.tag, 2) || !inside(g.tag[0], g.tag[1])) err(`${w}.tag must be [x, y] inside the picture`);
        if (!Array.isArray(g.hit) || !g.hit.length || !g.hit.every((r) => nums(r, 4))) err(`${w}.hit must be a list of [x, y, width, height]`);
        for (const k of ['spot', 'pulse']) if (g[k] !== undefined && !nums(g[k], 4)) err(`${w}.${k} must be [cx, cy, rx, ry]`);
        if (g.peg !== undefined && !nums(g.peg, 2)) err(`${w}.peg must be [x, y]`);
        if (g.lamps !== undefined && !(Array.isArray(g.lamps.at) && g.lamps.at.every((p) => nums(p, 2)) && typeof g.lamps.r === 'number')) err(`${w}.lamps needs "at" (a list of [x, y]) and "r"`);
        const shows = (g.items && g.items.length) || g.spot || g.lamps || g.pulse;
        if (!shows) err(`${w} shows nothing: give it items, a spot, lamps or a pulse`);
        (g.items || []).forEach((it, k) => {
          const at = `${w}.items[${k}]`;
          file(it.src, `${at}.src`);
          if (!nums(it.box, 4)) err(`${at}.box must be [x, y, width, height]`);
          if (it.move !== undefined && !MOVES.includes(it.move)) err(`${at}.move must be one of: ${MOVES.join(', ')}`);
          for (const k2 of ['pivot', 'glint']) if (it[k2] !== undefined && !nums(it[k2], 2)) err(`${at}.${k2} must be [x, y]`);
          if (it.strings !== undefined && !(nums(it.strings.from, 2) && Array.isArray(it.strings.to) && it.strings.to.length && it.strings.to.every((p) => nums(p, 2)))) {
            err(`${at}.strings needs "from" [x, y] and "to" (a list of [x, y])`);
          }
        });
      });
    }
    words.forEach((wd, i) => {
      if (wd.image !== undefined) {
        if (typeof wd.image !== 'string' || !MEDIA.test(wd.image)) err(`mnemonic.words[${i}].image must be a picture under media/`);
        else if (!existsSync(join(ROOT, 'guide', wd.image))) err(`mnemonic.words[${i}].image: the file ${wd.image} is not there`);
      }
    });
    if (typeof mn.phrase === 'string') {
      const phraseWords = mn.phrase.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
      const listed = words.map((x) => x.word);
      if (phraseWords.join(' ').toLowerCase() !== listed.join(' ').toLowerCase()) {
        err(`mnemonic.phrase ("${mn.phrase}") does not match the words listed (${listed.join(' ')})`);
      }
    }
  }

  // Glossary and the [[term]] marks that point at it
  const glossary = lesson.glossary || {};
  const terms = new Set(Object.keys(glossary).map((t) => t.toLowerCase()));
  for (const [term, meaning] of Object.entries(glossary)) {
    str(meaning, `glossary["${term}"]`);
    budget('glossary', meaning, `glossary["${term}"]`);
    if (/\[\[/.test(meaning)) err(`glossary["${term}"] must not contain [[marks]]`);
  }
  walkStrings(lesson, (text, path) => {
    for (const m of text.matchAll(/\[\[([^\]]+)\]\]/g)) {
      const term = m[1].includes('|') ? m[1].split('|')[1] : m[1];
      if (!terms.has(term.trim().toLowerCase())) err(`${path}: [[${m[1]}]] has no entry in the glossary`);
    }
  });

  // Sections
  const sections = Array.isArray(lesson.sections) ? lesson.sections : [];
  if (!sections.length || sections[0].type !== 'hero') err('sections must start with { "type": "hero" }');
  sections.forEach((s, i) => {
    const w = `sections[${i}] (${s.type})`;
    if (!SECTION_TYPES.includes(s.type)) {
      err(`sections[${i}].type "${s.type}" is not one of: ${SECTION_TYPES.join(', ')}`);
      return;
    }
    if (s.type !== 'hero') {
      str(s.title, `${w}.title`);
      budget('section.title', s.title, `${w}.title`);
      if (s.body !== undefined) budget('section.body', s.body, `${w}.body`);
      // A short name for the rail, for a lesson that has two sections of one type.
      if (s.label !== undefined && str(s.label, `${w}.label`)) budget('section.label', s.label, `${w}.label`);
      // Written but not shown yet; says what has to happen first.
      if (s.hold !== undefined) str(s.hold, `${w}.hold`);
    }
    if (s.type === 'bigPicture') str(s.body, `${w}.body`);
    if (s.type === 'journey') {
      if (!Array.isArray(s.steps) || s.steps.length < 3 || s.steps.length > 10) err(`${w}.steps: need 3 to 10`);
      (s.steps || []).forEach((st, j) => {
        str(st.title, `${w}.steps[${j}].title`);
        str(st.text, `${w}.steps[${j}].text`);
        budget('step.title', st.title, `${w}.steps[${j}].title`);
        budget('step.text', st.text, `${w}.steps[${j}].text`);
        if (st.part !== undefined && !partIds.has(st.part)) err(`${w}.steps[${j}].part "${st.part}" is not a part id`);
        if (st.envelope !== undefined && (!Array.isArray(st.envelope) || st.envelope.length > 5)) err(`${w}.steps[${j}].envelope: a list of at most 5 labels`);
      });
      if (s.fork !== undefined || (s.steps || []).some((st) => st.picture !== undefined)) validateStoryboard(s, w, { err, str, budget });
    }
    if (s.type === 'decoder') {
      if (!Array.isArray(s.items) || !s.items.length || s.items.length > 6) err(`${w}.items: need 1 to 6`);
      (s.items || []).forEach((it, j) => {
        if (!Array.isArray(it.tokens) || !it.tokens.length || it.tokens.length > 7) err(`${w}.items[${j}].tokens: need 1 to 7`);
        (it.tokens || []).forEach((t, k) => {
          str(t.t, `${w}.items[${j}].tokens[${k}].t`);
          str(t.means, `${w}.items[${j}].tokens[${k}].means`);
          budget('token.means', t.means, `${w}.items[${j}].tokens[${k}].means`);
        });
        str(it.why, `${w}.items[${j}].why`);
        budget('item.why', it.why, `${w}.items[${j}].why`);
        if (it.part !== undefined && !partIds.has(it.part)) err(`${w}.items[${j}].part "${it.part}" is not a part id`);
        if (it.reads !== undefined && typeof it.reads !== 'boolean') err(`${w}.items[${j}].reads must be true or false`);
        if (it.inFile !== undefined) {
          if (!it.reads) err(`${w}.items[${j}].inFile needs "reads": true`);
          if (str(it.inFile, `${w}.items[${j}].inFile`) && it.inFile.length > 20) err(`${w}.items[${j}].inFile is longer than 20 characters`);
        }
      });
    }
    // One value kept in two places, stepped through one command at a time. See src/sections/twoplaces.js.
    if (s.type === 'twoPlaces') {
      const places = Array.isArray(s.places) ? s.places : [];
      if (places.length !== 2) err(`${w}.places: need exactly 2 (the one that lasts, then the one in use)`);
      places.forEach((p, j) => {
        for (const k of ['name', 'where', 'keeps']) {
          str(p[k], `${w}.places[${j}].${k}`);
          budget(`place.${k}`, p[k], `${w}.places[${j}].${k}`);
        }
        if (p.nick !== undefined) budget('place.nick', p.nick, `${w}.places[${j}].nick`);
        if (p.look !== undefined && !['paper', 'board'].includes(p.look)) err(`${w}.places[${j}].look must be "paper" or "board"`);
      });
      for (const k of ['link', 'readout']) {
        str(s[k], `${w}.${k}`);
        budget(`places.${k}`, s[k], `${w}.${k}`);
      }
      for (const k of ['oneWay', 'readoutNote']) if (s[k] !== undefined) budget(`places.${k}`, s[k], `${w}.${k}`);
      if (!Array.isArray(s.steps) || s.steps.length < 3 || s.steps.length > 8) err(`${w}.steps: need 3 to 8`);
      (s.steps || []).forEach((st, j) => {
        const at = `${w}.steps[${j}]`;
        str(st.title, `${at}.title`);
        str(st.text, `${at}.text`);
        budget('step.title', st.title, `${at}.title`);
        budget('step.text', st.text, `${at}.text`);
        if (!ACTS.includes(st.act)) err(`${at}.act must be one of: ${ACTS.join(', ')}`);
        if (!Array.isArray(st.values) || st.values.length !== 2 || st.values.some((x) => typeof x !== 'string')) err(`${at}.values: need two strings, one per place ("" for nothing there)`);
        else st.values.forEach((x, k) => budget('value', x, `${at}.values[${k}]`));
        if (st.says !== undefined) {
          if (!Array.isArray(st.says) || st.says.length !== 2 || st.says.some((x) => typeof x !== 'string')) err(`${at}.says: need two strings, one per place`);
          else st.says.forEach((x, k) => budget('say', x, `${at}.says[${k}]`));
        }
        if (typeof st.shown !== 'string' || !st.shown) err(`${at}.shown must say what the read-out shows at this step`);
        if (st.tokens !== undefined) {
          if (!Array.isArray(st.tokens) || !st.tokens.length || st.tokens.length > 5) err(`${at}.tokens: need 1 to 5`);
          else
            st.tokens.forEach((t, k) => {
              str(t.t, `${at}.tokens[${k}].t`);
              str(t.means, `${at}.tokens[${k}].means`);
              budget('token.means', t.means, `${at}.tokens[${k}].means`);
            });
        }
        // The story has to add up: a place changes only when the step says it writes that place.
        const prev = j > 0 ? s.steps[j - 1] : null;
        if (prev && Array.isArray(prev.values) && Array.isArray(st.values)) {
          const may = { a: [true, false], b: [false, true], copy: [false, true], both: [true, true], restart: [false, true], none: [false, false] }[st.act];
          if (may) st.values.forEach((x, k) => x !== prev.values[k] && !may[k] && err(`${at}: place ${k + 1} changes ("${prev.values[k]}" to "${x}") but act "${st.act}" does not write it`));
        }
      });
    }
    // The same jobs on two systems, side by side. See src/sections/compare.js.
    if (s.type === 'compare') {
      const sides = Array.isArray(s.sides) ? s.sides : [];
      if (sides.length !== 2) err(`${w}.sides: need exactly 2`);
      sides.forEach((x, j) => str(x.name, `${w}.sides[${j}].name`));
      if (!Array.isArray(s.rows) || s.rows.length < 3 || s.rows.length > 9) err(`${w}.rows: need 3 to 9`);
      (s.rows || []).forEach((r, j) => {
        const at = `${w}.rows[${j}]`;
        str(r.what, `${at}.what`);
        budget('row.what', r.what, `${at}.what`);
        if (r.same !== undefined) {
          str(r.same, `${at}.same`);
          budget('row.cell', r.same, `${at}.same`);
          if (r.cells !== undefined) err(`${at}: give "same" or "cells", not both`);
        } else if (!Array.isArray(r.cells) || r.cells.length !== 2 || r.cells.some((x) => typeof x !== 'string' || !x.trim())) {
          err(`${at}.cells: need two strings, one per side (or "same" when both sides match)`);
        } else r.cells.forEach((x, k) => budget('row.cell', x, `${at}.cells[${k}]`));
      });
      if ((s.rows || []).every((r) => r.same !== undefined)) err(`${w}.rows: at least one row must differ`);
      if (s.note !== undefined) budget('compare.note', s.note, `${w}.note`);
    }
    if (s.type === 'recall') {
      if (!Array.isArray(s.questions) || s.questions.length < 2 || s.questions.length > 8) err(`${w}.questions: need 2 to 8`);
      (s.questions || []).forEach((q, j) => {
        str(q.q, `${w}.questions[${j}].q`);
        str(q.why, `${w}.questions[${j}].why`);
        budget('question.q', q.q, `${w}.questions[${j}].q`);
        budget('question.why', q.why, `${w}.questions[${j}].why`);
        if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 4) err(`${w}.questions[${j}].choices: need 2 to 4`);
        else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) err(`${w}.questions[${j}].answer must be the index of a choice`);
      });
    }
    if (s.type === 'recall' && s.warmup !== undefined && typeof s.warmup !== 'boolean') err(`${w}.warmup must be true or false`);
    // the pictures carry the order: a slim column of the words in order, in place of the staircase
    if (s.type === 'mnemonic' && s.order !== undefined && s.order !== 'column') err(`${w}.order must be "column" or left out`);
    if (s.type === 'hero' && s.limit !== undefined) {
      if (!s.limit || !partIds.has(s.limit.part)) err(`${w}.limit.part must be a part id`);
      else if (!(parts.find((p) => p.id === s.limit.part).facts || []).some((f) => /not stop/i.test(f.label))) err(`${w}.limit.part: that part has no "Does not stop" fact`);
      if (s.limit && s.limit.label !== undefined) str(s.limit.label, `${w}.limit.label`);
    }
    if (s.type === 'situation' || s.type === 'plan' || s.type === 'threatMap') {
      // the data files are read by the page at run time; tools/check-situation.mjs checks their inside
      const here = fileName ? dirname(resolve(fileName)) : join(ROOT, 'guide', 'lessons');
      const need = s.type === 'plan' ? ['data', 'threats'] : s.type === 'threatMap' ? ['threats'].concat(s.data !== undefined ? ['data'] : []) : ['data'];
      for (const k of need) {
        if (!str(s[k], `${w}.${k}`)) continue;
        if (!/^[\w-]+(\/[\w-]+)*\.json$/.test(s[k])) err(`${w}.${k} must be a path to a .json file beside the lesson, like "parts/situation.json"`);
        else if (!existsSync(join(here, s[k]))) err(`${w}.${k}: the file ${s[k]} is not there`);
      }
    }
    // A sentence that ends with a row list is from the sources; one without is this project's own
    // design and is drawn with an "ours" mark; one with a `gap` list says what was looked for and
    // not found. `sourced` and the OpenShell column may hold no sentence of our own.
    const ROWS = /\{\{[^}]+\}\}/;
    const items = (list, at, { sourcedOnly = false, min = 1 } = {}) => {
      if (!Array.isArray(list) || list.length < min) return err(`${at}: need a list of at least ${min} sentence${min === 1 ? '' : 's'}`);
      list.forEach((x, k) => {
        const where = `${at}[${k}]`;
        if (!x || typeof x !== 'object' || !str(x.text, `${where}.text`)) return;
        if (x.gap !== undefined) {
          if (!Array.isArray(x.gap) || !x.gap.length || x.gap.some((id) => typeof id !== 'string')) err(`${where}.gap must be a list of row ids`);
          else x.gap.forEach((id, g) => checkGapRow(id, `${where}.gap[${g}]`));
        }
        if (sourcedOnly && !ROWS.test(x.text) && !(x.gap && x.gap.length)) err(`${where}: a sentence about OpenShell needs a row list, or a "gap" list for what was not found`);
      });
    };
    if (s.type === 'threatMap' && s.data === undefined && /answers|setup/i.test(s.body || '')) err(`${w}: the body speaks of the reader's setup but there is no "data" file`);
    // The Inspector and Upkeep as one loop. See src/sections/loop.js.
    if (s.type === 'loop') {
      const cast = s.cast || {};
      const zones = s.zones || {};
      for (const k of ['agent', 'inspector', 'script', 'person']) str(cast[k], `${w}.cast.${k}`);
      for (const k of ['inside', 'outside', 'person']) str(zones[k], `${w}.zones.${k}`);
      for (const k of ['oursNote', 'rulesTitle', 'wayBack', 'again']) str(s[k], `${w}.${k}`);
      const steps = Array.isArray(s.steps) ? s.steps : [];
      if (steps.length < 4 || steps.length > 10) err(`${w}.steps: need 4 to 10`);
      const ids = new Set();
      steps.forEach((st, j) => {
        const at = `${w}.steps[${j}]`;
        if (str(st.id, `${at}.id`)) {
          if (ids.has(st.id)) err(`${at}.id "${st.id}" is used twice`);
          ids.add(st.id);
        }
        str(st.title, `${at}.title`);
        budget('step.title', st.title, `${at}.title`);
        str(st.text, `${at}.text`);
        budget('step.text', st.text, `${at}.text`);
        const who = [].concat(st.who || []);
        if (!who.length || who.some((k) => !(k in cast))) err(`${at}.who must name one or more of: ${Object.keys(cast).join(', ')}`);
        const where = [].concat(st.where || []);
        if (!where.length || where.some((k) => !(k in zones))) err(`${at}.where must name one or more of: ${Object.keys(zones).join(', ')}`);
        if (st.sourced !== undefined) items(st.sourced, `${at}.sourced`, { sourcedOnly: true });
      });
      // the steps the figure and the three rules depend on
      for (const need of ['propose', 'second', 'approve', 'backup', 'keep']) if (!ids.has(need)) err(`${w}.steps: need a step with id "${need}"`);
      const rules = Array.isArray(s.rules) ? s.rules : [];
      if (rules.length !== 3) err(`${w}.rules: need exactly 3 (no commands, your yes, the backup and the way back)`);
      rules.forEach((r, j) => {
        str(r.id, `${w}.rules[${j}].id`);
        if (str(r.text, `${w}.rules[${j}].text`)) budget('loop.rule', r.text, `${w}.rules[${j}].text`);
        if (!ids.has(r.step)) err(`${w}.rules[${j}].step "${r.step}" is not a step id`);
      });
      const pr = s.proposal || {};
      str(pr.title, `${w}.proposal.title`);
      str(pr.none, `${w}.proposal.none`);
      if (!Array.isArray(pr.fields) || !pr.fields.length || pr.fields.some((f) => !Array.isArray(f) || f.length !== 2 || f.some((x) => typeof x !== 'string' || !x))) err(`${w}.proposal.fields: need a list of [label, value] pairs`);
      for (const k of ['shut', 'open']) str((s.gate || {})[k], `${w}.gate.${k}`);
      // the room's picture: a base name (a drawing stands in until the file is saved) and what it shows
      if (s.room !== undefined) {
        if (typeof s.room.picture !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.room.picture)) err(`${w}.room.picture must be a kebab-case base name with no extension`);
        str(s.room.alt, `${w}.room.alt`);
      }
      for (const k of ['none', 'taken', 'back']) str((s.backup || {})[k], `${w}.backup.${k}`);
    }
    // OpenShell beside what this project adds. See src/sections/further.js.
    if (s.type === 'further') {
      if (!Array.isArray(s.heads) || s.heads.length !== 2 || s.heads.some((x) => typeof x !== 'string' || !x)) err(`${w}.heads: need two column headings`);
      const states = s.states || {};
      if (!Array.isArray(s.rows) || s.rows.length < 3 || s.rows.length > 8) err(`${w}.rows: need 3 to 8`);
      (s.rows || []).forEach((r, j) => {
        const at = `${w}.rows[${j}]`;
        if (str(r.what, `${at}.what`)) budget('further.what', r.what, `${at}.what`);
        items(r.openshell, `${at}.openshell`, { sourcedOnly: true });
        items(r.added, `${at}.added`);
        for (const k of ['openshell', 'added']) if (Array.isArray(r[k])) budget('further.cell', r[k].map((x) => x.text || '').join(' '), `${at}.${k}`);
        if (!(r.state in states) || !str(states[r.state], `${w}.states.${r.state}`)) err(`${at}.state must be one of the keys of "states"`);
      });
    }
    // Where the Inspector comes from: one plain line and a link (report and further sections).
    if (s.getIt !== undefined) {
      const g = s.getIt;
      if (s.type !== 'report' && s.type !== 'further') err(`${w}.getIt: only a "report" or "further" section says where the Inspector comes from`);
      else if (!g || typeof g !== 'object') err(`${w}.getIt must be { "text", "link", "url" }`);
      else {
        if (str(g.text, `${w}.getIt.text`) && (g.text.length > 200 || /`|\{\{/.test(g.text))) err(`${w}.getIt.text: one plain line, at most 200 characters, no code and no source marks`);
        if (str(g.link, `${w}.getIt.link`) && g.link.length > 40) err(`${w}.getIt.link: at most 40 characters`);
        if (str(g.url, `${w}.getIt.url`) && !/^https:\/\/[\w.-]+\/[\w./-]*$/.test(g.url)) err(`${w}.getIt.url must be an https address`);
      }
    }
    // The weak-point map and the reader's own report. See src/sections/weakmap.js and report.js;
    // tools/build-weakmap.mjs --check checks the data files' inside.
    if (s.type === 'weakMap' || s.type === 'report') {
      const here = fileName ? dirname(resolve(fileName)) : join(ROOT, 'guide', 'lessons');
      const dataFile = (k) => {
        if (!str(s[k], `${w}.${k}`)) return null;
        if (!/^\.\.\/data\/[\w-]+\.json$/.test(s[k])) return err(`${w}.${k} must be a path to a .json file in guide/data/, like "../data/weakmap.json"`), null;
        const p = join(here, s[k]);
        if (!existsSync(p)) return err(`${w}.${k}: the file ${s[k]} is not there`), null;
        try {
          return JSON.parse(readFileSync(p, 'utf8'));
        } catch (e) {
          return err(`${w}.${k}: ${s[k]} is not valid JSON (${e.message})`), null;
        }
      };
      const map = dataFile('weakPoints');
      if (map && (!Array.isArray(map.entries) || !map.entries.length)) err(`${w}.weakPoints: ${s.weakPoints} has no entries`);
      if (s.type === 'weakMap') {
        if (s.data !== undefined) {
          if (!/^[\w-]+(\/[\w-]+)*\.json$/.test(s.data)) err(`${w}.data must be a path to a .json file beside the lesson, like "parts/situation.json"`);
          else if (!existsSync(join(here, s.data))) err(`${w}.data: the file ${s.data} is not there`);
        }
        const nStages = map && Array.isArray(map.stages) ? map.stages.length : 9;
        if (!Array.isArray(s.stages) || s.stages.length !== nStages) err(`${w}.stages: need ${nStages} plain names, one per stage of the register`);
        else s.stages.forEach((x, j) => str(x, `${w}.stages[${j}]`) && budget('weakmap.stage', x, `${w}.stages[${j}]`));
        const KINDS = ['part', 'setting', 'process', 'person'];
        const rws = Array.isArray(s.rows) ? s.rows : [];
        if (rws.length !== KINDS.length || KINDS.some((k) => rws.filter((r) => r && r.kind === k).length !== 1)) err(`${w}.rows: need one row for each kind: ${KINDS.join(', ')}`);
        rws.forEach((r, j) => {
          if (str(r && r.name, `${w}.rows[${j}].name`)) budget('weakmap.row', r.name, `${w}.rows[${j}].name`);
          if (str(r && r.note, `${w}.rows[${j}].note`)) budget('weakmap.note', r.note, `${w}.rows[${j}].note`);
        });
        if (map && Array.isArray(map.entries)) {
          const odd = map.entries.filter((e) => !KINDS.includes(e.kind) || !(e.stage >= 1 && e.stage <= nStages));
          if (odd.length) err(`${w}.weakPoints: ${odd.length} entries have a kind or a stage the map has no square for (${odd.slice(0, 5).map((e) => e.id).join(', ')})`);
        }
      } else {
        const ex = dataFile('example');
        if (ex && (ex.report !== 'OpenShell Inspector' || typeof ex.example !== 'string' || !/^Made up\./.test(ex.example))) err(`${w}.example: ${s.example} must be an Inspector report that says it is made up ("example": "Made up. ...")`);
        if (!sections.slice(0, i).some((x) => x.type === 'weakMap' && !x.hold)) err(`${w}: a "report" section needs a "weakMap" section before it, where the report's answers are shown`);
      }
    }
    if (s.type === 'recap') {
      if (!Array.isArray(s.points) || s.points.length < 3 || s.points.length > 7) err(`${w}.points: need 3 to 7`);
      (s.points || []).forEach((p, j) => budget('recap.point', p, `${w}.points[${j}]`));
      str(s.teachBack, `${w}.teachBack`);
    }
  });
  // Two depths, "What this means for me", and the sources behind every sentence.
  const rowsKnown = claims();
  const checkRow = (id, where) => {
    if (!rowsKnown) return;
    const r = rowsKnown[id];
    if (!r) err(`${where}: row ${id} is not in guide/data/claims.json`);
    else if (r.status === 'withdrawn') err(`${where}: row ${id} is withdrawn and must not be cited`);
  };
  if (rowsKnown === false && JSON.stringify(lesson).includes('{{')) err('the lesson cites rows but guide/data/claims.json is not there');
  (function walk(node, path, firstDepth) {
    if (typeof node === 'string') {
      for (const m of node.matchAll(/\{\{([^}]*)\}\}/g)) {
        const ids = m[1].split(',').map((x) => x.trim());
        if (ids.some((x) => !x)) err(`${path}: {{${m[1]}}} has an empty row id`);
        ids.filter(Boolean).forEach((id) => checkRow(id, path));
      }
      if (/\{\{|\}\}/.test(node.replace(/\{\{[^}]*\}\}/g, ''))) err(`${path}: a {{ or }} that is not part of a row list`);
      if (firstDepth && looksTechnical(node)) err(`${path}: reads as a command, a file path or a setting name; move it to a "detail" field`);
      return;
    }
    if (Array.isArray(node)) return node.forEach((v, i) => walk(v, `${path}[${i}]`, firstDepth));
    if (!node || typeof node !== 'object') return;
    const command = COMMAND_SECTIONS.includes(node.type) && /^sections\[\d+\]$/.test(path);
    for (const [k, v] of Object.entries(node)) {
      const at = path ? `${path}.${k}` : k;
      if (k === 'rows' && Array.isArray(v)) v.forEach((id, j) => typeof id === 'string' && checkRow(id, `${at}[${j}]`));
      if (k === 'detail' || k === 'forMe') {
        if (typeof v !== 'string' || !v.trim()) err(`${at} must be a non-empty string`);
        else if (k === 'forMe') budget('forMe', v, at);
      }
      walk(v, at, firstDepth && !command && !NOT_SHOWN.has(k));
    }
  })(lesson, '', true);

  for (const need of ['mnemonic', 'explorer', 'recall', 'recap']) {
    if (!sections.some((s) => s.type === need && !s.hold)) err(`sections must include a "${need}" block`);
  }

  return { errors, warnings };
}

// A journey drawn as a storyboard (guide/src/storyboard.js): a plan of places, a fork with two
// endings, the shared steps first and then the steps of each ending, and for every step a
// picture name, a written description of the picture, and the place the request is at.
const PICTURE_NAME = /^journey-\d{2}-[a-z-]+$/;
function validateStoryboard(s, w, { err, str, budget }) {
  const steps = Array.isArray(s.steps) ? s.steps : [];
  const plan = Array.isArray(s.plan) ? s.plan : [];
  if (plan.length < 2 || plan.length > 8) err(`${w}.plan: a storyboard needs 2 to 8 places`);
  const places = new Set();
  plan.forEach((p, k) => {
    if (str(p && p.id, `${w}.plan[${k}].id`)) {
      if (places.has(p.id)) err(`${w}.plan[${k}].id "${p.id}" is used twice`);
      places.add(p.id);
    }
    if (str(p && p.name, `${w}.plan[${k}].name`)) budget('place.name', p.name, `${w}.plan[${k}].name`);
    if (p && p.aside !== undefined && typeof p.aside !== 'boolean') err(`${w}.plan[${k}].aside must be true or false`);
  });
  const fork = s.fork;
  if (!fork || typeof fork !== 'object') return err(`${w}.fork: a storyboard needs a fork, with its question and two endings`);
  str(fork.ask, `${w}.fork.ask`);
  budget('fork.ask', fork.ask, `${w}.fork.ask`);
  const endings = Array.isArray(fork.endings) ? fork.endings : [];
  if (endings.length !== 2) err(`${w}.fork.endings: need exactly 2 endings, found ${endings.length}`);
  const endingIds = new Set();
  endings.forEach((e, k) => {
    if (str(e && e.id, `${w}.fork.endings[${k}].id`)) {
      if (endingIds.has(e.id)) err(`${w}.fork.endings[${k}].id "${e.id}" is used twice`);
      endingIds.add(e.id);
    }
    if (str(e && e.button, `${w}.fork.endings[${k}].button`)) budget('fork.button', e.button, `${w}.fork.endings[${k}].button`);
    if (str(e && e.short, `${w}.fork.endings[${k}].short`)) budget('fork.short', e.short, `${w}.fork.endings[${k}].short`);
  });
  const names = new Set();
  let inEndings = false;
  steps.forEach((st, j) => {
    const at = `${w}.steps[${j}]`;
    if (typeof st.picture !== 'string' || !PICTURE_NAME.test(st.picture)) err(`${at}.picture must be a picture name like journey-01-wants (${PICTURE_NAME.source})`);
    else if (names.has(st.picture)) err(`${at}.picture "${st.picture}" is used twice`);
    else names.add(st.picture);
    if (str(st.alt, `${at}.alt`)) budget('step.alt', st.alt, `${at}.alt`);
    if (!places.has(st.at)) err(`${at}.at "${st.at}" is not a place on the plan`);
    if (st.ending !== undefined) {
      inEndings = true;
      if (!endingIds.has(st.ending)) err(`${at}.ending "${st.ending}" is not one of the fork's endings`);
    } else if (inEndings) err(`${at}: a shared step comes after the steps of an ending; the shared steps come first`);
  });
  const shared = steps.filter((st) => st.ending === undefined).length;
  if (shared < 1) err(`${w}.steps: the fork needs at least one shared step before it`);
  for (const id of endingIds) if (!steps.some((st) => st.ending === id)) err(`${w}.steps: the ending "${id}" has no steps`);
  // the steps of one ending stand together
  const order = steps.map((st) => st.ending).filter(Boolean);
  if (order.some((id, k) => k > 0 && id !== order[k - 1] && order.slice(0, k).includes(id))) err(`${w}.steps: the steps of each ending must stand together`);
}

function plain(text) {
  return text.replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1');
}

function walkStrings(node, visit, path = '') {
  if (typeof node === 'string') visit(node, path);
  else if (Array.isArray(node)) node.forEach((v, i) => walkStrings(v, visit, `${path}[${i}]`));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (path === '' && k === 'glossary') continue;
      walkStrings(v, visit, path ? `${path}.${k}` : k);
    }
  }
}

// Command line
const isMain = process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]));
if (isMain) {
  let files = process.argv.slice(2);
  if (!files.length) {
    console.error('usage: node tools/validate-lesson.mjs guide/lessons/<id>.json [...]');
    process.exit(2);
  }
  // PowerShell and cmd do not expand "*.json", so do it here.
  const expanded = [];
  for (const f of files) {
    if (f.includes('*')) {
      const dir = dirname(f);
      const re = new RegExp('^' + basename(f).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      for (const name of await readdir(dir)) if (re.test(name)) expanded.push(join(dir, name));
    } else expanded.push(f);
  }
  // lessons/index.json is the list of lessons, not a lesson.
  for (let i = expanded.length - 1; i >= 0; i--) {
    if (basename(expanded[i]) === 'index.json') expanded.splice(i, 1);
  }
  let failed = 0;
  for (const file of expanded) {
    let lesson;
    try {
      lesson = JSON.parse(await readFile(file, 'utf8'));
    } catch (e) {
      console.log(`FAIL  ${file}\n  not valid JSON: ${e.message}`);
      failed++;
      continue;
    }
    const { errors, warnings } = validateLesson(lesson, file);
    console.log(`${errors.length ? 'FAIL' : 'ok  '}  ${file}  (${errors.length} errors, ${warnings.length} warnings)`);
    for (const e of errors) console.log('  error: ' + e);
    for (const w of warnings) console.log('  warn:  ' + w);
    if (errors.length) failed++;
  }
  process.exit(failed ? 1 : 0);
}
