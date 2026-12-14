// Loads one proposed change as it stands NOW, from the files outside the room: the proposal (as
// data, through the fixed shape), the Inspector's second opinion, the fixed steps, and the
// manifest line; and computes the fingerprint of the three things approved. approve.mjs records
// that fingerprint; apply.mjs recomputes it and refuses on any difference.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { PARTS, fingerprint, lineOf, parseProposals, readManifest, readSteps } from './common.mjs';

export function loadChange(part, P) {
  if (!PARTS[part]) return { ok: false, why: `"${String(part).slice(0, 40)}" is not a part Upkeep knows (${Object.keys(PARTS).join(', ')})` };
  const file = join(P.inbox, 'proposal.json');
  if (!existsSync(file)) return { ok: false, why: 'there is no proposal in upkeep/inbox/' };
  const parsed = parseProposals(readFileSync(file, 'utf8'));
  if (!parsed.ok) return { ok: false, why: `the proposal file was rejected: ${parsed.errors.join('; ')}` };
  const proposal = parsed.proposals.find(p => p.part === part);
  if (!proposal) return { ok: false, why: `the proposal file has no proposal for ${part}` };
  const soFile = join(P.inbox, `${part}.second-opinion.json`);
  if (!existsSync(soFile)) return { ok: false, why: `there is no second opinion for ${part}; run node upkeep/second-opinion.mjs first` };
  const so = JSON.parse(readFileSync(soFile, 'utf8'));
  if (so.part !== proposal.part || so.from !== proposal.from || so.to !== proposal.to) return { ok: false, why: 'the second opinion is about a different proposal; run the second opinion again' };
  const steps = readSteps(part, P.steps);
  const manifest = readManifest(P.manifest);
  return { ok: true, proposal, so, steps, manifest, line: lineOf(manifest, part), kind: PARTS[part].kind, fingerprint: fingerprint(proposal, so, steps) };
}

// The newest approval for a part, by the time it records (file names can repeat a day).
export function latestApproval(part, P) {
  if (!existsSync(P.approvals)) return null;
  const re = new RegExp(`^\\d{4}-\\d{2}-\\d{2}-${part}(?:-\\d+)?\\.json$`);
  const all = readdirSync(P.approvals).filter(n => re.test(n)).map(n => ({ file: join(P.approvals, n), approval: JSON.parse(readFileSync(join(P.approvals, n), 'utf8')) }));
  all.sort((x, y) => String(x.approval.when).localeCompare(String(y.approval.when)));
  return all.length ? all[all.length - 1] : null;
}

// The newest apply record for a part, by the time it records.
export function latestApply(part, P) {
  if (!existsSync(P.records)) return null;
  const re = new RegExp(`^\\d{4}-\\d{2}-\\d{2}-${part}-apply(?:-\\d+)?\\.json$`);
  const all = readdirSync(P.records).filter(n => re.test(n)).map(n => ({ file: join(P.records, n), record: JSON.parse(readFileSync(join(P.records, n), 'utf8')) }));
  all.sort((x, y) => String(x.record.when).localeCompare(String(y.record.when)));
  return all.length ? all[all.length - 1] : null;
}

// A person at the keyboard. With no terminal (a pipe, a scheduled job, another program), there is
// nobody to ask, and the answer is no.
export function askOwner(question) {
  if (!process.stdin.isTTY) return Promise.resolve(null);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => rl.question(question, a => { rl.close(); res(a); }));
}
