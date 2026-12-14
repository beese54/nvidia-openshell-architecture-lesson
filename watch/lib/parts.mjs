// Every component the Inspector reads, with its version and where the value came from, for the
// report's "parts" object (so Upkeep can compare without reading the machine again), and the
// comparison of those parts with Upkeep's parts list (upkeep/manifest.json).
//
// Each part answers one of three states, never a guess:
//   found    the read worked and the part is there (version may still be null if none is printed)
//   absent   the read worked and the part is not there
//   unknown  the read did not work; "why" says what failed
// "manifestPart" names the line of upkeep/manifest.json the part belongs to.

import { readFileSync, statSync } from 'node:fs';
import { result, out, openshellInstalled } from './facts.mjs';
import { parseSandboxList } from './gather.mjs';
import { cmp, parseVersion } from './versions.mjs';

const cleanV = s => String(s ?? '').trim().replace(/^v(?=\d)/, '').replace(/[^\w.+:~-]/g, '').slice(0, 80) || null;
const why = e => String(e?.message || e).split('\n')[0].slice(0, 200);

function engineJson(ctx) {
  return JSON.parse(out(ctx, 'engine-version'));
}

const ENGINE_KNOWN = { engine: 'docker-engine', containerd: 'containerd', runc: 'runc', 'docker-init': 'docker-init' };

