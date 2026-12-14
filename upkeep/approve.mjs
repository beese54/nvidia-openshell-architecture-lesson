#!/usr/bin/env node
// Shows the one approval screen for a proposed change and, only if YOU type the confirmation
// phrase (which names the part and the target version), records the approval with the fingerprint
// of exactly what was shown. It never approves on its own: with no person at the keyboard the
// answer is no. It changes nothing on the machine.
//
//   node upkeep/approve.mjs <part>          e.g. node upkeep/approve.mjs runc
//
// Writes upkeep/approvals/<date>-<part>.json (committed: the record of who approved what).

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardedWrite, paths, sha256, today } from './lib/common.mjs';
import { askOwner, loadChange } from './lib/change.mjs';
import { approvalScreen, phraseFor } from './lib/screen.mjs';

export async function main(argv, deps = {}) {
  const P = paths(deps.base);
  const print = deps.print || console.log;
  const ask = deps.ask || askOwner;
  const now = deps.now ? deps.now() : new Date();
  if (argv.length !== 1) { print('Usage: node upkeep/approve.mjs <part>'); return 2; }
  const c = loadChange(argv[0], P);
  if (!c.ok) { print(`Cannot show an approval: ${c.why}`); return 3; }
  const rehearsed = existsSync(join(P.records, 'rehearsal-snapshot.json'));
  const screen = approvalScreen({ proposal: c.proposal, so: c.so, steps: c.steps, line: c.line, fingerprint: c.fingerprint, rehearsed, kind: c.kind });
  print(screen);
  if (c.so.verdict !== 'pass') { print('\nNot approved: the second opinion rejected this change.'); return 4; }
  if (c.steps.offered === false) { print('\nNot approved: this part is not offered yet (see the screen).'); return 4; }

  const phrase = phraseFor(c.proposal);
  const typed = await ask(`\nType the phrase to approve, or anything else to refuse: `);
  if (typed === null || typed === undefined) { print('Not approved: nobody at the keyboard to ask.'); return 5; }
  if (String(typed).trim() !== phrase) { print('Not approved: the phrase was not typed exactly.'); return 5; }

  const day = today(now);
  let name = `${day}-${c.proposal.part}.json`;
  for (let n = 2; existsSync(join(P.approvals, name)); n++) name = `${day}-${c.proposal.part}-${n}.json`;
  const record = {
    approved: true,
    when: now.toISOString(),
    by: 'the owner, typing the phrase at the keyboard',
    part: c.proposal.part,
    from: c.proposal.from,
    to: c.proposal.to,
    phrase,
    fingerprint: c.fingerprint,
    fingerprintCovers: 'SHA-256 of the canonical JSON of { proposal, secondOpinion (without its time), steps (with the snapshot steps for host parts) }',
    proposal: c.proposal,
    secondOpinionVerdict: c.so.verdict,
    leftOpen: c.so.leavesOpen.map(a => a.id),
    stepsSha256: sha256(JSON.stringify(c.steps)),
    screenSha256: sha256(screen),
  };
  guardedWrite(join(P.approvals, name), JSON.stringify(record, null, 1) + '\n');
  print(`Approved and recorded in upkeep/approvals/${name}. Fingerprint ${c.fingerprint}.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); });
}
