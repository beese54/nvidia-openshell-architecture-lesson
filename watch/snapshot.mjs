#!/usr/bin/env node
// Before-and-after record for one Inspector run: proves the run changed nothing it reads.
//
//   node watch/snapshot.mjs before     record, into watch/reports/snapshot-before.json
//   node watch/inspect.mjs             the run itself
//   node watch/snapshot.mjs after      record again, into watch/reports/snapshot-after.json
//   node watch/snapshot.mjs compare    show every difference; exit 1 if there is one
//
// What is recorded, through the same allow-list as the Inspector (watch/commands.json):
//   - name, mode, owner, size and modification time of every file and folder the Inspector
//     reads or stats: OpenShell's client and state folders (key, certificate and token files and
//     gateway.env included, by metadata only: never their contents), the gateway's systemd unit
//     folder, /etc/wsl.conf, /etc/os-release, the shell profiles, the engine socket
//   - SHA-256 of four settings files (gateway.toml, metadata.json, wsl.conf, os-release); never
//     of a key, certificate or token, nor of gateway.env or a shell profile, which may hold secrets
//   - the gateway's global settings, sandbox list, provider list (names and key counts), the
//     global policy, the gateway's status, the engine's version and the stable parts of /info
//     (counts of containers and images, security options, drivers)
//   - which WSL distributions exist and whether each runs
// The account name and home folder are replaced by "<you>" and "~", as in the report.
// The distribution's state is read first with `wsl.exe --list --verbose`, which starts nothing.
// If it is stopped, this record does NOT start it: it records the Windows side only and says so.
// (Starting it would start OpenShell's gateway, which rewrites its client certificate files.)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAllowList, makeRunner } from './lib/runner.mjs';
import { makeRedactor, parseWslList } from './lib/gather.mjs';
import { scanText } from './lib/secrets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'reports');

const STABLE_INFO = ['ID', 'Containers', 'ContainersRunning', 'ContainersPaused', 'ContainersStopped', 'Images', 'Driver', 'LoggingDriver', 'CgroupDriver', 'SecurityOptions', 'ServerVersion', 'DockerRootDir', 'Name'];

async function record() {
  const allow = loadAllowList(join(HERE, 'commands.json'));
  const runner = makeRunner({ allow, timeoutMs: 30000 });
  const list = await runner.run('wsl-list');
  const rows = list.ok ? parseWslList(list.out) : [];
  const target = rows.find(r => r.isDefault);
  if (!target) throw new Error('no default WSL distribution');
  const v = { distro: target.name };
  if (target.state !== 'Running') {
    return { distro: target.name, distroStateAtStart: target.state, insideRecorded: false, why: 'the distribution was stopped, and this record does not start it', distributions: rows.map(r => `${r.name} ${r.state}`) };
  }
  const home = await runner.run('home', v, { timeoutMs: 90000 });
  const id = await runner.run('id', v);
  if (!home.ok || !id.ok) throw new Error('could not read the account inside the distribution');
  v.home = home.out.trim();
  const user = (/uid=\d+\(([^)]+)\)/.exec(id.out) || [])[1];
  const red = makeRedactor({ user, home: v.home, winUser: process.env.USERNAME });
  const toml = await runner.run('gateway-toml-values', v);
  v.socket = (toml.ok && (/socket_path\s*=\s*"([^"]+)"/.exec(toml.out) || [])[1]) || '/var/run/docker.sock';
  // find and sha256sum exit 1 when one of the named files does not exist; the rest is still printed.
  const lines = r => (r.ok || (r.why === 'failed' && r.code === 1) ? red(r.out || '') : `(${r.why}: ${red(r.detail || '')})`).split(/\r?\n/).filter(Boolean).sort();
  const text = r => (r.ok ? red(r.out).trim() : `(${r.why}: ${red(r.detail || '')})`);
  const meta = lines(await runner.run('snapshot-meta', v));
  const hashes = lines(await runner.run('snapshot-hash', v));
  const info = await runner.run('engine-info', v);
  let infoStable;
  try { const j = JSON.parse(info.out); infoStable = Object.fromEntries(STABLE_INFO.map(k => [k, j[k]])); } catch { infoStable = text(info); }
  const settings = {};
  for (const cid of ['settings-global', 'sandbox-list', 'provider-list', 'policy-global', 'engine-version', 'gateway-unit']) settings[cid] = text(await runner.run(cid, v));
  const status = text(await runner.run('openshell-status', v));
  const after = await runner.run('wsl-list');
  return {
    distro: target.name,
    distroStateAtStart: target.state,
    insideRecorded: true,
    distributions: (after.ok ? parseWslList(after.out) : []).map(r => `${r.name} ${r.state}`),
    files: meta,
    settingsFileHashes: hashes,
    engineInfo: infoStable,
    settings,
    gatewayStatus: status,
  };
}

