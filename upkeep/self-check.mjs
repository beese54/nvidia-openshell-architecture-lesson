#!/usr/bin/env node
// The self-check that runs INSIDE the agent's room, under upkeep/policy/self-check.yaml.
//
// It reads: a read-only COPY of the manifest (/opt/upkeep/manifest.json), the room's own package
// list (/var/lib/dpkg/status), and each project's release list and advisory list on GitHub, with
// GET only, through the room's one network rule.
// It writes: three files into its own workspace (/sandbox/upkeep-out) and nowhere else:
//   proposal.json      a list of { part, from, to, advisories } and nothing more: no command, no
//                      path, no reason text. The steps for each part live outside the room.
//   agent-report.json  [{ component, version }] as the agent read them, for the Inspector's
//                      --agent-report comparison.
//   packages.json      { ecosystem, packages: [{ name, version, source?, sourceVersion? }] }: the
//                      room's own package names and versions, the source package each is built
//                      from, and the distribution release as OSV names it (from /etc/os-release),
//                      for the Inspector outside the room (--agent-packages). It looks them up at
//                      OSV by name and version only; this room cannot (OSV needs a POST, which the
//                      one rule does not allow), so the list names no advisory for any package, and
//                      every advisory OSV lists becomes a finding for you to read.
// It has no way to apply anything: it starts no program, and it cannot write outside its workspace
// (tools/check-upkeep.mjs checks this file for both; the policy closes everything else).
//
// It is written on its own, without the Inspector's code, so that the Inspector's second opinion is
// a separate implementation and a disagreement between the two means something.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKSPACE = '/sandbox/upkeep-out';
const OUTPUTS = new Set(['proposal.json', 'agent-report.json', 'packages.json']);
const MANIFEST_COPY = '/opt/upkeep/manifest.json';
const PACKAGE_LIST = '/var/lib/dpkg/status';
const OS_RELEASE = '/etc/os-release';
const HOSTS = new Set(['api.github.com']);

const PROJECTS = {
  openshell: { repo: 'ai-openshell/openshell', tag: /^v(\d+\.\d+\.\d+)$/, pkg: /openshell/i },
  'docker-engine': { repo: 'moby/moby', tag: /^docker-v(\d+\.\d+\.\d+)$/, pkg: /^(docker engine|docker-ce|docker|moby.*|github\.com\/docker\/docker(\/.*)?)$/i },
  containerd: { repo: 'containerd/containerd', tag: /^v(\d+\.\d+\.\d+)$/, pkg: /^(|containerd|github\.com\/containerd\/containerd(\/v2)?)$/i },
  runc: { repo: 'opencontainers/runc', tag: /^v(\d+\.\d+\.\d+)$/, pkg: /^(|runc|github\.com\/opencontainers\/runc)$/i },
};

// ---- versions and ranges (a small, separate implementation) ---------------------------------------

const nums = v => String(v).replace(/^v/, '').split(/[-+]/)[0].split('.').map(n => Number(n) || 0);
const pre = v => /-/.test(String(v).replace(/^v/, ''));
export function compare(a, b) {
  const x = nums(a), y = nums(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return pre(a) === pre(b) ? 0 : pre(a) ? -1 : 1;
}
// ">= 1.5.0-rc.1, < 1.5.3", "<= 25.0.18, 26.0.0 - 29.7.9", "< 29.8.2"; groups joined by "|" or ","
export function within(version, range) {
  if (!range || /^\s*n\/a\s*$/i.test(range)) return false;
  const text = range.replace(/v?(\d[\w.]*)\s+-\s+v?(\d[\w.]*)/g, '>= $1 <= $2');
  const tokens = [...text.matchAll(/(>=|<=|>|<|=)?\s*v?(\d[\w.]*(?:-[A-Za-z][\w.]*)?)/g)].map(m => [m[1] || '=', m[2]]);
  const groups = [];
  let open = null;
  for (const [op, v] of tokens) {
    if (op[0] === '>') { open = [[op, v]]; groups.push(open); } else if (op[0] === '<' && open && open.length === 1) { open.push([op, v]); open = null; } else { groups.push([[op, v]]); open = null; }
  }
  const ok = ([op, v]) => { const c = compare(version, v); return op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : c === 0; };
  return groups.some(g => g.every(ok));
}

// ---- the one network path: GET to the allowed host, nothing else -----------------------------------

async function getJson(url, fetchImpl) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) throw new Error('not an allowed address');
  const res = await fetchImpl(url, { method: 'GET', headers: { 'User-Agent': 'upkeep-self-check', Accept: 'application/vnd.github+json' } });
  if (res.status !== 200) return null;
  try { return JSON.parse(await res.text()); } catch { return null; }
}

// ---- the check --------------------------------------------------------------------------------------

