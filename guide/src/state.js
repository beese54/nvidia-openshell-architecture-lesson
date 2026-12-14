// The reader's choices, kept in the page address so a setup can be shared as a link. Nothing is
// stored on the device.
//
//   depth          the "Show the detail" switch: ?detail=1
//   createAnswers  the answers to a situation's questions: ?where=docker&reach=model-api,registry
//
// Every value read from the address is checked against the ids the data file knows. Anything
// else is dropped, and a question with no valid answer keeps its default.

function readParams() {
  return new URLSearchParams(location.search);
}
function writeParams(edit) {
  const p = readParams();
  edit(p);
  const q = p.toString().replace(/%2C/gi, ',');
  history.replaceState(history.state, '', `${location.pathname}${q ? '?' + q : ''}${location.hash}`);
}

function store(initial) {
  const subs = new Set();
  return {
    value: initial,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    emit(...args) {
      for (const fn of subs) fn(...args);
    },
  };
}

// ------------------------------------------------------------------ the second depth
const d = store(readParams().get('detail') === '1');
export const depth = {
  get on() {
    return d.value;
  },
  set(on) {
    on = !!on;
    if (on === d.value) return;
    d.value = on;
    writeParams((p) => (on ? p.set('detail', '1') : p.delete('detail')));
    apply();
    d.emit(on);
  },
  toggle() {
    this.set(!d.value);
  },
  subscribe: (fn) => d.subscribe(fn),
};
function apply() {
  document.documentElement.classList.toggle('show-detail', d.value);
}
apply();

// ------------------------------------------------------------------ answers
// One valid answer to one question, from the address, or null.
export function cleanAnswer(q, raw) {
  if (typeof raw !== 'string' || !raw) return null;
  const known = new Set(q.choices.map((c) => c.id));
  const ids = [...new Set(raw.split(',').map((s) => s.trim()))].filter((id) => known.has(id));
  if (!ids.length) return null;
  if (!q.multi) return ids[0];
  const alone = ids.find((id) => q.choices.find((c) => c.id === id).exclusive);
  if (alone) return [alone];
  // the order of the choices in the file, whatever order the address gave
  return q.choices.map((c) => c.id).filter((id) => ids.includes(id));
}

export function createAnswers(sit) {
  const qs = sit.questions;
  const fromAddress = () => {
    const p = readParams();
    const a = structuredClone(sit.default);
    for (const q of qs) {
      const got = cleanAnswer(q, p.get(q.id));
      if (got !== null) a[q.id] = got;
    }
    return a;
  };
  const s = store(fromAddress());
  // An address that names an answer nobody knows is cleaned at once, so it is never passed on.
  {
    const p = readParams();
    if (qs.some((q) => p.has(q.id) && [].concat(s.value[q.id]).join(',') !== p.get(q.id))) {
      writeParams((pp) => {
        for (const q of qs) {
          if (!pp.has(q.id)) continue;
          if (cleanAnswer(q, pp.get(q.id)) === null) pp.delete(q.id);
          else pp.set(q.id, [].concat(s.value[q.id]).join(','));
        }
      });
    }
  }
  let last = null; // { q, choice, removed, fellTo }
  const write = () =>
    writeParams((p) => {
      for (const q of qs) p.set(q.id, [].concat(s.value[q.id]).join(','));
    });

  return {
    get value() {
      return s.value;
    },
    get last() {
      return last;
    },
    subscribe: (fn) => s.subscribe(fn),
    // Press one choice. A single question takes it; a multi question adds or removes it. An
    // exclusive choice clears the others, and removing the last one leaves the exclusive choice.
    press(qid, choiceId) {
      const q = qs.find((x) => x.id === qid);
      const c = q && q.choices.find((x) => x.id === choiceId);
      if (!c) return false;
      const was = [].concat(s.value[qid]);
      let next;
      if (!q.multi) {
        if (s.value[qid] === choiceId) return false;
        next = choiceId;
      } else {
        const alone = q.choices.find((x) => x.exclusive);
        if (c.exclusive) next = [choiceId];
        else if (was.includes(choiceId)) {
          next = was.filter((x) => x !== choiceId);
          if (!next.length) {
            if (!alone) return false;
            next = [alone.id];
          }
        } else next = [...was.filter((x) => !q.choices.find((y) => y.id === x).exclusive), choiceId];
        next = q.choices.map((x) => x.id).filter((x) => next.includes(x));
        if (next.join() === was.join()) return false;
      }
      const prev = s.value;
      s.value = { ...s.value, [qid]: next };
      const removed = q.multi && was.includes(choiceId) && !next.includes(choiceId);
      last = { q: qid, choice: choiceId, removed, fellTo: removed && next.length === 1 && !was.includes(next[0]) ? next[0] : null };
      write();
      s.emit(s.value, prev);
      return true;
    },
    reset() {
      const prev = s.value;
      s.value = structuredClone(sit.default);
      last = null;
      writeParams((p) => qs.forEach((q) => p.delete(q.id)));
      s.emit(s.value, prev);
    },
    // The address as it stands, for the copy button.
    link() {
      write();
      return location.href;
    },
  };
}
