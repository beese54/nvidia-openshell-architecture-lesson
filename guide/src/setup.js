// The reader's setup, shared by the situation section and the plan section: the answers (kept in
// the address by state.js), what they resolve to (rules.js), and what the last answer changed.
// Both sections name the same data file; it is fetched once.

import { createAnswers } from './state.js';
import { resolve, diff } from './rules.js';

const files = new Map(); // path -> Promise of the parsed file
export function loadFile(getJson, path) {
  if (!files.has(path)) files.set(path, getJson(path));
  return files.get(path);
}

const setups = new WeakMap();
export function setupFor(file, layerIds) {
  let s = setups.get(file);
  if (s) return s;
  const answers = createAnswers(file.situation);
  const subs = new Set();
  s = {
    file,
    answers,
    res: resolve(file, answers.value),
    prev: null,
    change: null,
    subscribe: (fn) => subs.add(fn),
  };
  answers.subscribe((a) => {
    s.prev = answers.last ? s.res : null;
    s.res = resolve(file, a);
    s.change = s.prev ? diff(s.prev, s.res, layerIds) : null;
    for (const fn of subs) fn(s);
  });
  setups.set(file, s);
  return s;
}
