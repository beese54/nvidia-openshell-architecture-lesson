// Collects what the Inspector looks at, through the runner only. Every command result is kept
// as the runner returned it ({ ok, out } or { ok: false, why }); the checks decide what each
// means. The account name and home folder are replaced in every output before anything else
// sees it, so no report can carry them.

import { userInfo } from 'node:os';

export function parseWslList(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\*)?\s*(\S+)\s+(Running|Stopped|Installing|Uninstalling|Converting)\s+(\d)\s*$/.exec(line);
    if (m) rows.push({ name: m[2], state: m[3], version: Number(m[4]), isDefault: Boolean(m[1]) });
  }
  return rows;
}

export function makeRedactor({ user, home, winUser }) {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rules = [];
  if (home && home !== '/root') rules.push([new RegExp(esc(home), 'g'), '~']);
  if (winUser) rules.push([new RegExp(`([A-Za-z]:[\\\\/]+Users[\\\\/]+|/mnt/[a-z]/Users/)${esc(winUser)}\\b`, 'gi'), '$1<you>']);
  for (const u of new Set([user, winUser].filter(u => u && u.length >= 2 && !['root', 'docker'].includes(u)))) {
    rules.push([new RegExp(`(?<![A-Za-z0-9._-])${esc(u)}(?![A-Za-z0-9_-])`, 'g'), '<you>']);
  }
  return text => (typeof text === 'string' ? rules.reduce((t, [re, to]) => t.replace(re, to), text) : text);
}

const redactResult = (r, red) => ({ ...r, out: red(r.out), err: red(r.err), detail: red(r.detail) });

// opts: { distro, repoWsl, winUser, wait(ms), startWsl, now(), room }
// room: read only that sandbox's policy and settings (Upkeep's "inspect afterwards" step).
// The distribution's state is read first with `wsl.exe --list --verbose`, which starts nothing.
// If it is stopped, nothing is run inside it (no `wsl.exe -d`), unless startWsl is set: starting
// it starts OpenShell's gateway too, which rewrites its client certificate files.
export async function gather(runner, opts = {}) {
  const results = {};
  const meta = { distro: null, distroStateBefore: null, startedByInspector: false, notStarted: false, startedAt: null, waitedForGateway: null, notes: [], windowsSide: ['wsl-list', 'wsl-version', 'desktop-version'], room: opts.room || null };
  let red = makeRedactor({ winUser: opts.winUser ?? safeWinUser() });
  const keep = (id, r) => { results[id] = redactResult(r, red); return results[id]; };

  // 1. Windows side: what exists and whether it runs, without starting anything.
  const list = keep('wsl-list', await runner.run('wsl-list'));
  keep('wsl-version', await runner.run('wsl-version'));
  keep('desktop-version', await runner.run('desktop-version'));
  const rows = list.ok ? parseWslList(list.out) : [];
  const target = opts.distro ? rows.find(r => r.name === opts.distro) : rows.find(r => r.isDefault);
  meta.distros = rows.map(r => ({ name: r.name, state: r.state, isDefault: r.isDefault }));
  if (!target) {
    meta.notes.push(opts.distro ? `the distribution "${opts.distro}" was not found` : 'no default WSL distribution was found');
    return { results, meta, sandboxes: {} };
  }
  meta.distro = target.name;
  meta.distroStateBefore = target.state;
  const values = { distro: target.name };
  if (target.state !== 'Running' && !opts.startWsl) {
    meta.notStarted = true;
    meta.notes.push(`the distribution "${target.name}" was ${target.state.toLowerCase()}, and the Inspector does not start it (no --start-wsl)`);
    return { results, meta, sandboxes: {} };
  }
  meta.startedByInspector = target.state !== 'Running';
  if (meta.startedByInspector) meta.startedAt = (opts.now ? opts.now() : new Date()).getTime();

  // 2. The account, so it can be redacted from everything that follows.
  // The first command inside a stopped distribution starts it, which can take a while.
  const home = await runner.run('home', values, { timeoutMs: 90000 });
  const id = await runner.run('id', values);
  const user = id.ok ? (/uid=\d+\(([^)]+)\)/.exec(id.out) || [])[1] : undefined;
  red = makeRedactor({ user, home: home.ok ? home.out.trim() : undefined, winUser: opts.winUser ?? safeWinUser() });
  for (const k of Object.keys(results)) results[k] = redactResult(results[k], red);
  keep('home', home);
  keep('id', id);
  if (home.ok) values.home = home.out.trim();
  if (opts.repoWsl) values.repo = opts.repoWsl;

  const run = async (cid, params = {}, o = {}) => keep(cid, await runner.run(cid, { ...values, ...params }, o));

  // 3. If the distribution was stopped, the gateway is starting with it: wait until it answers.
  if (meta.startedByInspector) {
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      const s = await run('openshell-status');
      if (s.ok && /Status:\s*Connected/.test(s.out)) break;
      await (opts.wait || (ms => new Promise(r => setTimeout(r, ms))))(3000);
    }
    meta.waitedForGateway = Math.round((Date.now() - t0) / 1000);
  }

  for (const cid of ['uname', 'os-release', 'wsl-conf', 'lsm', 'openshell-version', 'openshell-pkg', 'gateway-unit', 'gateway-toml-keys', 'gateway-toml-values', 'gateway-env-keys', 'gateway-env-values',
    'gateway-metadata', 'list-config', 'list-state', 'listeners', 'docker-group', 'openshell-status', 'settings-global', 'sandbox-list', 'provider-list']) {
    await run(cid);
  }
  await run('snap-openshell');
  await run('gateway-process');
  await run('profile-vars');
  await run('policy-global');
  if (values.repo) await run('repo-stat');

  // The engine socket named in the gateway settings, or Docker's usual one.
  const toml = results['gateway-toml-values'];
  const named = toml?.ok ? /socket_path\s*=\s*"([^"]+)"/.exec(toml.out) : null;
  values.socket = named ? named[1] : '/var/run/docker.sock';
  meta.socket = values.socket;
  await run('socket-stat');
  await run('engine-version');
  await run('engine-info');

  // Each sandbox's full effective policy and settings; with opts.room, only that one. A named room
  // the gateway does not list is marked skipped, so every room-level check answers "unknown".
  const sandboxes = {};
  const sl = results['sandbox-list'];
  if (sl?.ok) {
    const all = parseSandboxList(sl.out);
    const names = opts.room ? all.filter(n => n === opts.room) : all;
    if (opts.room) {
      meta.roomFound = names.length > 0;
      meta.otherRooms = all.filter(n => n !== opts.room).length;
      if (!names.length) {
        sandboxes[opts.room] = { skipped: 'the gateway does not list a sandbox by that name (--room)' };
        meta.notes.push(`the room "${opts.room}" given with --room is not in the sandbox list`);
      }
    }
    for (const name of names) {
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) { sandboxes[name] = { skipped: 'name not in the expected form' }; continue; }
      sandboxes[name] = {
        policy: redactResult(await runner.run('policy-sandbox', { ...values, sandbox: name }), red),
        settings: redactResult(await runner.run('settings-sandbox', { ...values, sandbox: name }), red),
      };
    }
  }
  return { results, meta, sandboxes };
}

export function parseSandboxList(text) {
  if (/No sandboxes found/i.test(text)) return [];
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const header = /^\s*NAME\b/i.test(lines[0]) ? 1 : 0;
  return lines.slice(header).map(l => l.trim().split(/\s+/)[0]).filter(Boolean);
}

function safeWinUser() {
  try { return process.env.USERNAME || userInfo().username; } catch { return undefined; }
}