export function readParts(ctx) {
  const parts = {};
  const put = (key, v) => { parts[key] = v; };
  const attempt = (key, manifestPart, source, fn) => {
    try { put(key, { manifestPart, source, ...fn() }); } catch (e) { put(key, { manifestPart, source, state: 'unknown', version: null, why: why(e) }); }
  };

  attempt('openshell', 'openshell', 'openshell --version, inside the distribution (openshell-version)', () => {
    const r = result(ctx, 'openshell-version');
    if (r.ok) {
      const m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/.exec(r.out);
      return { state: 'found', version: m ? m[1] : null };
    }
    if (openshellInstalled(ctx) === false) return { state: 'absent', version: null };
    throw new Error('the OpenShell CLI version could not be read');
  });
  attempt('openshell-gateway', 'openshell', 'openshell status, as the gateway reports it (openshell-status)', () => {
    const m = /Version:\s*(\S+)/.exec(out(ctx, 'openshell-status'));
    if (!m) throw new Error('the gateway did not report a version');
    return { state: 'found', version: cleanV(m[1]) };
  });

  // The engine: Docker Engine API GET /version on the engine socket. Every component it names.
  try {
    const j = engineJson(ctx);
    const src = c => `Docker Engine API GET /version on ${ctx.meta?.socket || 'the engine socket'}, ${c} (engine-version)`;
    put('docker-engine', { manifestPart: 'docker-engine', source: src('Version'), state: j.Version ? 'found' : 'unknown', version: cleanV(j.Version), ...(j.Version ? {} : { why: 'the engine named no version' }) });
    const comps = Array.isArray(j.Components) ? j.Components : [];
    for (const name of ['containerd', 'runc', 'docker-init']) {
      const c = comps.find(x => String(x?.Name).toLowerCase() === name);
      put(name, { manifestPart: name, source: src(`Components[${name}]`), state: c ? 'found' : 'absent', version: c ? cleanV(c.Version) : null });
    }
    for (const c of comps) {
      const name = String(c?.Name || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40);
      if (!name || ENGINE_KNOWN[name]) continue;
      put(name, { manifestPart: name, source: src(`Components[${name}]`), state: 'found', version: cleanV(c.Version), engineComponent: true });
    }
  } catch (e) {
    for (const name of ['docker-engine', 'containerd', 'runc', 'docker-init']) put(name, { manifestPart: name, source: `Docker Engine API GET /version, ${name === 'docker-engine' ? 'Version' : `Components[${name}]`} (engine-version)`, state: 'unknown', version: null, why: why(e) });
  }

  // WSL and its kernel: wsl.exe --version on Windows (starts nothing); the kernel from uname -r
  // inside the distribution when it was read, else from wsl.exe --version.
  attempt('wsl', 'windows-wsl', 'wsl.exe --version, on Windows (wsl-version)', () => {
    const m = /WSL[^:\n]*version[^:\n]*:\s*(\d+(?:\.\d+){1,3})/i.exec(out(ctx, 'wsl-version'));
    if (!m) throw new Error('wsl.exe --version named no WSL version');
    return { state: 'found', version: m[1] };
  });
  try {
    const r = out(ctx, 'uname').trim();
    const m = /^(\d+\.\d+\.\d+(?:\.\d+)?)/.exec(r);
    put('wsl-kernel', { manifestPart: 'wsl-kernel', source: 'uname -r, inside the distribution (uname)', state: m ? 'found' : 'unknown', version: m ? m[1] : null, release: cleanV(r), ...(m ? {} : { why: 'uname printed no version' }) });
  } catch (e) {
    attempt('wsl-kernel', 'wsl-kernel', 'wsl.exe --version, Kernel version, on Windows (wsl-version)', () => {
      const m = /Kernel[^:\n]*:\s*(\d+\.\d+\.\d+(?:\.\d+)?)/i.exec(out(ctx, 'wsl-version'));
      if (!m) throw new Error(`uname: ${why(e)}; wsl.exe --version named no kernel`);
      return { state: 'found', version: m[1] };
    });
  }

  // The distribution: /etc/os-release. Its manifest line is named by its ID (e.g. "ubuntu").
  try {
    const t = out(ctx, 'os-release');
    const field = k => { const m = new RegExp(`^${k}=("?)(.*)\\1\\s*$`, 'm').exec(t); return m ? m[2] : null; };
    const pretty = field('PRETTY_NAME') || field('NAME') || '';
    const id = (field('ID') || pretty.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || null;
    const full = /(\d+\.\d+(?:\.\d+)?)/.exec(field('VERSION') || pretty || '');
    const version = full ? full[1] : cleanV(field('VERSION_ID'));
    put('distribution', { manifestPart: id, source: '/etc/os-release, inside the distribution (os-release)', state: id ? 'found' : 'unknown', id, name: pretty.slice(0, 80) || null, version, ...(id ? {} : { why: 'os-release named no distribution' }) });
  } catch (e) {
    put('distribution', { manifestPart: null, source: '/etc/os-release, inside the distribution (os-release)', state: 'unknown', version: null, why: why(e) });
  }

  // Docker Desktop: its installed version from the Windows registry, and its WSL distribution.
  attempt('docker-desktop', 'docker-desktop', 'the Windows registry, Docker Desktop DisplayVersion (desktop-version), and wsl.exe --list --verbose', () => {
    const r = result(ctx, 'desktop-version');
    const d = (ctx.meta?.distros || []).find(x => x.name === 'docker-desktop');
    const v = r.ok ? (/DisplayVersion\s+REG_SZ\s+(\S+)/.exec(r.out) || [])[1] : null;
    if (!r.ok && !/unable to find/i.test(`${r.err || ''} ${r.detail || ''}`)) throw new Error(`the registry entry could not be read (${r.why})`);
    if (!v && !d) return { state: 'absent', version: null };
    return { state: 'found', version: cleanV(v) };
  });
  return parts;
}

// The rooms (sandboxes) the gateway lists: { state, names, why? }.
export function readRooms(ctx) {
  try { return { state: 'found', names: parseSandboxList(out(ctx, 'sandbox-list')).filter(n => /^[a-z0-9][a-z0-9-]{0,62}$/.test(n)) }; } catch (e) { return { state: 'unknown', names: [], why: why(e) }; }
}

// ---- the parts list ---------------------------------------------------------------------------

// upkeep/manifest.json, read as data: only part, kind, version and room are used.
export function readManifestFile(file) {
  if (statSync(file).size > 1024 * 1024) throw new Error('the parts list is larger than 1 MB');
  const j = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(j?.components)) throw new Error('the parts list has no "components" list');
  return j.components.filter(c => c && typeof c.part === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(c.part)).map(c => ({
    part: c.part, kind: typeof c.kind === 'string' ? c.kind.slice(0, 20) : null,
    version: typeof c.version === 'string' ? cleanV(c.version) : null,
    room: typeof c.room === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(c.room) ? c.room : null,
  }));
}

