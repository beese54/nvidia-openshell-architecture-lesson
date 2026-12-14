// Runs every register entry through the four-answer rule.
//   withdrawn entry                 -> cannot-be-checked (withdrawn from the register)
//   "Can check" no                  -> cannot-be-checked, with the question to ask the owner
//   kind "person"                   -> cannot-be-checked, with the question; a machine reading,
//                                      if there is one, is shown as "also seen", never as a pass
//   a written check                 -> its answer; a throw, a timeout, a refused or failed
//                                      command, or a source that did not answer -> unknown
//   no check written                -> unknown, with the reason
// Nothing but a check that ran to the end with the facts it needed can answer "sound".

import { CHECKS, NOT_WRITTEN } from './local.mjs';

export const ANSWERS = ['sound', 'weak', 'unknown', 'cannot-be-checked'];

const notWrittenWhy = id => (Object.values(NOT_WRITTEN).find(g => g.ids.includes(id)) || NOT_WRITTEN.other).why;

function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise.finally(() => clearTimeout(t)), new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error(`no answer within ${ms / 1000} s`), { name: 'Timeout' })), ms); })]);
}

export async function runCheck(check, ctx, entry, timeoutMs = 60000) {
  try {
    const r = await withTimeout(Promise.resolve().then(() => check.run(ctx, entry)), timeoutMs);
    if (!r || !ANSWERS.includes(r.answer) || r.answer === 'cannot-be-checked') {
      return { answer: 'unknown', seen: 'The check returned no valid answer.', error: 'invalid answer' };
    }
    if (typeof r.seen !== 'string' || !r.seen.trim()) return { answer: 'unknown', seen: 'The check returned an answer without saying what it saw.', error: 'no observation' };
    return r;
  } catch (e) {
    const kind = e.name === 'Missing' ? 'could not read what it needs' : e.name === 'Timeout' ? 'timed out' : 'failed';
    return { answer: 'unknown', seen: `The check ${kind}: ${String(e.message || e).split('\n')[0].slice(0, 300)}`, error: e.name || 'Error' };
  }
}

export async function evaluateAll(entries, ctx, { timeoutMs = 60000, checks = CHECKS } = {}) {
  const findings = [];
  for (const entry of entries) {
    const base = {
      id: entry.id, stage: entry.stage, stageName: entry.stageName, component: entry.component, kind: entry.kind,
      weakPoint: entry.weak, canRun: entry.check.canRun, control: entry.inspector?.control || 'untested', testedOn: entry.inspector?.testedOn || null,
    };
    const check = checks[entry.id];
    if (entry.status === 'withdrawn') {
      findings.push({ ...base, answer: 'cannot-be-checked', withdrawn: true, seen: 'Withdrawn from the register: the corrected evidence no longer supports this weak point.', implemented: false });
      continue;
    }
    if (entry.check.canRun === 'no' || entry.kind === 'person') {
      const f = { ...base, answer: 'cannot-be-checked', question: entry.check.how, seen: 'A machine cannot tell this; it is a question for you.', fix: entry.fix, implemented: false };
      if (check && entry.check.canRun !== 'no') {
        const r = await runCheck(check, ctx, entry, timeoutMs);
        f.alsoSeen = r.seen;
        f.implemented = true;
      }
      findings.push(f);
      continue;
    }
    if (!check) {
      findings.push({ ...base, answer: 'unknown', seen: `Not checked: ${notWrittenWhy(entry.id)}.`, implemented: false, fix: entry.fix });
      continue;
    }
    const r = await runCheck(check, ctx, entry, timeoutMs);
    findings.push({
      ...base,
      answer: r.answer,
      seen: r.seen,
      means: r.answer === 'weak' ? (r.means || `What could happen: ${entry.how}`) : r.means,
      fix: r.answer === 'sound' ? undefined : (r.fix || entry.fix),
      detail: r.answer === 'weak' ? check.detail : undefined,
      applies: r.applies === false ? false : undefined,
      error: r.error,
      serious: check.serious,
      family: check.family,
      implemented: true,
    });
  }
  return findings;
}
