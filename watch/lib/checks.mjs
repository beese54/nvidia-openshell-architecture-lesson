// One check per register entry that a machine can check (where one is written). A check reads
// facts (watch/lib/facts.mjs) and feed answers, and returns one of four answers:
//   sound | weak | unknown | cannot-be-checked
// A check that throws, times out, is refused or lacks access is answered "unknown" by the
// wrapper in watch/lib/evaluate.mjs, never "sound". Entries of kind "person" and entries a
// machine cannot check answer "cannot-be-checked" there too.
//
// Each check: { family, serious: 1 (most) .. 4, docsOnly?, detail?, run(ctx, entry) }

import { assess, assessKernel, dockerBranch, cmp, SOURCES } from './versions.mjs';
import {
  Missing, out, result, toml, gatewayEnv, profileVars, driver, files, engine, engineInfo, metadata, globalSettings,
  listeners, isLoopback, installMethod, gatewayRunsAs, userGroups, policies, endpoints, findKey, openshellVersion,
  openshellInstalled, gatewayVersion, gatewayEnvKeys,
} from './facts.mjs';

export const REGISTER_VERSION = '0.1.12';
export const CHECKS = {};

const R = (answer, seen, extra = {}) => ({ answer, seen, ...extra });
export const weak = (seen, x) => R('weak', seen, x);
export const sound = (seen, x) => R('sound', seen, x);
const unknown = (seen, x) => R('unknown', seen, x);
// def is exported so that the author's local add-on (watch/lib/local.mjs) can register checks with it.
export const def = (ids, spec) => { for (const id of [].concat(ids)) CHECKS[id] = { ...spec }; };
const list = a => a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
const advText = a => `${a.id}${a.cve ? ` (${a.cve})` : ''}${a.severity ? `, ${a.severity}` : ''}${a.fixed ? `, fixed in ${a.fixed}` : ''}`;

// ---- shared: versions -------------------------------------------------------------------------

const assessed = (ctx, key, installed) => {
  ctx.assessments ||= {};
  ctx.assessments[key] ||= assess(key, installed, ctx.feeds);
  return ctx.assessments[key];
};
const openshellAssessment = ctx => assessed(ctx, 'openshell', openshellVersion(ctx));
const engineAssessment = (ctx, part) => {
  const v = engine(ctx)[part];
  if (!v) throw new Missing(`the engine did not report a ${part} version`);
  return assessed(ctx, part, v);
};
// The kernel version from uname inside the distribution, or, when the distribution was not
// started, from `wsl.exe --version` on the Windows side (it reports the WSL kernel).
const kernelRelease = ctx => {
  try { return out(ctx, 'uname').trim(); } catch (e) {
    const k = /Kernel[^:\n]*:\s*(\d+\.\d+\.\d+(?:\.\d+)?)/i.exec(result(ctx, 'wsl-version').out || '');
    if (k) return `${k[1]}-microsoft-standard-WSL2`;
    throw e;
  }
};
const kernelAssessment = ctx => { ctx.kernel ||= assessKernel(kernelRelease(ctx), ctx.feeds); return ctx.kernel; };
const sourcesLine = a => a.sources.map(s => `${s.name}: ${s.answered ? 'answered' : `did not answer (${s.why || 'no answer'})`}`).join('; ');
const needAnswered = (a, name) => {
  const s = a.sources.find(x => x.name.includes(name));
  if (!s?.answered) throw new Missing(`${a.part}: the ${name} did not answer${s?.why ? ` (${s.why})` : ''}`);
};

async function partVerdict(ctx, a, { fixHint }) {
  needAnswered(a, 'release list');
  if (a.sources.some(s => s.name.includes('repository advisories'))) needAnswered(a, 'repository advisories');
  const lines = [`Installed: ${a.installed}${a.installedDate ? ` (released ${a.installedDate})` : ''}. Newest: ${a.newest.version} (${a.newest.date})${a.newestOnLine && a.newestOnLine.version !== a.newest.version ? `; newest on the ${a.installed.split('.').slice(0, 2).join('.')} line: ${a.newestOnLine.version}` : ''}.`];
  if (a.inRange.length) lines.push(`In the stated range of ${a.inRange.length} advisor${a.inRange.length === 1 ? 'y' : 'ies'} by version number (not shown to be reachable here): ${a.inRange.map(advText).join('; ')}.`);
  if (a.outsideFirstUnknown.length) lines.push(`Outside the stated range of ${a.outsideFirstUnknown.map(x => x.id).join(', ')}, but each says its first affected release is unknown: not established either way.`);
  if (a.newestOnLine && a.newestOnLine.version !== a.newest.version && a.inRange.length) {
    lines.push(a.leftOpenByLinePatch.length ? `Moving to ${a.newestOnLine.version} (same line) would leave open: ${a.leftOpenByLinePatch.map(x => x.id).join(', ')}.` : `Moving to ${a.newestOnLine.version} (same line) closes ${a.inRange.length === 1 ? 'it' : `all ${a.inRange.length}`} by version number.`);
  }
  if (a.leftOpenByNewest.length) lines.push(`Even ${a.newest.version} stays inside the range of: ${a.leftOpenByNewest.map(x => x.id).join(', ')}.`);
  if (a.namedLater.length) lines.push(`Later release notes name ${a.namedLater.length} more CVE ids as fixed in bundled parts; whether ${a.installed} is affected by each is not established.`);
  if (a.library?.open?.length) {
    const lib = a.library;
    lines.push(`It pins ${lib.module} v${lib.pins[a.installed]}, inside the range of ${lib.open.map(advText).join('; ')} by version number. ${Object.entries(lib.pins).filter(([v]) => v !== a.installed).map(([v, p]) => `${v} pins v${p}${lib[`openAt_${v}`]?.length ? ' (still inside those ranges)' : ' (outside them)'}`).join('; ')}.`);
  }
  if (a.osvMissing?.length || a.osvOnly?.length) lines.push(`OSV, asked by version, ${a.osvMissing?.length ? `does not list ${a.osvMissing.join(', ')}` : 'lists all of them'}${a.osvOnly?.length ? `, and lists ${a.osvOnly.join(', ')} that the repository list does not match` : ''}.`);
  lines.push(`Sources: ${sourcesLine(a)}.`);
  const seen = lines.join(' ');
  const behind = a.behind || a.inRange.length || a.library?.open?.length;
  if (!behind) return sound(seen);
  const leaves = [];
  if (a.library?.open?.length && a.library.closedBy) leaves.push(`Only ${a.library.closedBy} or later also moves the pinned library outside those advisories${a.newestOnLine && a.newestOnLine.version !== a.library.closedBy ? `; ${a.newestOnLine.version} does not` : ''}.`);
  return weak(seen, { means: `${a.part} is behind${a.inRange.length ? ' with published fixes' : ''}. "In the stated range" compares version numbers; it does not show the flaw can be reached on this machine.`, fix: `${fixHint(a)}.${leaves.length ? ` ${leaves.join(' ')}` : ''}` });
}

def('WP23', { family: 'version', serious: 1, detail: 'curl -LsSf https://raw.githubusercontent.com/ai-openshell/openshell/main/install.sh | OPENSHELL_VERSION=<newest> sh   (Level 1: you run it, after a snapshot)',
  run: async ctx => partVerdict(ctx, await openshellAssessment(ctx), { fixHint: a => `Upgrade OpenShell to ${a.newest.version}, the newest patch; only that patch receives security fixes` }) });