const sameVersion = (a, b) => {
  const x = String(a).replace(/^v/, '');
  const y = String(b).replace(/^v/, '');
  if (parseVersion(x) && parseVersion(y)) { try { return cmp(x, y) === 0; } catch { /* below */ } }
  return x === y;
};

// -> [{ part, kind: unlisted | missing | differs | unknown, answer, text }]
export function compareManifest(lines, parts, rooms) {
  const items = [];
  const listed = new Set(lines.map(l => l.part));
  for (const [key, p] of Object.entries(parts)) {
    if (p.state !== 'found' || !p.manifestPart || listed.has(p.manifestPart)) continue;
    items.push({ part: p.manifestPart, kind: 'unlisted', answer: 'weak', text: `${key}${p.version ? ` ${p.version}` : ''} is installed (read from ${p.source}), and the parts list does not list it.` });
  }
  for (const line of lines) {
    if (line.kind === 'agent') continue;
    const mine = Object.entries(parts).filter(([, p]) => p.manifestPart === line.part);
    if (!mine.length) {
      // An operating-system line may be the distribution, whose name could not be read.
      const d = parts.distribution;
      if (line.kind === 'os' && d && d.state !== 'found') items.push({ part: line.part, kind: 'unknown', answer: 'unknown', text: `The parts list names ${line.part}; the distribution could not be read (${d.why || 'not read'}), so whether it is installed is not known.` });
      else items.push({ part: line.part, kind: 'unknown', answer: 'unknown', text: `The parts list names ${line.part}; the Inspector does not read that part, so whether it is installed is not known.` });
      continue;
    }
    const found = mine.filter(([, p]) => p.state === 'found');
    if (found.length) {
      for (const [key, p] of found) {
        if (line.version && p.version && !sameVersion(line.version, p.version)) items.push({ part: line.part, kind: 'differs', answer: 'weak', text: `The parts list says ${line.part} is ${line.version}; the Inspector read ${key} ${p.version} (from ${p.source}).` });
      }
      continue;
    }
    if (mine.every(([, p]) => p.state === 'absent')) items.push({ part: line.part, kind: 'missing', answer: 'weak', text: `The parts list names ${line.part}${line.version ? ` ${line.version}` : ''}; the Inspector looked (${mine.map(([, p]) => p.source).join('; ')}) and did not find it.` });
    else items.push({ part: line.part, kind: 'unknown', answer: 'unknown', text: `The parts list names ${line.part}; whether it is installed could not be told: ${mine.map(([, p]) => p.why).filter(Boolean).join('; ') || 'not read'}.` });
  }
  // Rooms: the agent lines name the room in use; every room the gateway lists should be named.
  const named = new Set(lines.filter(l => l.kind === 'agent' && l.room).map(l => l.room));
  if (rooms.state === 'found') {
    for (const n of rooms.names) if (!named.has(n)) items.push({ part: `room ${n}`, kind: 'unlisted', answer: 'weak', text: `The room "${n}" exists (openshell sandbox list), and no agent line of the parts list names it.` });
    for (const n of named) if (!rooms.names.includes(n)) items.push({ part: `room ${n}`, kind: 'missing', answer: 'weak', text: `The parts list names the room "${n}"; the gateway does not list it.` });
  } else if (named.size) {
    items.push({ part: 'rooms', kind: 'unknown', answer: 'unknown', text: `The parts list names the room${named.size === 1 ? '' : 's'} ${[...named].map(n => `"${n}"`).join(', ')}; the sandbox list could not be read (${rooms.why}).` });
  }
  return items;
}
