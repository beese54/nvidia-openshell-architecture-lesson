#!/usr/bin/env node
// The second opinion, run OUTSIDE the room, as you, with the Inspector's own version lookups and
// advisory feeds (watch/lib/versions.mjs, watch/lib/feeds.mjs). For each proposal it checks that the
// target version exists at the pinned source, is newer, is not a known-bad release, and lists the
// advisories the change does NOT close. It also lists every difference between what the agent said
// and what the Inspector found. Anything it cannot establish counts against the proposal: an
// "unknown" is never a pass.
//
//   node upkeep/second-opinion.mjs                    reads upkeep/inbox/proposal.json
//   node upkeep/second-opinion.mjs --offline          use the saved feed answers only; send nothing
//   node upkeep/second-opinion.mjs --inspector-report watch/reports/<date>.json
//   node upkeep/second-opinion.mjs --image-tag <tag>  for an agent-image proposal: the tag the room
//                                                     follows in the manifest's image repository; the
//                                                     Inspector looks up the digest the registry serves
//                                                     for it and compares it with the agent's (WP266)
//
// Writes upkeep/inbox/<part>.second-opinion.json for each proposal. It never applies anything.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES, assess, cmp, parseVersion } from '../watch/lib/versions.mjs';
import { makeFeeds } from '../watch/lib/feeds.mjs';
import { lookupDigest } from '../watch/lib/registry.mjs';
import { scanText } from '../watch/lib/secrets.mjs';
import { PARTS, ROOT, UPKEEP, clean, guardedWrite, lineOf, parseProposals, paths, readManifest, readSteps, sha256 } from './lib/common.mjs';

const REACH = 'Open means the version number is inside the range the advisory states. Whether the flaw can be reached on this machine is not established by a version number (VS95, VS97, VS100).';

const pinnedOf = key => `github.com/${/repos\/([^/]+\/[^/]+)\/releases/.exec(SOURCES[key].releases)[1]}`;
const sameId = (agentId, item) => agentId === item.id || (item.cve && agentId === item.cve);
const TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
// The Inspector report's "parts" key for each part Upkeep changes.
const REPORT_PART = { openshell: 'openshell', 'docker-engine': 'docker-engine', containerd: 'containerd', runc: 'runc', 'wsl-kernel': 'wsl-kernel' };

// Every string that came from outside is shortened; any that trips the secret scan is withheld.
function sanitize(v) {
  if (typeof v === 'string') { const s = clean(v, 300); return scanText(s).length ? '[withheld: it looked like a secret or a personal detail]' : s; }
  if (Array.isArray(v)) return v.map(sanitize);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sanitize(x)]));
  return v;
}

export async function secondOpinion({ proposal: p, manifest, steps, feeds, knownBad = { releases: [] }, inspectorReport = null, registry = null, imageTag = null, policyDir = join(UPKEEP, 'policy'), now = new Date() }) {
  const checks = [];
  const add = (name, answer, detail = '') => checks.push({ name, answer, detail });
  const out = { part: p.part, from: p.from, to: p.to, verdict: 'reject', checks, openNow: [], closes: [], leavesOpen: [], notEstablished: [], agent: { said: [...p.advisories], missed: [], extra: [] }, inspectorDiff: [], sources: [], rows: [] };
  const spec = PARTS[p.part];
  const line = lineOf(manifest, p.part);

  add('the part is in the manifest', line ? 'pass' : 'fail', line ? '' : 'the manifest has no line for this part');
  if (line) {
    const same = line.version === p.from;
    add('the agent\'s "from" is the version in the manifest', same ? 'pass' : 'fail', same ? '' : `the agent says ${p.from}; the manifest says ${line.version ?? 'nothing (not yet set)'}`);
    if (!same) out.inspectorDiff.push(`The agent says ${p.part} is ${p.from}; the manifest (kept outside the room) says ${line.version ?? 'not yet set'}.`);
  }
  if (inspectorReport) {
    // The Inspector's per-part versions, each with where it was read; the older report form had
    // only the OpenShell version.
    const part = REPORT_PART[p.part] ? inspectorReport.parts?.[REPORT_PART[p.part]] : null;
    const seen = part?.state === 'found' && typeof part.version === 'string' ? part.version : p.part === 'openshell' ? inspectorReport.machine?.openshell : null;
    if (seen && String(seen).replace(/^v/, '') !== p.from) out.inspectorDiff.push(`The agent says ${p.part} is ${p.from}; the Inspector's last report saw ${clean(seen, 40)}${part?.source ? ` (read from ${clean(part.source, 120)})` : ''}.`);
    for (const d of inspectorReport.agentComparison?.disagreements || []) out.inspectorDiff.push(`Inspector: ${clean(d.text, 240)}`);
  }

  if (spec.kind === 'agent') await agentPart(p, line, steps, add, out, { registry, imageTag, policyDir });
  else if (p.part === 'wsl-kernel') await kernelPart(p, line, steps, add, out, feeds, knownBad);
  else await hostPart(p, line, steps, add, out, feeds, knownBad);

  out.verdict = checks.every(c => c.answer === 'pass') ? 'pass' : 'reject';
  out.when = now.toISOString();
  return sanitize(out);
}