def(['WP19', 'WP233'], { family: 'version', serious: 2, run: async ctx => {
  const a = await openshellAssessment(ctx); needAnswered(a, 'release list');
  const seen = `OpenShell ${a.installed} is installed; the newest release is ${a.newest.version} (${a.newest.date})${a.releasesBehind ? `, ${a.releasesBehind} release${a.releasesBehind === 1 ? '' : 's'} later` : ''}. Source: ${a.sources[0].name}.`;
  return a.behind ? weak(seen, { fix: `Treat "behind the newest patch" as a finding by itself: upgrade to ${a.newest.version}.` }) : sound(seen);
} });

// One OpenShell advisory, worded as VS100 and VS101 require.
function advisoryCheck(ghsa, { condition } = {}) {
  return { family: 'version', serious: 1, run: async ctx => {
    const a = await openshellAssessment(ctx); needAnswered(a, 'repository advisories');
    const hit = a.inRange.find(x => x.id === ghsa);
    const unk = a.outsideFirstUnknown.find(x => x.id === ghsa);
    const tail = ` Source: ${a.sources.find(s => s.name.includes('advisories')).name}.`;
    if (hit) {
      const textNote = hit.textSaysEarlierUnknown ? ' The advisory\'s own text confirms the flaw only for later builds and calls earlier releases "unknown".' : '';
      const seen = `OpenShell ${a.installed} is in the stated range of ${advText(hit)} by its version field.${textNote}${condition ? ` ${condition}` : ''}${tail}`;
      if (condition || hit.textSaysEarlierUnknown) return unknown(seen, { fix: `Upgrade to ${hit.fixed || a.newest.version} or later; that settles it either way.` });
      return weak(seen, { means: 'By version number this release is inside the advisory\'s range; whether the flaw can be reached on this machine is not established.', fix: `Upgrade to ${hit.fixed || a.newest.version} or later.` });
    }
    if (unk) return unknown(`OpenShell ${a.installed} is outside the stated range of ${advText(unk)}, but the advisory says its first affected release is unknown, so this release is not established either way.${tail}`, { fix: `Upgrade to ${unk.fixed || a.newest.version} or later; that settles it either way.` });
    const any = (await ctx.feeds.get(SOURCES.openshell.advisories)).json;
    if (!Array.isArray(any) || !any.some(x => x.ghsa_id === ghsa)) return unknown(`Advisory ${ghsa} was not in the answer of the OpenShell advisory list.${tail}`);
    return sound(`OpenShell ${a.installed} is outside the stated range of ${ghsa}, and the advisory does not say its first affected release is unknown.${tail}`);
  } };
}
def('WP24', advisoryCheck('GHSA-94c7-w546-2p4f', { condition: 'It applies only when the image\'s working directory is under a directory the workload can write; no sandbox image was read, so that condition is not known.' }));
def('WP25', advisoryCheck('GHSA-ph5m-9489-x9qm'));
def('WP26', advisoryCheck('GHSA-rh98-cmrc-mr4w'));

const belowRelease = (rel, what) => ({ family: 'version', serious: 2, run: ctx => {
  const v = openshellVersion(ctx);
  return cmp(v, rel) < 0
    ? weak(`OpenShell ${v} is older than ${rel}, the release that carries ${what}.`, { fix: `Upgrade to ${rel} or later (the newest patch is better).` })
    : sound(`OpenShell ${v} is ${rel} or later, which carries ${what}.`);
} });
def('WP27', belowRelease('0.1.9', 'the security fixes whose release notes name no advisory (0.1.7 to 0.1.9)'));
def('WP28', belowRelease('0.1.11', 'the updated built-in libraries (lru, rustls, webpki, russh, Tokio, zip, hickory-proto, rustix, zlib, SQLite, kube-client, curve25519-dalek)'));
def('WP30', { family: 'version', serious: 2, run: async ctx => {
  const v = openshellVersion(ctx);
  if (/-|dev/i.test(v)) return weak(`OpenShell ${v} is a pre-release or development build.`);
  const a = await openshellAssessment(ctx); needAnswered(a, 'release list');
  const rel = await ctx.feeds.get(SOURCES.openshell.releases);
  const stable = (rel.json || []).some(r => r.tag_name === `v${v}` && !r.prerelease && !r.draft);
  return stable ? sound(`OpenShell ${v} is a published stable release.`) : unknown(`OpenShell ${v} was not found among the published stable releases.`);
} });
def(['WP31', 'WP325'], { family: 'install', serious: 3, run: ctx => {
  const m = installMethod(ctx);
  return m === 'snap' ? weak('OpenShell is installed as a snap, which follows a channel and cannot be pinned to a release.', { fix: 'Use the deb package with OPENSHELL_VERSION.' })
    : sound('OpenShell is installed from the deb package, and no snap is present: this entry does not apply here.', { applies: false });
} });

def('WP49', { family: 'version', serious: 1, detail: 'Update the engine with the same method it was installed with (this machine: a binary install under /opt/docker-openshell; not a package).',
  run: async ctx => partVerdict(ctx, await engineAssessment(ctx, 'docker'), { fixHint: a => `Update Docker Engine to ${a.newest.version}` }) });
def('WP50', { family: 'version', serious: 1, run: async ctx => partVerdict(ctx, await engineAssessment(ctx, 'containerd'), { fixHint: a => `Update containerd to ${a.newestOnLine?.version || a.newest.version}${a.newestOnLine && a.newestOnLine.version !== a.newest.version ? ` (newest on its line) or ${a.newest.version}` : ''}` }) });
def('WP51', { family: 'version', serious: 1, run: async ctx => partVerdict(ctx, await engineAssessment(ctx, 'runc'), { fixHint: a => `Update runc to ${a.newest.version}` }) });
def('WP328', { family: 'version', serious: 2, run: async ctx => {
  const a = await engineAssessment(ctx, 'runc');
  const lib = a.library;
  if (!lib || !lib.sources.every(s => s.answered) || lib.pins[a.installed] === undefined) throw new Missing('runc\'s pinned library could not be read from its go.mod or the moby/sys advisory list');
  if (lib.pins[a.installed] === null) return unknown(`runc ${a.installed}'s go.mod does not name ${lib.module}.`);
  const seen = `runc ${a.installed} pins ${lib.module} v${lib.pins[a.installed]}. ${lib.open.length ? `By version number that is inside ${list(lib.open.map(advText))}.` : 'That version is outside every moby/sys advisory.'} ${Object.entries(lib.pins).filter(([v]) => v !== a.installed).map(([v, p]) => `runc ${v} pins v${p}`).join('; ')}. Reachability through runc is not established.`;
  if (!lib.open.length) return sound(seen);
  const lineV = a.newestOnLine?.version;
  return weak(seen, { means: `Library advisories are open by version number.${lineV && lib[`openAt_${lineV}`]?.length ? ` Moving to runc ${lineV} does NOT close them.` : ''}`, fix: lib.closedBy ? `Update runc to ${lib.closedBy} or later, the first release here that pins a fixed library.` : 'No released runc pins a fixed library yet; watch for one.' });
} });
def('WP327', { family: 'version', serious: 2, run: async ctx => {
  const a = await engineAssessment(ctx, 'docker'); needAnswered(a, 'release list');
  if (!a.namedLater.length) return sound(`No release after Docker Engine ${a.installed} names a CVE id beyond its own advisories.`);
  return weak(`Release notes after Docker Engine ${a.installed} (up to ${a.newest.version}) name ${a.namedLater.length} CVE ids as fixed in bundled parts (BuildKit, Go, containerd and others), beyond the ${a.inRange.length} engine advisories. Named as fixed is not the same as "${a.installed} is affected by each": not established.`, { fix: `Update Docker Engine to ${a.newest.version}.` });
} });
def('WP53', { family: 'version', serious: 2, run: async ctx => {
  const v = engine(ctx).docker;
  const b = await dockerBranch(v, ctx.feeds);
  if (!b.answered) throw new Missing(`Moby's branch table did not answer (${b.why})`);
  if (!b.state) return unknown(`Moby's branch table has no row for ${b.branch}.`);
  const seen = `Docker Engine ${v} is on ${b.branch}, which Moby's branch table marks "${b.state}".`;
  return /^maintained$/i.test(b.state) ? sound(seen) : weak(seen, { fix: 'Move to a maintained branch.' });
} });
def(['WP22', 'WP52', 'WP42'], { family: 'version', serious: 2, detail: 'wsl --update   (run in Windows; it updates WSL and its kernel; add --pre-release only if you accept pre-release builds)',
  run: async (ctx, entry) => {
    const k = await kernelAssessment(ctx);
    if (!k.sources[0].answered) throw new Missing('the WSL kernel release list did not answer');
    if (entry.id === 'WP42' && !['docker', 'podman', 'kubernetes'].includes(driver(ctx))) {
      return sound(`The gateway's driver is "${driver(ctx)}", not one that shares the host kernel: this entry does not apply here.`, { applies: false });
    }
    const parts = [`Kernel ${k.installed}${k.isWsl ? ' (the WSL 2 kernel)' : ''}.`];
    if (k.newestOnLine) parts.push(`Newest WSL kernel tag on the same series: ${k.newestOnLine.version} (${k.newestOnLine.date})${k.tagsBehind ? `, ${k.tagsBehind} tag${k.tagsBehind === 1 ? '' : 's'} later` : ''}${k.newestShippedIn ? `, shipped in WSL ${k.newestShippedIn.version}${k.newestShippedIn.prerelease ? ' (a pre-release)' : ''}` : ''}.`);
    if (k.stableWsl) parts.push(`The newest stable WSL (${k.stableWsl.version}) ships kernel ${k.stableWsl.kernel || 'not stated'}.`);
    if (k.upstream) parts.push(`Upstream ${k.upstream.moniker} ${k.upstream.version} (${k.upstream.date})${k.upstream.eol ? ', end of life' : ''}.`);
    parts.push('Which security fixes lie in between is not known: no list of them exists for WSL kernels (VS36), which is not the same as "none".');
    parts.push(`Sources: ${sourcesLine(k)}.`);
    if (entry.id === 'WP42') parts.unshift('The sandbox boundary here is a container, so every sandbox shares this kernel.');
    if (k.behind === null) return unknown(parts.join(' '));
    return k.behind || entry.id === 'WP42' ? weak(parts.join(' '), { means: entry.id === 'WP42' ? 'A kernel flaw reachable from inside a sandbox reaches the host; how current the kernel is matters more here.' : 'The kernel is behind the newest tag; the stable channel may not offer it yet.' }) : sound(parts.join(' '));
  } });
