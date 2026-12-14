// Turns findings into the two report files: JSON for programs, plain text for a person.
// Neither ever holds a command's raw output: only what each check chose to say it saw.

const COUNT_ORDER = ['weak', 'unknown', 'cannot-be-checked', 'sound'];

export function counts(findings) {
  const c = Object.fromEntries(COUNT_ORDER.map(k => [k, 0]));
  for (const f of findings) c[f.answer]++;
  return c;
}

export function buildJson({ when, findings, meta, requests, commandLog, fingerprints, couldNotSee, agent, implemented, controls, registerVersion, installed, parts = {}, manifest = null }) {
  return {
    report: 'OpenShell Inspector',
    when,
    machine: { distro: meta.distro, distroStateBefore: meta.distroStateBefore, startedByInspector: meta.startedByInspector, notStarted: meta.notStarted, changedSinceStart: meta.changedSinceStart, waitedForGatewaySeconds: meta.waitedForGateway, engineSocket: meta.socket || null, openshell: installed, registerDescribes: registerVersion, room: meta.room || null, roomFound: meta.room ? meta.roomFound ?? null : undefined },
    counts: counts(findings),
    doNotApply: findings.filter(f => f.applies === false).length,
    checks: { entries: findings.length, machineCheckable: findings.filter(f => f.canRun !== 'no').length, implemented, withPositiveControl: controls },
    fingerprints,
    // Every part read: { version, state: found | absent | unknown, source, manifestPart, why? }.
    parts,
    manifestComparison: manifest,
    requests,
    commands: commandLog,
    agentComparison: agent,
    couldNotSee,
    findings,
  };
}

const wrap = (text, indent, width = 92) => {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width - indent.length && cur) { lines.push(cur); cur = w; } else cur = (cur ? cur + ' ' : '') + w;
  }
  if (cur) lines.push(cur);
  return lines.map(l => indent + l).join('\n');
};

const ANSWER_WORDS = { weak: 'WEAK', unknown: 'UNKNOWN', 'cannot-be-checked': 'A QUESTION FOR YOU', sound: 'SOUND' };