async function hostPart(p, line, steps, add, out, feeds, knownBad) {
  const key = PARTS[p.part].feed;
  const src = SOURCES[key];
  const pinned = pinnedOf(key);
  add('the manifest names the pinned source', line?.source === pinned ? 'pass' : 'fail', line?.source === pinned ? pinned : `the manifest says ${line?.source ?? 'nothing'}; the pinned source is ${pinned}`);
  add('the fixed steps name the pinned source', steps.source === pinned ? 'pass' : 'fail', steps.source === pinned ? pinned : `steps/${p.part}.json says ${steps.source}; the pinned source is ${pinned}`);

  const rel = await feeds.get(src.releases);
  out.sources.push({ name: `${src.label} release list`, url: src.releases, answered: rel.ok && Array.isArray(rel.json) });
  if (!(rel.ok && Array.isArray(rel.json))) {
    add('the target version exists at the pinned source', 'unknown', `the release list did not answer (${rel.why || 'not a list'})`);
  } else {
    const entry = rel.json.find(r => { const m = src.tag.exec(r.tag_name || ''); return m && m[1] === p.to; });
    if (!entry) add('the target version exists at the pinned source', 'fail', `${src.label} ${p.to} is not in the release list of ${pinned}`);
    else {
      add('the target version exists at the pinned source', 'pass', `${entry.tag_name}, published ${clean(entry.published_at, 10)}`);
      add('the target is a full release (not a draft or pre-release)', !entry.draft && !entry.prerelease && !parseVersion(p.to).pre ? 'pass' : 'fail', entry.prerelease ? 'marked pre-release' : entry.draft ? 'a draft' : '');
      const url = String(entry.html_url || '');
      const fromPinned = url.startsWith(`https://${pinned}/releases/tag/`);
      add('the release comes from the pinned source', url ? (fromPinned ? 'pass' : 'fail') : 'unknown', url ? (fromPinned ? '' : 'the release entry points to a different repository') : 'the release entry has no address to check');
    }
  }
  let newer = null;
  try { newer = cmp(p.to, p.from) > 0; } catch { /* unreadable */ }
  add('the target is newer than the installed version', newer === true ? 'pass' : newer === false ? 'fail' : 'unknown', newer === false ? `${p.to} is not newer than ${p.from}` : '');
  const bad = (knownBad.releases || []).find(r => r.part === p.part && r.version === p.to);
  add('the target is not on the known-bad list', bad ? 'fail' : 'pass', bad ? `${clean(bad.why, 160)} (${clean(bad.source, 80)})` : '');

  // The Inspector's own assessment of both versions: what is open before, what is open after.
  let before = null;
  let after = null;
  try { before = await assess(key, p.from, feeds); after = await assess(key, p.to, feeds); } catch (e) { add('the advisory lists were read', 'unknown', clean(e.message, 160)); return; }
  for (const s of [...after.sources, ...(after.library?.sources || [])]) if (!out.sources.some(x => x.url === s.url)) out.sources.push({ name: s.name, url: s.url, answered: Boolean(s.answered) });
  const advAnswered = after.sources.filter(s => /advisories/.test(s.name)).every(s => s.answered) && before.sources.filter(s => /advisories/.test(s.name)).every(s => s.answered);
  const libAnswered = !SOURCES[key].library || (after.library && after.library.sources.every(s => s.answered) && before.library?.sources.every(s => s.answered));
  add('the advisory lists answered', advAnswered && libAnswered ? 'pass' : 'unknown', advAnswered && libAnswered ? '' : 'a project advisory list or a pinned-library lookup did not answer, so what the change leaves open cannot be listed');

  const openBefore = [...before.inRange.map(a => ({ ...a, where: before.part })), ...(before.library?.open || []).map(a => ({ ...a, where: `the library ${before.library.module} pinned by ${before.part} ${p.from}` }))];
  const openAfter = [...after.inRange.map(a => ({ ...a, where: after.part })), ...(after.library?.open || []).map(a => ({ ...a, where: `the library ${after.library.module} pinned by ${after.part} ${p.to} (${after.library.pins?.[p.to] ?? '?'})` }))];
  const introduced = openAfter.filter(a => !openBefore.some(b => b.id === a.id));
  add('the target brings in no advisory the installed version is outside of', introduced.length ? 'fail' : 'pass', introduced.length ? `the target is inside the range of ${introduced.map(a => a.id).join(', ')}, which the installed version is not: treated as a known-bad release` : '');

  out.openNow = openBefore.map(a => ({ id: a.id, cve: a.cve, severity: a.severity, summary: a.summary, where: a.where }));
  out.closes = openBefore.filter(a => !openAfter.some(b => b.id === a.id)).map(a => ({ id: a.id, cve: a.cve, severity: a.severity, summary: a.summary, where: a.where }));
  out.leavesOpen = openAfter.map(a => ({ id: a.id, cve: a.cve, severity: a.severity, summary: a.summary, where: a.where }));
  if (after.library?.closedBy) out.notEstablished.push(`Of the releases looked at, ${after.part} ${after.library.closedBy} is the first that pins a ${after.library.module} outside every library advisory.`);
  out.notEstablished.push(REACH);
  if (key === 'runc') { out.rows.push('VS97', 'VS132', 'VS133', 'VS134', 'VS135', 'VS136'); out.notEstablished.push('A runc patch on the same line can keep the same pinned library: runc 1.5.3 still pins moby/sys/user v0.4.0, which two library advisories cover; only 1.6.0 moves past it (VS136).'); }
  if (key === 'docker') {
    out.rows.push('VS94', 'VS129', 'VS131');
    if (after.namedLater?.length || before.namedLater?.length) out.notEstablished.push(`Docker's release notes after ${p.from} name further CVE ids as fixed in bundled parts (${(before.namedLater || []).length} found); being named is not the same as ${p.from} being affected by each (VS129).`);
  }
  if (key === 'containerd') out.rows.push('VS96', 'VS130');
  if (key === 'openshell') {
    out.rows.push('VS10', 'VS100', 'VS101', 'VS137');
    for (const a of before.outsideFirstUnknown || []) out.notEstablished.push(`${a.id}: ${p.from} is outside its stated range, but the advisory says its first affected release is unknown (VS101).`);
    out.notEstablished.push('OpenShell gives security fixes only to the newest patch of a maintained line (VS10).');
  }
  for (const a of before.rangeNotStated || []) out.notEstablished.push(`${a.id}: the advisory states no range that can be compared.`);

  const allOpenBefore = openBefore;
  out.agent.extra = p.advisories.filter(id => !allOpenBefore.some(a => sameId(id, a)));
  out.agent.missed = out.closes.filter(a => !p.advisories.some(id => sameId(id, a))).map(a => a.id);
  out.agent.saidButLeftOpen = p.advisories.filter(id => out.leavesOpen.some(a => sameId(id, a)));
  for (const id of out.agent.extra) out.inspectorDiff.push(`The agent names ${id}; the Inspector does not find ${p.part} ${p.from} inside that advisory's range.`);
  for (const id of out.agent.missed) out.inspectorDiff.push(`The change closes ${id}; the agent did not name it.`);
  for (const id of out.agent.saidButLeftOpen) out.inspectorDiff.push(`The agent says the change addresses ${id}; by version number ${p.part} ${p.to} is still inside its range.`);
  out.sources.push(...(before.sources || []).filter(s => /OSV/.test(s.name)).map(s => ({ name: s.name, url: s.url, answered: Boolean(s.answered), note: 'second source; not required' })));
}

