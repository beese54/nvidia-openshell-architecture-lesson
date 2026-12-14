// Reading the gathered command results. Every reader either returns a value it is sure of or
// throws Missing, which the check wrapper turns into "unknown". Nothing here guesses.

export class Missing extends Error {
  constructor(what) { super(what); this.name = 'Missing'; }
}

const WHY = { refused: 'was refused by the allow-list', timeout: 'timed out', failed: 'failed', missing: 'was not run' };

export const NOT_STARTED = 'the distribution was stopped, and the Inspector does not start it';

export function result(ctx, id) {
  const r = ctx.results[id];
  if (!r && ctx.meta?.notStarted && !ctx.meta?.windowsSide?.includes(id)) throw new Missing(NOT_STARTED);
  if (!r) throw new Missing(`"${id}" was not run`);
  return r;
}

export function out(ctx, id) {
  const r = result(ctx, id);
  if (!r.ok) throw new Missing(`"${id}" ${WHY[r.why] || r.why}${r.detail ? ` (${r.detail})` : ''}`);
  return r.out;
}

// A cat of a file that may not exist: null when it does not, the text when it does.
export function optionalFile(ctx, id) {
  const r = result(ctx, id);
  if (r.ok) return r.out;
  if (r.why === 'failed' && /No such file or directory/i.test(`${r.err || ''} ${r.detail || ''}`)) return null;
  throw new Missing(`"${id}" ${WHY[r.why] || r.why}${r.detail ? ` (${r.detail})` : ''}`);
}

// grep: exit 0 lines found, 1 none found (the file exists), 2 the file is missing (null).
export function grepOut(ctx, id) {
  const r = result(ctx, id);
  if (r.ok) return r.out;
  if (r.why === 'failed' && r.code === 1) return '';
  if (r.why === 'failed' && /No such file or directory/i.test(`${r.err || ''} ${r.detail || ''}`)) return null;
  throw new Missing(`"${id}" ${WHY[r.why] || r.why}${r.detail ? ` (${r.detail})` : ''}`);
}

export function memo(ctx, key, fn) {
  ctx.memo ||= new Map();
  if (!ctx.memo.has(key)) {
    try { ctx.memo.set(key, { v: fn() }); } catch (e) { ctx.memo.set(key, { e }); }
  }
  const m = ctx.memo.get(key);
  if (m.e) throw m.e;
  return m.v;
}

// ---- a small TOML reader: tables, dotted keys, strings, numbers, booleans, string arrays ----