function compare(a, b) {
  const diffs = [];
  if (!a.insideRecorded || !b.insideRecorded) {
    if (a.distroStateAtStart !== b.distroStateAtStart) diffs.push(`distribution: ${a.distroStateAtStart} before, ${b.distroStateAtStart} after`);
    diffs.push(`inside the distribution: not compared (${!a.insideRecorded ? `before: ${a.why}` : ''}${!a.insideRecorded && !b.insideRecorded ? '; ' : ''}${!b.insideRecorded ? `after: ${b.why}` : ''})`);
    return diffs;
  }
  const asMap = list => new Map(list.map(l => [l.replace(/^\S+ \S+ \S+ \S \d+ [\d.]+ /, '').replace(/^[0-9a-f]{64}\s+/, ''), l]));
  for (const key of ['files', 'settingsFileHashes']) {
    const x = asMap(a[key]); const y = asMap(b[key]);
    for (const [k, v] of x) if (!y.has(k)) diffs.push(`${key}: gone: ${v}`); else if (y.get(k) !== v) diffs.push(`${key}: changed:\n    before ${v}\n    after  ${y.get(k)}`);
    for (const [k, v] of y) if (!x.has(k)) diffs.push(`${key}: new: ${v}`);
  }
  for (const key of ['engineInfo', 'settings', 'gatewayStatus', 'distributions']) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) diffs.push(`${key}: changed:\n    before ${JSON.stringify(a[key]).slice(0, 600)}\n    after  ${JSON.stringify(b[key]).slice(0, 600)}`);
  }
  return diffs;
}

const mode = process.argv[2];
if (mode === 'before' || mode === 'after') {
  const r = await record();
  const out = JSON.stringify(r, null, 1) + '\n';
  const hits = scanText(out);
  if (hits.length) { console.error(`Refused to write the snapshot: it tripped the secret scan:\n  ${hits.join('\n  ')}`); process.exit(3); }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `snapshot-${mode}.json`), out);
  console.log(r.insideRecorded
    ? `Recorded ${r.files.length} files and folders, ${r.settingsFileHashes.length} settings-file hashes and ${Object.keys(r.settings).length + 2} settings answers into watch/reports/snapshot-${mode}.json. Distribution ${r.distro} was running.`
    : `Distribution ${r.distro} was ${r.distroStateAtStart.toLowerCase()}: recorded its state only, into watch/reports/snapshot-${mode}.json; ${r.why}.`);
} else if (mode === 'compare') {
  const [a, b] = ['before', 'after'].map(m => {
    const p = join(OUT, `snapshot-${m}.json`);
    if (!existsSync(p)) { console.error(`missing ${p}`); process.exit(2); }
    return JSON.parse(readFileSync(p, 'utf8'));
  });
  const d = compare(a, b);
  const onlyNotCompared = d.length === 1 && /^inside the distribution: not compared/.test(d[0]);
  if (onlyNotCompared) { console.log(`The distribution state is the same before and after (${a.distroStateAtStart}); ${d[0]}.`); process.exit(0); }
  console.log(d.length ? `${d.length} difference(s) between before and after:\n  ${d.join('\n  ')}` : `Before and after are identical: ${a.files.length} files and folders (name, mode, owner, size, time), ${a.settingsFileHashes.length} settings-file hashes, engine state, gateway settings, sandboxes, providers, global policy, gateway status and distribution states.`);
  process.exit(d.length ? 1 : 0);
} else {
  console.error('usage: node watch/snapshot.mjs before | after | compare');
  process.exit(2);
}