async function kernelPart(p, line, steps, add, out, feeds, knownBad) {
  const src = SOURCES.kernel;
  const pinned = pinnedOf('kernel');
  add('the manifest names the pinned source', line?.source === pinned ? 'pass' : 'fail', line?.source === pinned ? pinned : `the manifest says ${line?.source ?? 'nothing'}; the pinned source is ${pinned}`);
  add('the fixed steps name the pinned source', steps.source === pinned ? 'pass' : 'fail', steps.source === pinned ? pinned : `steps/${p.part}.json says ${steps.source}`);
  const rel = await feeds.get(src.releases);
  out.sources.push({ name: 'WSL2-Linux-Kernel release list', url: src.releases, answered: rel.ok && Array.isArray(rel.json) });
  const entry = rel.ok && Array.isArray(rel.json) ? rel.json.find(r => (src.tag.exec(r.tag_name || '') || [])[1] === p.to) : undefined;
  add('the target version exists at the pinned source', !(rel.ok && Array.isArray(rel.json)) ? 'unknown' : entry ? 'pass' : 'fail', entry ? entry.tag_name : '');
  if (entry) {
    const url = String(entry.html_url || '');
    add('the release comes from the pinned source', url ? (url.startsWith(`https://${pinned}/releases/tag/`) ? 'pass' : 'fail') : 'unknown');
  }
  let newer = null;
  try { newer = cmp(p.to, p.from) > 0; } catch { /* unreadable */ }
  add('the target is newer than the installed version', newer === true ? 'pass' : newer === false ? 'fail' : 'unknown');
  const bad = (knownBad.releases || []).find(r => r.part === p.part && r.version === p.to);
  add('the target is not on the known-bad list', bad ? 'fail' : 'pass', bad ? clean(bad.why, 160) : '');
  const wsl = await feeds.get(src.wsl);
  out.sources.push({ name: 'WSL release list', url: src.wsl, answered: wsl.ok && Array.isArray(wsl.json) });
  const ships = wsl.ok && Array.isArray(wsl.json) ? wsl.json.filter(r => !r.draft && new RegExp(`Kernel[^\\n]*?${p.to.replace(/\./g, '\\.')}`, 'i').test(r.body || '')) : null;
  const stable = ships?.find(r => !r.prerelease);
  add('a stable WSL release ships the target kernel', ships === null ? 'unknown' : stable ? 'pass' : 'fail', stable ? `WSL ${clean(stable.tag_name, 20)}` : ships?.length ? `only in pre-release WSL ${ships.map(r => clean(r.tag_name, 20)).join(', ')} (VS91)` : 'no WSL release names it');
  out.notEstablished.push('No list of security fixes for a WSL kernel version is published, so what this change closes and what it leaves open cannot be listed: "not known", which is not "none" (VS36, VS99).');
  out.notEstablished.push('No documented way to roll a WSL kernel back was found (VS115).');
  out.rows.push('VS34', 'VS35', 'VS36', 'VS91', 'VS98', 'VS99', 'VS115');
  out.agent.extra = [...p.advisories];
  for (const id of p.advisories) out.inspectorDiff.push(`The agent names ${id}; the Inspector has no kernel advisory list to check it against.`);
}