export function buildText(j) {
  const f = j.findings;
  const L = [];
  const c = j.counts;
  const m = j.machine;
  // The first lines: what the run did to the distribution, before anything else.
  if (m.notStarted) {
    L.push(wrap(`THE LINUX DISTRIBUTION "${m.distro}" WAS STOPPED, AND THE INSPECTOR DID NOT START IT. So nothing inside it (OpenShell, its gateway, its files, the container engine) was read, and every check that needs it says "unknown" below. To check those, start it yourself or run the Inspector with --start-wsl (see watch/schedule.md).`, ''), '');
  } else if (m.startedByInspector) {
    const ch = m.changedSinceStart;
    L.push(wrap(`THE INSPECTOR STARTED THE STOPPED DISTRIBUTION "${m.distro}" (you asked it to, with --start-wsl). Starting it starts OpenShell's gateway, which rewrites its client certificate files. ${ch === null || ch === undefined ? 'Which files changed could not be read.' : ch.length ? `Files whose modification time is after the start (by metadata only): ${ch.join(', ')}.` : 'No file in OpenShell\'s folders has a modification time after the start.'} The state inside the distribution before the start could not be captured: nothing inside it can be read from Windows without starting it. Nothing else was changed by the Inspector.`, ''), '');
  } else if (m.distroStateBefore) {
    L.push(`The Linux distribution "${m.distro}" was running when this run began.`, '');
  }
  if (m.room) L.push(wrap(m.roomFound === false ? `Room-level checks were limited to the room "${m.room}" (--room), and the gateway does not list it: they say "unknown".` : `Room-level checks were limited to the room "${m.room}" (--room); no other room's policy or settings were read.`, ''), '');
  L.push(`WHAT THE INSPECTOR FOUND  (${j.when})`);
  L.push('='.repeat(60));
  L.push('');
  L.push(wrap(`This report looks at the parts of your OpenShell setup from outside the sandbox, without changing anything. It checked ${j.checks.entries} weak points from the register. It never says a setup is "secure"; it says what it saw and what it could not see.`, ''));
  L.push('');
  L.push(`Machine: Windows with WSL 2, distribution "${m.distro || 'not found'}"; OpenShell ${m.openshell || 'not read'}.`);
  if (m.startedByInspector) L.push(wrap(`The distribution was stopped when this run began; the Inspector started it${m.waitedForGatewaySeconds !== null && m.waitedForGatewaySeconds !== undefined ? ` and the gateway answered after about ${m.waitedForGatewaySeconds} s` : ''}. The Inspector did not stop it afterwards.`, ''));
  if (m.openshell && m.registerDescribes && m.openshell !== m.registerDescribes) L.push(wrap(`Note: the register describes OpenShell ${m.registerDescribes}; this machine runs ${m.openshell}. Where a finding rests on a default setting, it says "unknown" for that reason.`, ''));
  L.push('');
  L.push(`IN SHORT: ${c.weak} weak, ${c.unknown} unknown, ${c['cannot-be-checked']} for you to answer, ${c.sound} sound.`);
  L.push(wrap(`(${j.doNotApply} of the sound ones simply do not apply to this setup. "Unknown" means the Inspector could not tell; it is not a pass.)`, ''));
  L.push('');

  const weak = f.filter(x => x.answer === 'weak' && x.family !== 'fixed').sort((a, b) => (a.serious - b.serious) || (a.stage - b.stage) || (Number(a.id.slice(2)) - Number(b.id.slice(2))));
  L.push('WEAK, MOST SERIOUS FIRST');
  L.push('-'.repeat(60));
  weak.forEach((x, i) => {
    L.push(`${i + 1}. [${x.id}] ${x.component}  (stage ${x.stage}, ${x.stageName})`);
    L.push(wrap(`What was seen: ${x.seen}`, '   '));
    if (x.means) L.push(wrap(`What it means: ${x.means}`, '   '));
    if (x.fix) L.push(wrap(`The fix: ${x.fix}`, '   '));
    if (x.detail) L.push(wrap(`Detail: ${x.detail}`, '   '));
    L.push('');
  });
  if (!weak.length) L.push('None.', '');

  const fixed = f.filter(x => x.answer === 'weak' && x.family === 'fixed');
  if (fixed.length) {
    L.push('BUILT INTO OPENSHELL (no setting changes these; know they are there)');
    L.push('-'.repeat(60));
    for (const x of fixed) L.push(wrap(`[${x.id}] ${x.component}: ${x.seen.replace(/^Built into OpenShell: /, '').replace(/ No setting changes it\.$/, '')}`, '  '));
    L.push('');
  }

  const unk = f.filter(x => x.answer === 'unknown');
  L.push(`UNKNOWN: THE INSPECTOR COULD NOT TELL (${unk.length})`);
  L.push('-'.repeat(60));
  const written = unk.filter(x => x.implemented);
  const notWritten = unk.filter(x => !x.implemented);
  for (const x of written.sort((a, b) => (a.serious - b.serious) || (a.stage - b.stage))) {
    L.push(`[${x.id}] ${x.component}`);
    L.push(wrap(`What was seen: ${x.seen}`, '   '));
    if (x.fix) L.push(wrap(`What would settle it: ${x.fix}`, '   '));
  }
  if (notWritten.length) {
    const byWhy = new Map();
    for (const x of notWritten) { const k = x.seen; if (!byWhy.has(k)) byWhy.set(k, []); byWhy.get(k).push(x.id); }
    L.push('');
    L.push(wrap(`${notWritten.length} more have no check that can answer them here:`, ''));
    for (const [why, ids] of byWhy) L.push(wrap(`${why.replace(/^Not checked: /, '- ').replace(/\.$/, '')} (${ids.length}): ${ids.join(', ')}`, '  '));
  }
  L.push('');

  const q = f.filter(x => x.answer === 'cannot-be-checked' && !x.withdrawn);
  L.push(`QUESTIONS ONLY YOU CAN ANSWER (${q.length})`);
  L.push('-'.repeat(60));
  L.push(wrap('A machine cannot check these. Your answers would be shown as "you told us", never as sound.', ''));
  for (const x of q) {
    L.push(wrap(`[${x.id}] ${x.component}: ${x.question}`, '  '));
    if (x.alsoSeen) L.push(wrap(`(Also seen by the Inspector: ${x.alsoSeen})`, '     '));
  }
  L.push('');

  const ok = f.filter(x => x.answer === 'sound');
  L.push(`SOUND (${ok.length})`);
  L.push('-'.repeat(60));
  for (const x of ok.filter(y => y.applies !== false)) L.push(wrap(`[${x.id}] ${x.component}: ${x.seen}`, '  '));
  const na = ok.filter(y => y.applies === false);
  if (na.length) L.push('', wrap(`Do not apply to this setup (${na.length}): ${na.map(x => x.id).join(', ')}.`, '  '));
  L.push('');

  if (j.agentComparison) {
    L.push('THE AGENT\'S OWN SELF-CHECK, COMPARED');
    L.push('-'.repeat(60));
    const pk = j.agentComparison.packages;
    if (pk) L.push(wrap(`The room's package list: ${pk.packages} packages${pk.ecosystem ? ` (${pk.ecosystem})` : ''}, ${pk.answered ? `${pk.queries} looked up at OSV by name and version only; ${pk.sourcesWithAdvisories} with an advisory listed` : `not looked up (${pk.why})`}.`, ''));
    if (!j.agentComparison.disagreements.length) L.push(`It agrees on all ${j.agentComparison.items} parts${pk ? ' and packages' : ''} it listed.`);
    for (const d of j.agentComparison.disagreements) L.push(wrap(`- ${d.text}`, '  '));
    L.push('');
  }

  const parts = Object.entries(j.parts || {});
  if (parts.length) {
    L.push('PARTS READ, AND WHERE EACH VERSION CAME FROM');
    L.push('-'.repeat(60));
    for (const [k, p] of parts) L.push(wrap(`${k}: ${p.state === 'found' ? `${p.id ? `${p.id} ` : ''}${p.version || '(no version printed)'}` : p.state === 'absent' ? 'not installed' : `not known (${p.why || 'not read'})`}. From ${p.source}.`, '  '));
    L.push('');
  }
  if (j.manifestComparison) {
    const mc = j.manifestComparison;
    L.push(`THE PARTS LIST (${mc.file}), COMPARED`);
    L.push('-'.repeat(60));
    if (!mc.items.length) L.push(wrap(`Every installed part the Inspector read is listed, and every listed part was found (${mc.lines} lines).`, ''));
    for (const m of mc.items) L.push(wrap(`- ${m.kind === 'unknown' ? 'Not known' : m.kind === 'unlisted' ? 'Not listed' : m.kind === 'missing' ? 'Listed, not found' : 'Differs'}: ${m.text}`, '  '));
    L.push('');
  }

  L.push(`REQUESTS MADE TO THE INTERNET (${j.requests.filter(r => r.from === 'network').length})`);
  L.push('-'.repeat(60));
  L.push(wrap('Each carried only a public product name or version number; no sign-in, no detail about you or this machine.', ''));
  for (const r of j.requests) L.push(`  ${r.method} ${r.url}  -> ${r.from === 'network' ? (r.status || r.error) : `${r.from}${r.error ? ` (${r.error})` : ''}`}`);
  if (!j.requests.length) L.push('  None.');
  L.push('');

  L.push('WHAT THIS RUN COULD NOT SEE');
  L.push('-'.repeat(60));
  for (const s of j.couldNotSee) L.push(wrap(`- ${s}`, '  '));
  L.push('');
  L.push('FINGERPRINTS (so a change to the Inspector or the register can be seen later)');
  L.push('-'.repeat(60));
  L.push(`  Inspector code (every file in watch/): ${j.fingerprints.code}`);
  L.push(`  Register (register/weak-points.json):  ${j.fingerprints.register}`);
  L.push('  This report\'s own fingerprint is in watch/fingerprints.txt.');
  return L.join('\n') + '\n';
}