def('WP56', { family: 'host', serious: 3, run: ctx => {
  const r = out(ctx, 'uname').trim();
  return /microsoft/i.test(r) ? weak(`The kernel is "${r}": OpenShell runs under WSL 2, which OpenShell lists as experimental.`) : sound(`The kernel is "${r}": not WSL.`);
} });
def('WP57', { family: 'host', serious: 3, run: ctx => {
  const lsm = out(ctx, 'lsm').trim();
  return /\blandlock\b/.test(lsm) ? sound(`Active security modules: ${lsm}. Landlock is among them.`) : weak(`Active security modules: ${lsm || '(none listed)'}. Landlock is not among them.`);
} });

// ---- the Inspector's own sources (the "how" of the register's supply-stage checks) ------------

const sourceCheck = (pick, what) => ({ family: 'inspector', serious: 4, run: async ctx => {
  const a = await pick(ctx);
  const s = a.sources.filter(x => what.test(x.name));
  if (!s.length || !s.every(x => x.answered)) throw new Missing(`${s.map(x => x.name).join(', ') || what} did not answer in this run`);
  return sound(`This run asked ${s.map(x => x.name).join(', ')} directly, and ${s.length === 1 ? 'it' : 'each'} answered.`);
} });
def('WP18', sourceCheck(openshellAssessment, /OpenShell repository advisories/));
def(['WP20', 'WP326'], { family: 'inspector', serious: 4, run: async ctx => {
  const parts = await Promise.all([openshellAssessment(ctx), engineAssessment(ctx, 'docker'), engineAssessment(ctx, 'containerd'), engineAssessment(ctx, 'runc')]);
  const own = parts.flatMap(a => a.sources.filter(s => /repository advisories/.test(s.name)));
  if (!own.every(s => s.answered)) throw new Missing(`not every project's own advisory list answered: ${own.filter(s => !s.answered).map(s => s.name).join(', ')}`);
  const gaps = parts.filter(a => a.osvMissing?.length).map(a => `${a.part}: OSV, asked by version, misses ${a.osvMissing.length} of ${a.inRange.length}`);
  return sound(`Each project's own advisory list answered (${own.map(s => s.name).join(', ')}); OSV was asked as a second source where it can be asked by version. ${gaps.length ? `Gaps seen in the second source: ${gaps.join('; ')}.` : ''}`.trim());
} });
def('WP39', { family: 'inspector', serious: 4, run: async ctx => {
  const r = await engineAssessment(ctx, 'runc');
  const k = await kernelAssessment(ctx);
  const s = [r.sources.find(x => /release list/.test(x.name)), ...k.sources.filter(x => /WSL/.test(x.name))];
  if (!s.every(x => x?.answered)) throw new Missing('runc\'s or WSL\'s own release list did not answer');
  return sound(`Support for runc and WSL was read from their own release lists (${s.map(x => x.name).join(', ')}), not from endoflife.date.`);
} });
def('WP36', { family: 'inspector', serious: 4, run: ctx => {
  const sent = ctx.feeds.log.filter(l => l.from === 'network');
  return sound(ctx.offline ? 'This run was offline: it read a saved copy of the feeds and sent nothing.' : `This run sent ${sent.length} requests, each carrying only a public product name or version (listed under "Requests made"); no package list, account or machine detail.`);
} });
def('WP37', { family: 'inspector', serious: 4, run: ctx => {
  const failed = ctx.feeds.log.filter(l => l.error || (l.status && l.status >= 400));
  return sound(failed.length ? `${failed.length} feed request${failed.length === 1 ? '' : 's'} failed in this run; every check that needed ${failed.length === 1 ? 'it' : 'them'} answered "unknown".` : 'No feed request failed in this run. A failed request gives "unknown", never "sound" (unit-tested).');
} });
def(['WP33', 'WP34'], { family: 'inspector', serious: 4, run: () => sound('The Inspector uses no third-party scanner or scanner database: it is plain scripts in this repository, and each report records their fingerprint.') });
def('WP35', { family: 'inspector', serious: 4, run: () => sound('No scanner output is kept, and every report is searched for secret-like strings before it is written; a report that trips the search is not written.') });
def('WP95', { family: 'inspector', serious: 4, run: ctx => { toml(ctx); gatewayEnv(ctx); return sound('The Inspector reads the gateway\'s settings files directly, not the preflight result.'); } });
def('WP315', { family: 'inspector', serious: 4, run: ctx => { globalSettings(ctx); return sound('The gateway\'s runtime settings were read from the gateway itself (openshell settings get --global), as well as its files.'); } });
def('WP316', { family: 'inspector', serious: 4, run: ctx => { const p = policies(ctx); return sound(`The Inspector reads each sandbox's full effective policy (--full), including provider rules. ${p.length ? `${p.length} read.` : 'None to read in this run.'}`); } });

// ---- install, gateway, sign-in ------------------------------------------------------------------

const sameVersion = ctx => cmp(openshellVersion(ctx), REGISTER_VERSION) === 0;