async function agentPart(p, line, steps, add, out, { registry, imageTag, policyDir }) {
  if (p.part === 'agent-policy') {
    const files = existsSync(policyDir) ? readdirSync(policyDir).filter(n => /\.ya?ml$/.test(n)) : [];
    const match = files.find(n => `sha256:${sha256(readFileSync(join(policyDir, n)))}` === p.to);
    add('the target policy is a reviewed file outside the room', match ? 'pass' : 'fail', match ? `upkeep/policy/${match}` : 'no file in upkeep/policy/ has that SHA-256; the agent can only point at a policy written and reviewed outside the room');
    add('the steps are the fixed agent-policy steps', steps.part === 'agent-policy' ? 'pass' : 'fail');
    out.notEstablished.push('A policy change is checked by the Inspector on the new room before it is switched in; OpenShell\'s own way back for policy can be refused when the file or process sections differ (UP104, UP105, PL227).');
    out.rows.push('UP102', 'UP103', 'UP104', 'UP105', 'PL145', 'PL152');
    return;
  }
  // agent-image: the agent gives only a digest. The Inspector looks up, itself, the digest the
  // pinned repository serves for the tag the room follows (watch/lib/registry.mjs: anonymous, only
  // allow-listed registries) and compares. A lookup that fails is "unknown", and refuses (WP266).
  const ref = line?.source && imageTag ? `${line.source}:${imageTag}` : null;
  const r = ref && registry ? await registry(ref) : null;
  for (const q of r?.asked || []) out.sources.push({ name: q.name, url: q.url, answered: Boolean(q.answered) });
  let answer = 'unknown';
  let detail;
  if (!line?.source) detail = 'the manifest names no image repository for agent-image, so there is nothing to look the digest up in';
  else if (!imageTag) detail = 'no tag to look up was given (--image-tag); refused until the registry\'s digest can be compared';
  else if (!TAG.test(imageTag)) detail = 'the tag given is not a tag';
  else if (!r || !r.ok) detail = `the registry lookup of ${ref} did not establish a digest (${r ? r.why : 'no lookup'}); "unknown" is never a pass`;
  else if (r.digest === p.to) { answer = 'pass'; detail = `${r.ref} is served as ${r.digest} (${r.how})`; }
  else { answer = 'fail'; detail = `${r.ref} is served as ${r.digest}; the agent proposes ${p.to}`; }
  add('the target image is the digest the pinned source serves', answer, detail);
  add('the image comes from the pinned source', !r?.ok ? 'unknown' : `${r.registry}/${r.repo}` === line?.source ? 'pass' : 'fail', !r?.ok ? 'not looked up' : `${r.registry}/${r.repo}` === line?.source ? '' : 'the registry answer names a different repository');
  if (r?.ok) out.notEstablished.push(`A tag can be moved: ${r.ref} served ${r.digest} when it was looked up. The room is built from the digest, never the tag (VS109).`);
  out.notEstablished.push('OpenShell provides nothing that lists the packages inside the user\'s own image (UP119); what an image change closes is not listed here.');
  out.rows.push('UP74', 'UP82', 'UP84', 'UP119', 'UP149');
}

