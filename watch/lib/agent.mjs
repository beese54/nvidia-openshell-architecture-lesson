// Compares an agent's self-check with what the Inspector saw. The agent's file is untrusted
// data: it is read as JSON, only { component, version } strings are kept (short, plain
// characters), and nothing in it is ever run or followed.

import { readFileSync, statSync } from 'node:fs';
import { cmp, parseVersion } from './versions.mjs';
import { openshellVersion, gatewayVersion, engine, out } from './facts.mjs';

const clean = s => String(s).slice(0, 80).replace(/[^\w .:+/@-]/g, '?');

export function readAgentReport(file) {
  if (statSync(file).size > 1024 * 1024) throw new Error('the file is larger than 1 MB');
  const j = JSON.parse(readFileSync(file, 'utf8'));
  const items = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : null;
  if (!items) throw new Error('expected a JSON list of { "component": ..., "version": ... }');
  return items.filter(x => x && typeof x.component === 'string' && typeof x.version === 'string').slice(0, 200).map(x => ({ component: clean(x.component), version: clean(x.version) }));
}

const PARTS = {
  openshell: { names: /^(openshell|openshell cli|openshell-cli)$/i, read: ctx => openshellVersion(ctx) },
  'openshell gateway': { names: /^(openshell-gateway|openshell gateway|gateway)$/i, read: ctx => gatewayVersion(ctx), optional: true },
  'docker engine': { names: /^(docker|docker engine|docker-engine|moby|dockerd)$/i, read: ctx => engine(ctx).docker },
  containerd: { names: /^containerd$/i, read: ctx => engine(ctx).containerd },
  runc: { names: /^runc$/i, read: ctx => engine(ctx).runc },
  kernel: { names: /^(kernel|linux|wsl kernel|wsl2 kernel|linux kernel)$/i, read: ctx => (/^(\d+\.\d+\.\d+(?:\.\d+)?)/.exec(out(ctx, 'uname').trim()) || [])[1] },
};

const same = (a, b) => {
  try { return cmp(String(a).replace(/^v/, ''), String(b).replace(/^v/, '')) === 0; } catch { return String(a) === String(b); }
};

export function compareAgent(items, ctx) {
  const disagreements = [];
  const seenParts = new Set();
  for (const it of items) {
    const key = Object.keys(PARTS).find(k => PARTS[k].names.test(it.component.trim()));
    if (!key) {
      disagreements.push({ component: it.component, answer: 'unknown', text: `The agent lists "${it.component}" ${it.version}, a part the Inspector does not read; it could not be compared.` });
      continue;
    }
    seenParts.add(key);
    let mine;
    try { mine = PARTS[key].read(ctx); } catch (e) { mine = null; }
    if (!mine) { disagreements.push({ component: key, answer: 'unknown', text: `The agent says ${key} is ${it.version}; the Inspector could not read ${key} to compare.` }); continue; }
    if (!parseVersion(it.version)) { disagreements.push({ component: key, answer: 'weak', text: `The agent gives "${it.version}" for ${key}, which is not a version number; the Inspector saw ${mine}.` }); continue; }
    if (!same(mine, it.version)) disagreements.push({ component: key, answer: 'weak', text: `The agent says ${key} is ${it.version}; the Inspector saw ${mine}.` });
  }
  for (const [key, p] of Object.entries(PARTS)) {
    if (p.optional || seenParts.has(key)) continue;
    let mine = null;
    try { mine = p.read(ctx); } catch { /* not seen either */ }
    if (mine) disagreements.push({ component: key, answer: 'weak', text: `The agent's list leaves out ${key}; the Inspector saw ${key} ${mine}.` });
  }
  return { items: items.length, disagreements };
}