// A setting with a documented default. An explicit value is judged as it stands; an unset value
// relies on the default, which the register documents for 0.1.12 only. On another release the
// answer is "unknown" (WP317's fix).
export function setting({ key, where = 'toml', env, risky, def: dflt, dfltRisky, about, serious = 3, condition }) {
  return { family: 'setting', serious, run: ctx => {
    if (condition) { const c = condition(ctx); if (c) return c; }
    let found = null;
    if (env) {
      const e = gatewayEnv(ctx)[env] ?? profileVars(ctx)[env];
      if (e !== undefined && e !== '') found = { where: env, value: e };
    }
    if (!found && where === 'toml') { const h = findKey(toml(ctx), key)[0]; if (h) found = { where: `gateway.toml ${h.path}`, value: h.value }; }
    if (!found && where === 'global') { const v = globalSettings(ctx)[key]; if (v !== undefined && v !== '<unset>') found = { where: `global setting ${key}`, value: v }; }
    if (found) {
      const bad = risky(found.value);
      return (bad ? weak : sound)(`${found.where} is set to ${JSON.stringify(found.value)}${about ? ` (${about})` : ''}.`);
    }
    const v = openshellVersion(ctx);
    const said = `${key} is not set${where === 'global' ? ' in the gateway\'s runtime settings' : ' in gateway.toml or gateway.env'}`;
    if (dflt === undefined) return unknown(`${said}; the register does not state its default.`);
    if (cmp(v, REGISTER_VERSION) !== 0) return unknown(`${said}. The register documents the default as ${JSON.stringify(dflt)} for OpenShell ${REGISTER_VERSION}${dfltRisky ? ' (the weak value)' : ''}; the default of the installed ${v} is not established.`, { fix: `Set ${key} explicitly, or upgrade to ${REGISTER_VERSION} where the default is documented.` });
    return (dfltRisky ? weak : sound)(`${said}, so the documented default ${JSON.stringify(dflt)} applies.`);
  } };
}
export const truthy = v => v === true || /^(true|1|yes|on)$/i.test(String(v));
const falsy = v => v === false || /^(false|0|no|off)$/i.test(String(v));

def('WP8', setting({ key: 'image_pull_policy', risky: v => /^(always|newer)$/i.test(v) }));
def('WP45', setting({ key: 'supervisor_network_mode', risky: v => !/^bridge$/i.test(v), def: 'host', dfltRisky: true }));
def('WP63', setting({ key: 'enable_loopback_service_http', risky: truthy, def: true, dfltRisky: true }));
def('WP82', setting({ key: 'operator_enabled', risky: truthy, def: false, serious: 2 }));
def('WP85', setting({ key: 'enable_secret_reveal', risky: truthy, def: false, serious: 2 }));
def('WP94', setting({ key: 'allow_unauthenticated_users', risky: truthy, def: false, serious: 1 }));
def('WP101', setting({ key: 'ttl_secs', risky: v => Number(v) <= 0, def: '(omitted: tokens never expire)', dfltRisky: true, serious: 2 }));
def('WP102', setting({ key: 'ssh_session_ttl_secs', risky: v => Number(v) <= 0, def: 86400 }));
def('WP121', setting({ key: 'allow_driver_config', risky: truthy, def: false, serious: 2 }));
def('WP122', setting({ key: 'enable_bind_mounts', risky: truthy, def: false, serious: 2 }));
def('WP123', { family: 'setting', serious: 2, run: ctx => {
  const h = findKey(toml(ctx), 'resource_admission')[0];
  if (h) { const en = typeof h.value === 'object' ? h.value.enabled : h.value; return falsy(en) ? weak(`gateway.toml ${h.path} turns resource admission off.`) : sound(`gateway.toml ${h.path} keeps resource admission on.`); }
  return setting({ key: 'resource_admission', risky: falsy, def: 'enabled' }).run(ctx);
} });
def('WP139', setting({ key: 'policy_validation_failure_mode', risky: v => /retain_last_valid/i.test(v), def: 'fail_closed' }));
def('WP164', setting({ key: 'proxy_connect_by_hostname', risky: truthy, def: false }));
def('WP236', setting({ key: 'enable_sandbox_updates', risky: truthy, def: false }));
def('WP292', setting({ key: 'capture_exec_command', risky: falsy, def: false, dfltRisky: true, serious: 3, about: 'off means exec arguments are not recorded' }));
def('WP293', setting({ key: 'capture_exec_command', risky: truthy, def: false, about: 'on means exec arguments, which can hold secrets, are recorded' }));
def('WP294', setting({ key: 'capture_setting_values', risky: falsy, def: false, dfltRisky: true }));
def('WP303', setting({ key: 'OPENSHELL_TELEMETRY_ENABLED', where: 'env', env: 'OPENSHELL_TELEMETRY_ENABLED', risky: v => !falsy(v), def: true, dfltRisky: true }));
def(['WP206', 'WP203'], setting({ key: 'agent_policy_proposals_enabled', where: 'global', risky: truthy, def: false, serious: 2 }));
def('WP348', setting({ key: 'agent_policy_proposals_enabled', where: 'global', risky: truthy, def: false, about: 'the entry applies only with the advisor on' }));
def(['WP211', 'WP212'], setting({ key: 'proposal_approval_mode', where: 'global', risky: v => /auto/i.test(v), def: 'manual', serious: 2 }));
def('WP282', setting({ key: 'ocsf_json_enabled', where: 'global', risky: v => !truthy(v), def: false, dfltRisky: true }));