export async function check({ manifest, fetchImpl = globalThis.fetch }) {
  const proposals = [];
  const agentReport = [];
  for (const c of manifest.components || []) {
    if (typeof c.part !== 'string' || typeof c.version !== 'string') continue;
    agentReport.push({ component: c.part === 'docker-engine' ? 'docker engine' : c.part === 'wsl-kernel' ? 'kernel' : c.part, version: c.version });
    const proj = PROJECTS[c.part];
    if (!proj || !/^\d+\.\d+\.\d+$/.test(c.version)) continue;
    const releases = await getJson(`https://api.github.com/repos/${proj.repo}/releases?per_page=100`, fetchImpl);
    const advisories = await getJson(`https://api.github.com/repos/${proj.repo}/security-advisories?per_page=100`, fetchImpl);
    if (!Array.isArray(releases) || !Array.isArray(advisories)) continue;
    const versions = releases.filter(r => !r.draft && !r.prerelease).map(r => (proj.tag.exec(r.tag_name || '') || [])[1]).filter(Boolean).sort(compare);
    const fixedAt = (a, v) => {
      const vs = (a.vulnerabilities || []).filter(x => proj.pkg.test(String(x.package?.name || '')));
      if (!vs.length) return null;
      const hit = vs.some(x => within(v, x.vulnerable_version_range));
      const patched = vs.flatMap(x => String(x.patched_versions || '').split(',')).map(s => s.trim().replace(/^>=?\s*/, '')).filter(s => /^\d/.test(s));
      const sameLine = patched.filter(p => nums(p).slice(0, 2).join('.') === nums(v).slice(0, 2).join('.'));
      const past = sameLine.length ? sameLine.some(p => compare(v, p) >= 0) : patched.length > 0 && patched.every(p => compare(v, p) >= 0);
      return hit && !past;
    };
    const open = advisories.filter(a => (!a.state || a.state === 'published') && /^GHSA-/.test(a.ghsa_id || '') && fixedAt(a, c.version));
    if (!open.length) continue;
    const newer = versions.filter(v => compare(v, c.version) > 0);
    const line = newer.filter(v => nums(v).slice(0, 2).join('.') === nums(c.version).slice(0, 2).join('.'));
    const closes = v => open.filter(a => !fixedAt(a, v)).map(a => a.ghsa_id);
    const to = [line[line.length - 1], newer[newer.length - 1]].find(v => v && closes(v).length);
    if (to) proposals.push({ part: c.part, from: c.version, to, advisories: closes(to) });
  }
  return { proposals, agentReport };
}

export function readPackages(text) {
  const out = [];
  for (const block of String(text).split(/\n\n+/)) {
    const name = /^Package:\s*(\S+)/m.exec(block);
    const ver = /^Version:\s*(\S+)/m.exec(block);
    if (!name || !ver || !/install ok installed/.test(block)) continue;
    const p = { name: name[1].slice(0, 100), version: ver[1].slice(0, 100) };
    // "Source: openssl" or "Source: openssl (3.0.13-0ubuntu3.4)": advisories are filed under it.
    const src = /^Source:\s*(\S+)(?:\s+\(([^)\s]+)\))?/m.exec(block);
    if (src) { p.source = src[1].slice(0, 100); if (src[2]) p.sourceVersion = src[2].slice(0, 100); }
    out.push(p);
  }
  return out.slice(0, 5000);
}

// The distribution release, as OSV names its ecosystem: "Ubuntu:24.04:LTS", "Ubuntu:24.10",
// "Debian:12"; null for anything else.
export function readEcosystem(text) {
  const field = k => (new RegExp(`^${k}=("?)([^"\n]*)\\1\\s*$`, 'm').exec(String(text)) || [])[2] || '';
  const id = field('ID').toLowerCase();
  const v = field('VERSION_ID');
  if (id === 'ubuntu' && /^\d{2}\.\d{2}$/.test(v)) return `Ubuntu:${v}${/LTS/.test(field('VERSION')) ? ':LTS' : ''}`;
  if (id === 'debian' && /^\d{1,2}$/.test(v)) return `Debian:${v}`;
  return null;
}

// The only place this file writes: a fixed name inside the fixed workspace.
function writeOut(name, value) {
  if (!OUTPUTS.has(name)) throw new Error('not an output of the self-check');
  writeFileSync(join(WORKSPACE, name), JSON.stringify(value, null, 1) + '\n');
}

async function main() {
  const manifest = JSON.parse(readFileSync(MANIFEST_COPY, 'utf8'));
  let packages = [];
  let ecosystem = null;
  try { packages = readPackages(readFileSync(PACKAGE_LIST, 'utf8')); } catch { /* no package list in this image */ }
  try { ecosystem = readEcosystem(readFileSync(OS_RELEASE, 'utf8')); } catch { /* not known; the Inspector then says it cannot look the packages up */ }
  const { proposals, agentReport } = await check({ manifest });
  writeOut('proposal.json', proposals);
  writeOut('agent-report.json', agentReport);
  writeOut('packages.json', { ecosystem, packages });
  console.log(`${proposals.length} proposal(s) written to ${WORKSPACE}/proposal.json.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(e => { console.error(e.message); process.exit(1); });
