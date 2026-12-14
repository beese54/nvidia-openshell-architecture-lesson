// The one screen the owner reads before approving: what is wrong, what the change fixes, what it
// leaves open, what stops while it runs and for how long, and the way back. Plain words; every
// fact about OpenShell carries its row.

const W = 92;
function wrap(text, indent = '   ') {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).length > W - indent.length && cur) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines.map(l => indent + l).join('\n');
}
const adv = a => `${a.id}${a.cve ? ` (${a.cve}${a.severity ? `, ${a.severity}` : ''})` : a.severity ? ` (${a.severity})` : ''}${a.summary ? `: ${a.summary}` : ''}. In ${a.where}.`;
const rows = r => (r && r.length ? ` (${r.join(', ')})` : '');

export const phraseFor = p => `approve ${p.part} ${p.to}`;

export function approvalScreen({ proposal: p, so, steps, line, fingerprint, rehearsed, kind }) {
  const out = [];
  const h = t => out.push('', t);
  out.push('='.repeat(W));
  out.push(`UPKEEP: APPROVE ONE CHANGE?`);
  out.push(`Part:    ${steps.title} (${p.part})`);
  out.push(`Change:  ${p.from} -> ${p.to}, from ${steps.source}`);
  out.push(`Who runs it: ${steps.whoRuns === 'owner' ? 'YOU. The script takes the snapshot, prints each step with every word explained, and waits for you. It never runs a step on the machine itself (Level 1).' : 'the script, beside the running room. Nothing is switched in until the Inspector passes the new room.'}`);
  out.push(`Second opinion (the Inspector, outside the room): ${so.verdict === 'pass' ? 'every check passed' : 'REJECTED. This change cannot be approved.'}`);
  for (const c of so.checks.filter(c => c.answer !== 'pass')) out.push(wrap(`- ${c.name}: ${c.answer.toUpperCase()}${c.detail ? `. ${c.detail}` : ''}`));
  if (steps.offered === false) out.push(wrap(`NOT OFFERED: ${steps.notOfferedWhy}`));

  h('1. What is wrong now');
  if (so.openNow?.length) { out.push(wrap(`${p.part} ${p.from} is inside the stated range of ${so.openNow.length} advisor${so.openNow.length === 1 ? 'y' : 'ies'}:`)); for (const a of so.openNow) out.push(wrap(`- ${adv(a)}`, '     ')); }
  else out.push(wrap(`The Inspector lists no advisory whose range includes ${p.part} ${p.from}.`));

  h('2. What this change fixes');
  if (so.closes?.length) for (const a of so.closes) out.push(wrap(`- ${a.id}${a.cve ? ` (${a.cve})` : ''}`, '   '));
  else out.push(wrap('Nothing the Inspector can list.'));

  h('3. What it leaves open');
  if (so.leavesOpen?.length) for (const a of so.leavesOpen) out.push(wrap(`- ${adv(a)}`, '     '));
  else out.push(wrap('No advisory the Inspector can list.'));
  for (const n of so.notEstablished || []) out.push(wrap(`Note: ${n}`));

  h('4. What stops while it runs, and for how long');
  out.push(wrap(`${steps.stops.what}${rows(steps.stops.rows)}`));
  out.push(wrap(`How long: ${steps.stops.howLong || `not known. ${steps.stops.howLongWhy}`}`));
  if (kind === 'host') out.push(wrap('Before any step, the whole Linux side is stopped and copied to one file (the snapshot). Everything in WSL is stopped from then until you finish.'));

  h('5. The way back');
  out.push(wrap(`OpenShell's own: ${steps.wayBack.openshell}${rows(steps.wayBack.rows)}`));
  out.push(wrap(`Ours: ${steps.wayBack.ours}`));
  if (kind === 'host' && !rehearsed) out.push(wrap('NOT YET SHOWN WORKING: the snapshot way back has not been rehearsed on a copy (no upkeep/records/rehearsal-snapshot.json). apply.mjs will only simulate until it has.'));

  h('6. Where the agent and the Inspector differ');
  if (so.inspectorDiff?.length) for (const d of so.inspectorDiff) out.push(wrap(`- ${d}`));
  else out.push(wrap('No difference found.'));
  if (line && line.version !== p.from) out.push(wrap(`- The manifest says ${line.version}.`));

  if (steps.firstRun) {
    h(`7. On this path (${steps.firstRun.path}), the docs say`);
    for (const n of steps.firstRun.notes) out.push(wrap(`- ${n}`));
  }

  out.push('', '-'.repeat(W));
  out.push(`Fingerprint of exactly what you are approving (proposal + second opinion + steps):`);
  out.push(`   ${fingerprint}`);
  out.push(`To approve, type exactly:   ${phraseFor(p)}`);
  out.push('Anything else refuses. If the proposal, the second opinion or the steps change after you approve, the approval no longer counts.');
  out.push('='.repeat(W));
  return out.join('\n');
}