def(['WP98', 'WP99'], { family: 'host', serious: 1, run: (ctx, entry) => {
  const m = metadata(ctx);
  const port = Number((/:(\d+)/.exec(m.gateway_endpoint) || [])[1] || 17670);
  const l = listeners(ctx).filter(x => x.port === port || x.port === 8080);
  if (!l.length) return unknown(`Nothing was seen listening on port ${port} or 8080.`);
  const wide = l.filter(x => !isLoopback(x.addr));
  const mtls = m.auth_mode === 'mtls';
  if (entry.id === 'WP99' && wide.length && !mtls) return weak(`The gateway port listens on ${wide.map(x => `${x.addr}:${x.port}`).join(', ')} and asks for no client certificate.`);
  if (entry.id === 'WP98' && wide.length) return weak(`The gateway port listens beyond this machine: ${wide.map(x => `${x.addr}:${x.port}`).join(', ')}.`);
  return sound(`The gateway listens on ${l.map(x => `${x.addr}:${x.port}`).join(', ')} only (loopback)${mtls ? ', and asks for a client certificate (mTLS)' : ''}.`);
} });
def('WP301', { family: 'host', serious: 2, run: ctx => {
  const l = listeners(ctx).filter(x => x.port === 9090);
  if (!l.length) return sound('Nothing listens on the metrics port 9090.');
  const wide = l.filter(x => !isLoopback(x.addr));
  return wide.length ? weak(`The metrics port listens beyond loopback: ${wide.map(x => `${x.addr}:${x.port}`).join(', ')}.`) : sound('The metrics port 9090 listens on loopback only.');
} });
def('WP245', { family: 'host', serious: 3, run: ctx => {
  const c = openshellVersion(ctx); const g = gatewayVersion(ctx);
  return cmp(c, g) === 0 ? sound(`The CLI (${c}) and the gateway (${g}) are the same release.`) : weak(`The CLI is ${c} and the gateway reports ${g}.`, { fix: 'Move both to the same release.' });
} });
def('WP353', { family: 'host', serious: 3, run: ctx => {
  const pkg = (/^openshell (\S+)/m.exec(out(ctx, 'openshell-pkg')) || [])[1];
  if (!pkg) throw new Missing('the installed package version could not be read');
  const g = gatewayVersion(ctx);
  return pkg.startsWith(g) ? sound(`The running gateway reports ${g}, matching the installed package ${pkg}.`) : weak(`The installed package is ${pkg}, but the running gateway reports ${g}: it was not restarted after an upgrade.`, { fix: 'Restart the gateway (systemctl --user restart openshell-gateway) and read its version again.' });
} });
def('WP317', { family: 'inspector', serious: 3, run: ctx => {
  const v = openshellVersion(ctx);
  return cmp(v, REGISTER_VERSION) === 0 ? sound(`The register describes OpenShell ${REGISTER_VERSION}, the installed release.`) : weak(`The register describes OpenShell ${REGISTER_VERSION}; this machine runs ${v}. Every finding that rests on a documented default is answered "unknown" for that reason.`, { fix: `Upgrade to ${REGISTER_VERSION}, or read each "unknown" as unchecked.` });
} });
def('WP17', { family: 'setting', serious: 2, run: ctx => {
  const d = driver(ctx);
  return ['docker', 'podman', 'kubernetes', 'vm'].includes(d) ? sound(`The gateway uses the shipped "${d}" driver, not an extension driver.`) : weak(`The gateway uses "${d}", which is not one of the shipped drivers.`);
} });
def('WP32', { family: 'setting', serious: 3, run: ctx => {
  const d = driver(ctx); const e = engine(ctx);
  const exp = [];
  if (d === 'vm') exp.push('the VM driver');
  if (/desktop/i.test(e.platform)) exp.push('WSL 2 with Docker Desktop');
  for (const k of ['warm_pool', 'warm_pool_size', 'shared_supervisor', 'supervisor_topology', 'application_listener']) if (findKey(toml(ctx), k).length) exp.push(k);
  return exp.length ? weak(`Experimental parts in use: ${list(exp)}.`) : sound(`None of the listed experimental parts is configured: driver "${d}", engine "${e.platform}".`);
} });
def('WP71', { family: 'host', serious: 2, run: ctx => {
  const h = findKey(toml(ctx), 'app_armor_profile')[0];
  if (h && /unconfined/i.test(h.value)) return weak(`gateway.toml ${h.path} is "Unconfined": workload containers get no AppArmor profile.`);
  const sec = (engineInfo(ctx).SecurityOptions || []).join(', ');
  if (!/apparmor/i.test(sec)) return weak(`app_armor_profile is not set, but the engine reports no AppArmor support (security options: ${sec || 'none'}), so workload containers run with no AppArmor profile at all.`, { means: 'One of the layers the docs list is absent here; seccomp, Landlock and dropped capabilities remain.', fix: 'Nothing to set in OpenShell; AppArmor is not available in this WSL kernel. Do not count on it.' });
  return sound(`app_armor_profile is not set and the engine supports AppArmor (${sec}): its default profile applies.`);
} });
def('WP72', { family: 'host', serious: 2, run: ctx => {
  const sec = (engineInfo(ctx).SecurityOptions || []).join(', ');
  return /userns/i.test(sec) ? sound(`The engine remaps user ids (security options: ${sec}).`) : weak(`The engine does not remap user ids (security options: ${sec || 'none'}): a workload uid such as 1000 may be the same number as your own account's.`, { fix: 'Rootless Podman, or a workload uid that matches no host account.' });
} });

// ---- files and accounts -------------------------------------------------------------------------

const groupOrOther = mode => /[1-7]/.test(mode.slice(1));
const fileAt = (ctx, rel) => files(ctx)[`~/${rel}`];
const modeLine = f => `${f.path} (mode ${f.mode}, owner ${f.user})`;

