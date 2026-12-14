// "Works as shipped" or "needs you to switch something on": the second mark beside each verdict on
// the threat map (src/sections/threatmap.js). It is kept in a module of its own, with no imports
// and no use of the page, so that tools/check-threats.mjs can run this very function in Node.
//
// The rule, read from the ten `verdictWhen` texts in parts/threats.json. A condition names a
// non-default setting when it tells the reader to change something from the way OpenShell ships:
// the words "you set", "you send", "you hand", "you switch", "you turn" or "yours to set". Then
// the verdict holds only after the reader acts: "needs you to switch something on". A condition
// that the shipped state already meets ("tightest with the starting rules", "left on its shipped
// setting") does not name one, and nor does an empty condition: "works as shipped". Other verbs
// with "you" ("rules you add", "folders you share") describe what would make the limit looser,
// not what turns it on, and so do not count.
//
// One case is said differently. For a risk the room does not deal with at all ("not its job"),
// "works as shipped" would read as if something worked: it reads "no setting changes this".
//
// Applied to the ten as the file stands: needs you to switch something on: ASI02, ASI03, ASI05,
// ASI07, ASI08, ASI10; works as shipped: ASI01, ASI04, ASI09; no setting changes this: ASI06.
// tools/selftest.mjs (in the page) and tools/check-threats.mjs (without a browser) each check
// that list, written out separately.
export const SWITCH_ON = /\byou (set|send|hand|switch|turn)\b|\byours to set\b/i;

export function shippedMark(risk) {
  const when = String(risk.verdictWhen || '').replace(/\{\{[^}]*\}\}/g, '');
  if (SWITCH_ON.test(when)) return { kind: 'needs', word: 'needs you to switch something on', say: 'The verdict holds only once you change a setting from the way OpenShell ships.' };
  if (risk.verdict === 'not-its-job') return { kind: 'none', word: 'no setting changes this', say: 'Nothing you can switch on in the room changes this verdict.' };
  return { kind: 'shipped', word: 'works as shipped', say: 'The verdict holds with the settings OpenShell ships with. It is still a verdict about limits, not a promise.' };
}