export async function main(argv, deps = {}) {
  const P = paths(deps.base);
  const opt = { offline: false, proposal: join(P.inbox, 'proposal.json'), inspector: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--offline') opt.offline = true;
    else if (argv[i] === '--proposal') opt.proposal = resolve(argv[++i]);
    else if (argv[i] === '--inspector-report') opt.inspector = resolve(argv[++i]);
    else if (argv[i] === '--image-tag') opt.imageTag = argv[++i];
    else { (deps.error || console.error)(`unknown argument: ${argv[i]}`); return 2; }
  }
  const print = deps.print || console.log;
  const parsed = parseProposals(existsSync(opt.proposal) ? readFileSync(opt.proposal, 'utf8') : null);
  if (!parsed.ok) { print(`The proposal file was rejected; nothing in it is acted on:\n  ${parsed.errors.join('\n  ')}`); return 3; }
  const manifest = readManifest(P.manifest);
  const knownBad = JSON.parse(readFileSync(P.knownBad, 'utf8'));
  // The Inspector's own request allow-list: the same hosts, GET only, OSV's one POST.
  const feeds = deps.feeds || makeFeeds({ allow: { requests: JSON.parse(readFileSync(join(ROOT, 'watch', 'commands.json'), 'utf8')).requests }, offline: opt.offline, cacheDir: join(P.base, 'cache'), fetchImpl: deps.fetch });
  const inspectorReport = opt.inspector ? JSON.parse(readFileSync(opt.inspector, 'utf8')) : null;
  // The Inspector's own registry lookup, through the same feeds (and so the same allow-list and log).
  const registry = deps.registry || (ref => lookupDigest(ref, feeds));
  let code = 0;
  for (const proposal of parsed.proposals) {
    const steps = readSteps(proposal.part, P.steps);
    const so = await secondOpinion({ proposal, manifest, steps, feeds, knownBad, inspectorReport, registry, imageTag: opt.imageTag ?? null, policyDir: P.policyDir, now: deps.now ? deps.now() : new Date() });
    guardedWrite(join(P.inbox, `${proposal.part}.second-opinion.json`), JSON.stringify(so, null, 1) + '\n');
    print(`${proposal.part} ${proposal.from} -> ${proposal.to}: ${so.verdict === 'pass' ? 'passes' : 'REJECTED'} (${so.checks.filter(c => c.answer !== 'pass').map(c => `${c.name}: ${c.answer}`).join('; ') || 'every check passed'}). Leaves open: ${so.leavesOpen.map(a => a.id).join(', ') || 'nothing listed'}.`);
    if (so.verdict !== 'pass') code = 1;
  }
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); });
}