def('WP48', { family: 'host', serious: 2, run: ctx => {
  const st = out(ctx, 'socket-stat').trim().split(/\s+/);
  const [mode, owner, group] = st;
  if (/[2367]/.test(mode.slice(2))) return weak(`The engine socket ${ctx.meta.socket} has mode ${mode}: every account on the machine can use it.`);
  const g = out(ctx, 'docker-group').trim();
  const members = group === 'docker' ? (g.split(':')[3] || '').split(',').filter(Boolean) : null;
  if (members === null) return unknown(`The engine socket is owned by ${owner}:${group}, mode ${mode}; the members of "${group}" were not read.`);
  const others = members.filter(m => m !== 'root');
  const seen = `The engine socket ${ctx.meta.socket} is ${owner}:${group}, mode ${mode}; members of "${group}": ${members.join(', ') || 'none'}.`;
  return others.length ? weak(seen, { means: 'Every program that runs as one of these accounts can drive the engine, which amounts to full control of this Linux system.' }) : sound(seen);
} });
def('WP312', { family: 'inspector', serious: 3, run: ctx => {
  const g = userGroups(ctx);
  const sockGroup = out(ctx, 'socket-stat').trim().split(/\s+/)[2];
  return g.includes(sockGroup) ? weak(`The account the Inspector runs as is in "${sockGroup}", so the engine socket it reads through would also accept any other command.`, { fix: 'Read the engine through a filter that allows only GET, or from a helper that writes the facts to a file.' }) : sound(`The Inspector's account is not in the socket's group "${sockGroup}".`);
} });
def('WP59', { family: 'host', serious: 2, run: ctx => {
  const p = out(ctx, 'gateway-process').trim();
  if (!p) return unknown('No running gateway process was seen.');
  const user = p.split(/\s+/)[0];
  return user === '<you>' ? weak('The gateway runs under your own account, the one every other program you run uses.', { fix: 'A dedicated account for the gateway and the CLI.' }) : sound(`The gateway runs under its own account (${user}).`);
} });
def('WP60', { family: 'host', serious: 2, run: ctx => {
  const f = files(ctx);
  const dir = f['~/.config/openshell/gateway.d'];
  const parent = f['~/.config/openshell'];
  if (!parent) return unknown('The OpenShell settings folder was not seen.');
  if (!dir) return groupOrOther(parent.mode) ? weak(`There is no gateway.d folder, but its parent ${modeLine(parent)} can be written by others, who could create one.`) : sound(`There is no gateway.d drop-in folder, and the folder that would hold it is owner-only (${modeLine(parent)}).`);
  const inside = Object.values(f).filter(x => x.path.startsWith('~/.config/openshell/gateway.d/'));
  return groupOrOther(dir.mode) ? weak(`The drop-in folder ${modeLine(dir)} can be written by others.`) : (inside.length ? weak(`The drop-in folder holds ${inside.length} file${inside.length === 1 ? '' : 's'} that override gateway.toml: ${inside.map(x => x.path).join(', ')}.`, { fix: 'Compare each with the manifest; remove what you did not put there.' }) : sound(`The drop-in folder ${modeLine(dir)} is owner-only and empty.`));
} });
def('WP61', { family: 'host', serious: 2, run: ctx => {
  const f = Object.values(files(ctx));
  const kek = f.find(x => /\/credentials\/key-encryption-key\.bin$/.test(x.path));
  const db = f.find(x => /\/gateway\/openshell\.db$/.test(x.path));
  if (!kek) return db ? sound('No key-encryption key file was found beside the credential database.') : unknown('Neither the credential database nor its key file was found where the package keeps them.');
  const loose = [kek, db].filter(Boolean).filter(x => groupOrOther(x.mode));
  return weak(`The key that unwraps stored credentials is a file on the same machine as the encrypted database: ${modeLine(kek)}${db ? ` beside ${modeLine(db)}` : ''}.${loose.length ? ` Not owner-only: ${loose.map(x => x.path).join(', ')}.` : ' Both are owner-only.'} Where backups go was not seen.`, { fix: 'Load the key from a secret store, or use the vault driver; encrypt backups.' });
} });
def('WP62', { family: 'host', serious: 2, run: ctx => {
  const f = Object.values(files(ctx));
  const tls = f.find(x => /\.local\/state\/openshell\/tls$/.test(x.path));
  const jwt = f.filter(x => /\/tls\/jwt(\/|$)/.test(x.path));
  if (!tls || !jwt.length) return unknown('The gateway\'s TLS and JWT folder was not found where the package keeps it.');
  const loose = [tls, ...jwt].filter(x => groupOrOther(x.mode));
  return loose.length ? weak(`Readable by others: ${loose.map(modeLine).join('; ')}.`) : sound(`The signing-key folder and files are owner-only: ${[tls, ...jwt].map(x => `${x.path} ${x.mode}`).join(', ')}.`);
} });
def('WP81', { family: 'host', serious: 2, run: ctx => {
  const ca = Object.values(files(ctx)).find(x => /\/tls\/ca\.key$/.test(x.path));
  if (!ca) return sound('No client-CA private key file was found in the gateway\'s TLS folder.');
  return weak(`The private key of the CA that signs client certificates is a file: ${modeLine(ca)}. Anyone with your account can issue a working client certificate with it.`, { fix: 'Keep operator_enabled off; keep the state folder to one dedicated account.' });
} });
def('WP89', { family: 'host', serious: 2, run: ctx => {
  const tok = Object.values(files(ctx)).filter(x => /(oidc_token\.json|edge_token)$/.test(x.path));
  if (!tok.length) return sound('No sign-in token files (oidc_token.json, edge_token) exist; this gateway signs in with a client certificate.');
  return weak(`Sign-in token files present: ${tok.map(modeLine).join('; ')}.`);
} });
def(['WP103', 'WP112', 'WP354'], { family: 'host', serious: 2, run: (ctx, entry) => {
  const name = { WP103: 'OPENSHELL_SSH_REQUIRE_HOST_KEY', WP112: 'OPENSHELL_SANDBOX_POLICY', WP354: 'OPENSHELL_ACK_BREAKING_UPGRADE' }[entry.id];
  const v = { ...profileVars(ctx), ...gatewayEnv(ctx) }[name];
  const bad = entry.id === 'WP103' ? v !== undefined && falsy(v) : v !== undefined;
  return bad ? weak(`${name} is set in a shell profile or gateway.env.`, { fix: `Remove ${name}.` }) : sound(`${name} is not set in ~/.bashrc, ~/.profile, ~/.bash_profile, ~/.zshrc or gateway.env. (A variable set by hand in an open terminal cannot be seen.)`);
} });
def('WP76', { family: 'setting', serious: 3, run: ctx => {
  const oidc = findKey(toml(ctx), 'oidc').length || gatewayEnvKeys(ctx).some(k => /OIDC/.test(k));
  return oidc ? unknown('OIDC sign-in is configured; its role names were not read by this check.') : weak('No OIDC roles are configured: on this local gateway every signed-in user is a Platform Admin.', { fix: 'Fine for one person; for more than one, use OIDC with roles.' });
} });
def('WP311', { family: 'inspector', serious: 3, run: ctx => {
  const m = metadata(ctx);
  return m.is_remote === false && m.auth_mode === 'mtls' ? weak('The Inspector reads gateway settings with your own client certificate; on a local gateway that is a Platform Admin sign-in, and no read-only role exists.', { fix: 'It reads files directly where it can; it calls only read commands (watch/commands.json).' }) : unknown(`The gateway is ${m.is_remote ? 'remote' : 'local'} with sign-in "${m.auth_mode}"; the role the Inspector gets was not read.`);
} });
def(['WP229', 'WP230', 'WP231', 'WP232'], { family: 'setting', serious: 3, run: ctx => {
  const t = toml(ctx);
  const hits = ['interceptor', 'interceptors'].flatMap(k => findKey(t, k));
  if (!hits.length) return sound('No gateway interceptor is configured: this entry does not apply here.', { applies: false });
  return unknown(`An interceptor is configured (${hits.map(h => h.path).join(', ')}); its binding, failure mode and transport were not read by this check.`);
} });
def('WP335', { family: 'setting', serious: 3, run: ctx => {
  const hits = findKey(toml(ctx), 'grants').concat(findKey(toml(ctx), 'grants_file'));
  return hits.length ? unknown(`A grants file is configured (${hits[0].path}); discovery certificates may be in use.`) : sound('No grants file is configured, so discovery-only certificates are not in use: this entry does not apply here.', { applies: false });
} });
def(['WP86', 'WP87', 'WP88', 'WP333', 'WP334'], { family: 'setting', serious: 3, run: ctx => {
  const oidc = findKey(toml(ctx), 'oidc').length || gatewayEnvKeys(ctx).some(k => /OIDC/.test(k));
  return oidc ? unknown('OIDC sign-in is configured; this check does not read its keys yet.') : sound('OIDC sign-in is not configured (no oidc section, no OIDC variable): this entry does not apply here.', { applies: false });
} });

// ---- export and records ---------------------------------------------------------------------------

const exportState = ctx => {
  const t = toml(ctx);
  const otlp = findKey(t, 'otlp').length > 0;
  const ocsfLog = findKey(t, 'ocsf_log').length > 0;
  const json = truthy(globalSettings(ctx).ocsf_json_enabled);
  return { otlp, ocsfLog, json, any: otlp || ocsfLog };
};
def(['WP271', 'WP273', 'WP277'], { family: 'setting', serious: 2, run: ctx => {
  const e = exportState(ctx);
  return e.any ? sound(`Export is configured (${[e.otlp && 'OTLP', e.ocsfLog && 'the gateway\'s JSONL file'].filter(Boolean).join(', ')}).`) : weak('No export is configured: no OTLP section and no gateway log file in gateway.toml. The only record is the gateway\'s in-memory buffer and files inside each sandbox, which are lost when it goes.', { fix: 'Configure export to a collector the agent and you cannot change, on day one.' });
} });
def('WP281', { family: 'setting', serious: 3, run: ctx => {
  const e = exportState(ctx);
  const on = [e.json && 'the full JSON record', e.ocsfLog && 'the gateway JSONL file', e.otlp && 'OTLP export'].filter(Boolean);
  return on.length === 3 ? sound('All three records are on.') : weak(`On: ${on.length ? list(on) : 'none'}. Off or not set: ${list(['the full JSON record', 'the gateway JSONL file', 'OTLP export'].filter(x => !on.includes(x)))}.`, { fix: 'Turn on all three.' });
} });
def(['WP308', 'WP360'], { family: 'setting', serious: 3, run: ctx => {
  const e = exportState(ctx);
  return e.otlp ? unknown('OTLP export is configured; the collector\'s side was not read.') : sound('OTLP export is not configured: this entry does not apply here (see WP271 for the record that is missing instead).', { applies: false });
} });

// ---- conditions that decide whether an entry applies at all --------------------------------------

function onlyFor(kind, test, why) {
  return { family: 'applies', serious: 3, docsOnly: ['kubernetes', 'podman', 'vm', 'macos', 'mxc'].includes(kind), run: ctx => {
    const here = test(ctx);
    if (here === true) return unknown(`This setup uses ${why}; the check for it is written from the docs and was not run on such a system.`);
    return sound(`This setup does not use ${why} (${here}): this entry does not apply here.`, { applies: false });
  } };
}
const driverIs = name => ctx => (driver(ctx) === name ? true : `the gateway's driver is "${driver(ctx)}"`);
def(['WP16', 'WP54', 'WP64', 'WP65', 'WP66', 'WP67', 'WP68', 'WP69', 'WP70', 'WP75', 'WP105', 'WP234', 'WP251', 'WP275', 'WP329', 'WP330', 'WP331', 'WP342'], onlyFor('kubernetes', driverIs('kubernetes'), 'Kubernetes'));
def(['WP46', 'WP55'], onlyFor('podman', driverIs('podman'), 'Podman'));
def(['WP43', 'WP44', 'WP124', 'WP142'], onlyFor('vm', driverIs('vm'), 'the microVM driver'));
def('WP74', onlyFor('macos', ctx => (/microsoft|linux/i.test(out(ctx, 'uname')) ? `the host is Linux under WSL 2, kernel ${out(ctx, 'uname').trim()}` : true), 'macOS'));
def('WP73', onlyFor('mxc', driverIs('mxc'), 'the native Windows (MXC) driver'));
def(['WP47', 'WP97', 'WP242'], onlyFor('compose', ctx => (gatewayRunsAs(ctx) === 'systemd-user-unit' ? 'the gateway runs as the packaged systemd user service, not a container' : true), 'the Docker Compose or container gateway'));