export function parseToml(text) {
  const root = {};
  let cur = root;
  for (let raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!line) continue;
    let m;
    if ((m = /^\[\[?\s*([A-Za-z0-9_."-]+)\s*\]\]?$/.exec(line))) {
      cur = root;
      for (const k of m[1].split('.').map(s => s.replace(/"/g, ''))) cur = (cur[k] ||= {});
      continue;
    }
    if ((m = /^([A-Za-z0-9_."-]+)\s*=\s*(.+)$/.exec(line))) {
      const keys = m[1].split('.').map(s => s.replace(/"/g, ''));
      let t = cur;
      for (const k of keys.slice(0, -1)) t = (t[k] ||= {});
      t[keys[keys.length - 1]] = tomlValue(m[2].trim());
      continue;
    }
    throw new Error(`gateway.toml: a line could not be read: "${line.slice(0, 60)}"`);
  }
  return root;
}

function tomlValue(v) {
  if (/^".*"$/.test(v) || /^'.*'$/.test(v)) return v.slice(1, -1);
  if (v === 'true' || v === 'false') return v === 'true';
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(',').map(s => s.trim()).filter(Boolean).map(tomlValue);
  return v;
}

// Every place a key appears in a nested object: [{ path, value }]
export function findKey(obj, key, path = []) {
  const hits = [];
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === key) hits.push({ path: [...path, k].join('.'), value: v });
      if (v && typeof v === 'object') hits.push(...findKey(v, key, [...path, k]));
    }
  }
  return hits;
}

export function parseEnvFile(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(raw);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

// find -printf "%m %u %g %y %s %T@ %p\n"
export function parseListing(text) {
  const files = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d+) (\S+) (\S+) (\S) (\d+) ([\d.]+) (.+)$/.exec(line);
    if (m) files[m[7]] = { mode: m[1].padStart(3, '0').slice(-3), user: m[2], group: m[3], type: m[4], size: Number(m[5]), mtime: m[6], path: m[7] };
  }
  return files;
}

// ---- the facts the checks share -----------------------------------------------------------

export const openshellVersion = ctx => memo(ctx, 'osv', () => {
  const m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/.exec(out(ctx, 'openshell-version'));
  if (!m) throw new Missing('the OpenShell version could not be read');
  return m[1];
});

// true / false, or Missing when it cannot be told
export const openshellInstalled = ctx => memo(ctx, 'osinst', () => {
  const v = result(ctx, 'openshell-version');
  if (v.ok) return true;
  const p = result(ctx, 'openshell-pkg');
  if (!p.ok && /no packages found|not installed/i.test(`${p.err || ''} ${p.detail || ''} ${p.out || ''}`) && /not found|No such file/i.test(`${v.err || ''} ${v.detail || ''}`)) return false;
  throw new Missing('whether OpenShell is installed could not be told');
});

export const gatewayVersion = ctx => memo(ctx, 'gwv', () => {
  const m = /Version:\s*(\S+)/.exec(out(ctx, 'openshell-status'));
  if (!m) throw new Missing('the gateway did not report a version');
  return m[1];
});

// gateway.toml is never read whole: the values of named non-secret settings (with their tables)
// come from gateway-toml-values, and the presence of every other key, without its value, from
// gateway-toml-keys. A key seen only by name holds NOT_READ.
export const NOT_READ = '(value not read)';
export const toml = ctx => memo(ctx, 'toml', () => {
  const vals = grepOut(ctx, 'gateway-toml-values');
  const keys = grepOut(ctx, 'gateway-toml-keys');
  if (vals === null || keys === null) return {};
  const root = parseToml(vals);
  let cur = root;
  for (const raw of keys.split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if ((m = /^\[\[?\s*([A-Za-z0-9_."-]+)\s*\]\]?$/.exec(line))) { cur = root; for (const k of m[1].split('.').map(s => s.replace(/"/g, ''))) cur = (cur[k] ||= {}); continue; }
    if ((m = /^([A-Za-z0-9_.-]+)\s*=$/.exec(line))) {
      const ks = m[1].split('.');
      let t = cur;
      for (const k of ks.slice(0, -1)) t = (t[k] ||= {});
      if (!(ks[ks.length - 1] in t)) t[ks[ks.length - 1]] = NOT_READ;
    }
  }
  return root;
});

// gateway.env may hold secrets: only the five named non-secret values are read (gateway-env-values)
// and every other variable by name alone (gateway-env-keys).
export const gatewayEnv = ctx => memo(ctx, 'env', () => {
  const t = grepOut(ctx, 'gateway-env-values');
  return t === null ? {} : parseEnvFile(t);
});
export const gatewayEnvKeys = ctx => memo(ctx, 'envkeys', () => {
  const t = grepOut(ctx, 'gateway-env-keys');
  return t === null ? [] : t.split(/\r?\n/).map(l => (/([A-Za-z_][A-Za-z0-9_]*)=\s*$/.exec(l) || [])[1]).filter(Boolean);
});

export const profileVars = ctx => memo(ctx, 'pvars', () => {
  const r = result(ctx, 'profile-vars');
  // grep: 0 found, 1 none found, 2 a file missing (the others are still read)
  if (!r.ok && !(r.why === 'failed' && [1, 2].includes(r.code))) throw new Missing(`"profile-vars" ${r.why}`);
  const vars = {};
  for (const m of String(r.out || '').matchAll(/(OPENSHELL_[A-Z_]+)=(\S*)/g)) vars[m[1]] = m[2];
  return vars;
});

export const driver = ctx => memo(ctx, 'driver', () => {
  const env = gatewayEnv(ctx);
  if (env.OPENSHELL_COMPUTE_DRIVER) return env.OPENSHELL_COMPUTE_DRIVER.toLowerCase();
  const t = toml(ctx);
  const named = findKey(t, 'compute_driver')[0];
  if (named) return String(named.value).toLowerCase();
  const drivers = Object.keys(t.openshell?.drivers || {});
  if (drivers.length === 1) return drivers[0].toLowerCase();
  throw new Missing('which compute driver the gateway uses could not be told');
});

export const files = ctx => memo(ctx, 'files', () => ({ ...parseListing(out(ctx, 'list-config')), ...parseListing(out(ctx, 'list-state')) }));

export const engine = ctx => memo(ctx, 'engine', () => {
  const j = JSON.parse(out(ctx, 'engine-version'));
  const comp = name => (j.Components || []).find(c => c.Name.toLowerCase() === name)?.Version || null;
  return { docker: j.Version, containerd: comp('containerd'), runc: comp('runc'), platform: j.Platform?.Name || '' };
});

export const engineInfo = ctx => memo(ctx, 'einfo', () => JSON.parse(out(ctx, 'engine-info')));

// Three fields of metadata.json, printed one per line as "name": value (gateway-metadata).
export const metadata = ctx => memo(ctx, 'meta', () => {
  const lines = out(ctx, 'gateway-metadata').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const m = JSON.parse(`{${lines.join(',')}}`);
  if (!m.gateway_endpoint || !m.auth_mode) throw new Missing('metadata.json did not name the endpoint and the sign-in mode');
  return m;
});

export const globalSettings = ctx => memo(ctx, 'gset', () => JSON.parse(out(ctx, 'settings-global')).settings || {});

export const listeners = ctx => memo(ctx, 'listen', () => out(ctx, 'listeners').split(/\r?\n/).map(l => l.trim().split(/\s+/)).filter(p => p.length >= 4).map(p => {
  const local = p[3];
  const i = local.lastIndexOf(':');
  return { addr: local.slice(0, i).replace(/%.*$/, '').replace(/^\[|\]$/g, ''), port: Number(local.slice(i + 1)) };
}));
export const isLoopback = a => /^(127\.|::1$|localhost)/.test(a);

export const installMethod = ctx => memo(ctx, 'install', () => {
  const pkg = result(ctx, 'openshell-pkg');
  const snap = result(ctx, 'snap-openshell');
  const snapThere = snap.ok;
  const snapGone = !snap.ok && /No such file|cannot statx/i.test(`${snap.err || ''} ${snap.detail || ''}`);
  if (!snapThere && !snapGone) throw new Missing('whether a snap is installed could not be told');
  if (snapThere) return 'snap';
  if (pkg.ok && /install ok installed/.test(pkg.out)) return 'deb';
  throw new Missing('how OpenShell was installed could not be told');
});

// The gateway runs as a systemd user unit (the packaged way) or some other way.
export const gatewayRunsAs = ctx => memo(ctx, 'runs', () => {
  const unit = out(ctx, 'gateway-unit');
  if (/^LoadState=loaded$/m.test(unit) && /^FragmentPath=\S+/m.test(unit)) return 'systemd-user-unit';
  const p = result(ctx, 'gateway-process');
  if (/^LoadState=not-found$/m.test(unit) && p.ok && p.out.trim()) return 'process';
  throw new Missing('how the gateway is run could not be told');
});

export const userGroups = ctx => memo(ctx, 'groups', () => {
  const m = /groups=(.*)$/.exec(out(ctx, 'id').trim());
  return m ? m[1].split(',').map(g => (/\(([^)]+)\)/.exec(g) || [])[1]).filter(Boolean) : [];
});

// ---- policies -----------------------------------------------------------------------------

// The policy objects to read: each sandbox's effective policy, and the global policy if set.
// Returns [] when there is nothing to read; throws Missing when it could not be read.
export const policies = ctx => memo(ctx, 'policies', () => {
  out(ctx, 'sandbox-list');
  const list = [];
  for (const [name, s] of Object.entries(ctx.sandboxes || {})) {
    if (s.skipped) throw new Missing(`sandbox "${name}" was skipped: ${s.skipped}`);
    if (!s.policy?.ok) throw new Missing(`the policy of sandbox "${name}" could not be read (${s.policy?.why || 'not run'})`);
    list.push({ where: `sandbox ${name}`, policy: normalisePolicy(JSON.parse(s.policy.out)) });
  }
  const g = result(ctx, 'policy-global');
  if (g.ok) list.push({ where: 'the global policy', policy: normalisePolicy(JSON.parse(g.out)) });
  else if (!/not found|no global policy/i.test(`${g.err || ''} ${g.detail || ''} ${g.out || ''}`)) throw new Missing(`the global policy could not be read (${g.why})`);
  return list;
});

export function normalisePolicy(j) {
  const keys = ['network_policies', 'filesystem_policy', 'landlock', 'process'];
  const seen = new Set();
  const walk = o => {
    if (!o || typeof o !== 'object' || seen.has(o)) return null;
    seen.add(o);
    if (keys.some(k => k in o)) return o;
    for (const v of Object.values(o)) {
      if (typeof v === 'string' && /network_policies:|filesystem_policy:/.test(v)) throw new Missing('the policy came back as YAML text; this Inspector reads JSON only');
      const r = walk(v);
      if (r) return r;
    }
    return null;
  };
  const p = walk(j);
  if (!p) throw new Missing('no policy was found in the answer');
  return p;
}

export function endpoints(policy) {
  const out = [];
  for (const [rule, r] of Object.entries(policy.network_policies || {})) {
    for (const e of r?.endpoints || []) out.push({ rule, ...e, binaries: (r.binaries || []).map(b => (typeof b === 'string' ? b : b.path)) });
  }
  return out;
}