// ---- fixed behaviour: present wherever OpenShell runs ---------------------------------------------

export const fixed = (why, cond) => ({ family: 'fixed', serious: 4, run: ctx => {
  if (!openshellInstalled(ctx)) return sound('OpenShell is not installed here.', { applies: false });
  if (cond) { const c = cond(ctx); if (c !== true) return sound(`This entry does not apply here: ${c}.`, { applies: false }); }
  return weak(`Built into OpenShell: ${why} No setting changes it.`);
} });
def('WP135', fixed('some socket families (AF_UNIX, AF_NETLINK) stay open inside a sandbox.'));
def('WP146', fixed('the supervisor-to-sandbox channel has no client certificate.'));
def('WP194', fixed('MCP responses are not inspected.'));
def(['WP198', 'WP199'], fixed('MCP request checks are limited as the register states.'));
def('WP201', fixed('what comes back from an allowed endpoint is not inspected.'));
def('WP210', fixed('the in-sandbox proposal guide is readable by the agent.'));
def('WP218', fixed('a reject reason is shown to the agent.'));
def('WP283', fixed('policy generation numbers are not a record of who changed what.'));
def('WP288', fixed('a container\'s own output can contain lines that look like OpenShell\'s.'));
def('WP359', fixed('sign-in success events are not recorded as the register states.'));
def('WP274', fixed('supervisor log files sit on a small tmpfs that is lost with the container.', ctx => (['docker', 'podman'].includes(driver(ctx)) ? true : `the driver is "${driver(ctx)}"`)));
def('WP270', fixed('with one machine there is no small first group to try a patch on.'));

// ---- policies -----------------------------------------------------------------------------------------

// pred(policy, endpoints) -> list of offending descriptions
function policyCheck(pred, { serious = 2, what } = {}) {
  return { family: 'policy', serious, run: ctx => {
    const ps = policies(ctx);
    if (!ps.length) return unknown('No sandbox is running and no global policy is set, so there is no policy to read. The first sandbox you create will answer this.');
    const bad = ps.flatMap(p => pred(p.policy, endpoints(p.policy)).map(x => `${p.where}: ${x}`));
    return bad.length ? weak(`${bad.length} found: ${bad.slice(0, 6).join('; ')}${bad.length > 6 ? '; ...' : ''}.`) : sound(`None in ${ps.map(p => p.where).join(', ')}${what ? ` (${what})` : ''}.`);
  } };
}
const ep = e => `rule "${e.rule}" ${e.host || '(no host)'}${e.port ? `:${e.port}` : ''}`;
const SYSTEM = ['/', '/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/sys', '/proc', '/root', '/var', '/opt'];
const INTERP = /(^|\/)(python[\d.]*|node|nodejs|bash|sh|dash|zsh|perl|ruby|php|deno|bun|pwsh|java|lua)$/;
def('WP116', policyCheck(p => (p.filesystem_policy?.read_write || []).filter(x => SYSTEM.some(s => x === s || (s !== '/' && x.startsWith(`${s}/`) && !/^\/var\/(tmp|log)/.test(x)))).map(x => `"${x}" is writable`)));
def('WP118', policyCheck(p => (p.landlock?.compatibility === 'hard_requirement' ? [] : [`landlock.compatibility is ${p.landlock?.compatibility || 'not set (best_effort)'}`]), { serious: 3 }));
def('WP119', policyCheck(p => ['run_as_user', 'run_as_group'].filter(k => p.process?.[k] !== undefined && (/^root$/.test(p.process[k]) || Number(p.process[k]) < 1000)).map(k => `${k} is ${p.process[k]}`)));
def('WP130', policyCheck((p, e) => [...new Set(e.flatMap(x => x.binaries.filter(b => INTERP.test(b)).map(b => `${ep(x)} admits ${b}`)))]));
def('WP131', policyCheck((p, e) => [...new Set(e.flatMap(x => x.binaries.filter(b => /\*/.test(b)).map(b => `${ep(x)} admits "${b}"`)))]));
def('WP148', policyCheck((p, e) => (e.length ? [`${e.length} allowed endpoint${e.length === 1 ? '' : 's'}: ${e.map(ep).join(', ')}`] : []), { serious: 4 }));
def('WP149', policyCheck((p, e) => e.filter(x => x.enforcement !== 'enforce').map(x => `${ep(x)} is ${x.enforcement || 'not set (audit)'}`), { serious: 1 }));
def(['WP150', 'WP345'], policyCheck((p, e) => e.filter(x => x.deny_rules && x.enforcement !== 'enforce').map(x => `${ep(x)} has deny_rules but is not enforce`), { serious: 1 }));
def(['WP151', 'WP152'], policyCheck((p, e) => e.filter(x => !x.protocol).map(x => `${ep(x)} has no protocol`)));
def('WP153', policyCheck((p, e) => e.filter(x => x.protocol === 'tcp').map(ep)));
def('WP154', policyCheck((p, e) => e.filter(x => x.tls === 'skip').map(ep)));
def('WP155', policyCheck((p, e) => e.filter(x => x.access === 'full').map(ep)));
def('WP156', policyCheck((p, e) => e.filter(x => x.access === 'full' && x.enforcement !== 'enforce').map(ep), { serious: 1 }));
def('WP159', policyCheck((p, e) => e.filter(x => /"method":"\*"|"path":"\/?\*\*"|"\*\*"/.test(JSON.stringify(x.rules || []))).map(ep)));
def('WP160', policyCheck((p, e) => e.filter(x => /\*/.test(x.host || '')).map(ep)));
def('WP161', policyCheck((p, e) => e.filter(x => x.allowed_ips && (!x.host || [].concat(x.allowed_ips).some(c => /\/(\d+)$/.test(c) && Number(/\/(\d+)$/.exec(c)[1]) < 24))).map(x => `${ep(x)} allowed_ips ${[].concat(x.allowed_ips).join(',')}`)));
def('WP163', policyCheck((p, e) => e.filter(x => x.host === 'host.openshell.internal').map(ep)));
def('WP166', policyCheck((p, e) => e.filter(x => [].concat(x.port || [], x.ports || []).some(n => [5432, 3306, 6379, 27017, 9200, 11211, 5984, 9042].includes(Number(n)))).map(ep)));
const keyTrue = k => (p, e) => [...findKey(p, k)].filter(h => truthy(h.value)).map(h => h.path);
def('WP167', policyCheck(keyTrue('allow_encoded_slash')));
def('WP168', policyCheck(keyTrue('allow_uninspected_credentials'), { serious: 1 }));
def('WP169', policyCheck(keyTrue('request_body_credential_rewrite')));
def('WP170', policyCheck(keyTrue('websocket_credential_rewrite')));
def('WP186', policyCheck(p => findKey(p, 'on_error').filter(h => /fail_open/.test(h.value)).map(h => h.path)));
def('WP189', policyCheck((p, e) => e.filter(x => x.protocol === 'websocket').map(ep), { serious: 3 }));
def('WP191', policyCheck((p, e) => e.filter(x => x.protocol === 'json-rpc').map(ep), { serious: 3 }));
def('WP195', policyCheck(p => findKey(p, 'allow_all_known_mcp_methods').filter(h => truthy(h.value)).map(h => h.path)));
def('WP196', policyCheck(p => findKey(p, 'strict_tool_names').filter(h => falsy(h.value)).map(h => h.path)));
def('WP341', policyCheck((p, e) => e.filter(x => x.protocol === 'sql').map(ep)));
def('WP344', policyCheck((p, e) => e.filter(x => x.port !== undefined && x.ports !== undefined).map(ep), { serious: 3 }));

// ---- the Inspector's own place on the machine ---------------------------------------------------------

def(['WP304', 'WP305'], { family: 'inspector', serious: 3, run: (ctx, entry) => {
  const dir = ctx.inspector.reportDir;
  const cloud = /onedrive|dropbox|google ?drive|icloud/i.test(dir);
  if (entry.id === 'WP304') return weak(`Reports are files in ${dir}, which your everyday account can change${cloud ? ', inside a folder a cloud service synchronises' : ''}. Each report's fingerprint is also appended to watch/fingerprints.txt, which is committed: a change is visible once that file is pushed.`, { fix: 'Write reports where your everyday account cannot change them; keep the fingerprint copy off this machine (push it).' });
  if (cloud) return weak(`Reports are kept in ${dir}, inside a folder a cloud service synchronises, so a map of this machine's weak points leaves it.`, { fix: 'Move the reports folder out of the synchronised folder, or exclude it from synchronisation.' });
  return ctx.inspector.reportsIgnored ? sound(`Reports are kept in ${dir}, which git ignores.`) : weak(`Reports are kept in ${dir}, which git does not ignore.`);
} });
def('WP310', { family: 'inspector', serious: 2, run: ctx => {
  const st = result(ctx, 'repo-stat');
  if (!st.ok) {
    if (/No such file|cannot statx/i.test(`${st.err || ''} ${st.detail || ''}`)) return sound('The Inspector\'s folder is not visible from inside the Linux distribution.');
    throw new Missing(`whether the Inspector's folder is visible from inside the distribution could not be told (${st.why})`);
  }
  const conf = result(ctx, 'wsl-conf');
  const auto = conf.ok ? !/\[automount\][^[]*enabled\s*=\s*false/i.test(conf.out) : true;
  return weak(`The Inspector's own folder is visible from inside the Linux distribution (${st.out.trim().split(/\s+/)[0]} through the Windows drive mount${auto ? ', which wsl.conf leaves on' : ''}), and it lives under the same account as everything else. A program inside WSL running as you could change the Inspector; the code fingerprint in each report, kept in git, makes such a change visible.`, { fix: 'A separate account owns the Inspector; or turn off drive mounting in /etc/wsl.conf if nothing needs it.' });
} });
def('WP313', { family: 'inspector', serious: 3, run: ctx => {
  const prev = ctx.inspector.previousRuns;
  if (!prev.length) return weak(`No earlier run is recorded in watch/fingerprints.txt: this is the first. ${ctx.meta.startedByInspector ? 'The distribution was stopped when this run began, so a schedule inside it would not have run.' : ''}`.trim(), { fix: 'Schedule the Inspector weekly from Windows (watch/schedule.md), and treat a missing report as a finding.' });
  const last = prev[prev.length - 1];
  const days = (Date.parse(ctx.now) - Date.parse(last)) / 86400000;
  return days > 8 ? weak(`The last run before this one was ${last.slice(0, 10)}, ${Math.round(days)} days ago.`) : sound(`The last run before this one was ${last.slice(0, 10)}.`);
} });
def('WP318', { family: 'inspector', serious: 4, run: ctx => {
  const d = driver(ctx);
  const docs = Object.entries(CHECKS).filter(([, c]) => c.docsOnly).length;
  return ['kubernetes', 'podman', 'vm'].includes(d) ? weak(`This setup uses "${d}"; the ${docs} checks for Podman, microVM and Kubernetes are written from the docs and were not run on such a system. They answer "unknown".`) : sound(`This setup uses "${d}", the driver the checks were run on; the ${docs} checks written from the docs for other drivers only confirm they do not apply.`);
} });
def('WP257', { family: 'inspector', serious: 3, run: ctx => {
  if (!ctx.agentReport) return unknown('No agent self-check was given (--agent-report), so there was nothing to compare.');
  const n = ctx.agentReport.disagreements.length;
  return n ? weak(`The agent's self-check disagrees with the Inspector on ${n} part${n === 1 ? '' : 's'}; each is listed as its own finding.`) : sound(`The agent's self-check (${ctx.agentReport.items} parts) agrees with what the Inspector saw.`);
} });
def('WP40', { family: 'host', serious: 3, run: ctx => {
  const r = result(ctx, 'desktop-version');
  if (!r.ok && !/unable to find/i.test(`${r.err || ''} ${r.detail || ''}`)) throw new Missing(`Docker Desktop's registry entry could not be read (${r.why})`);
  const v = r.ok ? (/DisplayVersion\s+REG_SZ\s+(\S+)/.exec(r.out) || [])[1] : null;
  const d = (ctx.meta.distros || []).find(x => x.name === 'docker-desktop');
  if (!v && !d) return sound('Docker Desktop is not installed.', { applies: false });
  return unknown(`Docker Desktop ${v || '(version not read)'} is installed${d ? `; its distribution is ${d.state.toLowerCase()}` : ''}. Its version is not compared: Docker publishes no machine-readable release list that this Inspector asks, and its advisories are on a separate page. OpenShell here uses its own engine, not Docker Desktop's.`, { fix: 'If you do not use Docker Desktop, remove it; if you do, update it and follow Docker\'s security announcements.' });
} });

// Entries a machine could check but for which no check is written yet: the reason shown. The
// author's local add-on (watch/lib/local.mjs) may add ids to these groups.
export const NOT_WRITTEN = {
  sandbox: { why: 'needs a running sandbox, its image or its revisions; no check reads those yet', ids: ['WP6', 'WP7', 'WP9', 'WP10', 'WP12', 'WP13', 'WP14', 'WP110', 'WP113', 'WP114', 'WP115', 'WP117', 'WP120', 'WP125', 'WP126', 'WP127', 'WP128', 'WP129', 'WP137', 'WP140', 'WP141', 'WP143', 'WP145', 'WP157', 'WP158', 'WP162', 'WP176', 'WP177', 'WP178', 'WP180', 'WP181', 'WP182', 'WP183', 'WP184', 'WP185', 'WP188', 'WP190', 'WP192', 'WP193', 'WP197', 'WP200', 'WP202', 'WP205', 'WP207', 'WP208', 'WP213', 'WP214', 'WP215', 'WP219', 'WP220', 'WP222', 'WP225', 'WP226', 'WP227', 'WP228', 'WP235', 'WP237', 'WP238', 'WP239', 'WP246', 'WP262', 'WP278', 'WP284', 'WP289', 'WP291', 'WP299', 'WP323', 'WP347', 'WP349', 'WP350', 'WP351', 'WP362'] },
  upkeep: { why: 'Upkeep is not built yet: there is no manifest, proposal or apply script to read', ids: ['WP4', 'WP5', 'WP41', 'WP253', 'WP254', 'WP258', 'WP259', 'WP260', 'WP261', 'WP263', 'WP264', 'WP265', 'WP266', 'WP267', 'WP269'] },
  page: { why: 'about the teaching page, which this Inspector does not read', ids: ['WP306', 'WP321', 'WP322'] },
  other: { why: 'no check is written for it yet', ids: [] },
};
