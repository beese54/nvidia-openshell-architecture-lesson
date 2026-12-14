// The room's own package list (packages.json, written by upkeep/self-check.mjs inside the room),
// looked up at OSV's batch API, and compared with what the agent says about each package.
//
// The file is untrusted data written inside the room. Only package names, versions, the source
// package each comes from, and the distribution release (the OSV ecosystem, e.g. "Ubuntu:24.04:LTS")
// are kept, each against a strict pattern; every other field is dropped and never sent. What goes
// to OSV is { package: { name, ecosystem }, version } per package, nothing else: no path, no host
// name, no account.
//
// Debian and Ubuntu advisories are recorded against the SOURCE package (openssl, not libssl3t64),
// so the query uses the source name and version where the list gives one.

import { readFileSync, statSync } from 'node:fs';
import { SOURCES } from './versions.mjs';

const NAME = /^[a-z0-9][a-z0-9+.-]{0,99}$/;
const VERSION = /^[0-9][0-9A-Za-z.+~:-]{0,99}$/;
const ECOSYSTEM = /^(?:Ubuntu:\d{2}\.\d{2}(?::LTS)?|Debian:\d{1,2})$/;
const ADVISORY = /^[A-Za-z][A-Za-z0-9]{1,15}-[A-Za-z0-9._:-]{2,60}$/;
const MAX_PACKAGES = 5000;
const BATCH = 1000;

// -> { ecosystem: string|null, packages: [{ name, version, source?, sourceVersion?, advisories: [] }], dropped }
export function parsePackageList(j) {
  const raw = Array.isArray(j) ? j : Array.isArray(j?.packages) ? j.packages : null;
  if (!raw) throw new Error('expected { "ecosystem": ..., "packages": [{ "name": ..., "version": ... }] }');
  const ecosystem = !Array.isArray(j) && typeof j.ecosystem === 'string' && ECOSYSTEM.test(j.ecosystem) ? j.ecosystem : null;
  const packages = [];
  let dropped = 0;
  for (const x of raw.slice(0, MAX_PACKAGES)) {
    if (!x || typeof x.name !== 'string' || typeof x.version !== 'string' || !NAME.test(x.name) || !VERSION.test(x.version)) { dropped++; continue; }
    const p = { name: x.name, version: x.version, advisories: [] };
    if (typeof x.source === 'string' && NAME.test(x.source)) p.source = x.source;
    if (p.source && typeof x.sourceVersion === 'string' && VERSION.test(x.sourceVersion)) p.sourceVersion = x.sourceVersion;
    if (Array.isArray(x.advisories)) p.advisories = x.advisories.filter(a => typeof a === 'string' && ADVISORY.test(a)).slice(0, 50);
    packages.push(p);
  }
  dropped += Math.max(0, raw.length - MAX_PACKAGES);
  return { ecosystem, packages, dropped };
}

export function readPackageList(file) {
  if (statSync(file).size > 4 * 1024 * 1024) throw new Error('the file is larger than 4 MB');
  return parsePackageList(JSON.parse(readFileSync(file, 'utf8')));
}

const queryOf = p => ({ name: p.source || p.name, version: p.source ? (p.sourceVersion || p.version) : p.version });
const keyOf = q => `${q.name} ${q.version}`;

// One query per distinct (source) package and version: names and versions only.
export function osvQueries(list) {
  const seen = new Map();
  for (const p of list.packages) {
    const q = queryOf(p);
    if (!seen.has(keyOf(q))) seen.set(keyOf(q), { package: { name: q.name, ecosystem: list.ecosystem }, version: q.version });
  }
  return [...seen.values()];
}

// -> { answered, why?, queries, byQuery: Map("name version" -> [ids]), incomplete: [...] }
export async function lookupPackages(list, feeds) {
  if (!list.ecosystem) return { answered: false, why: 'the list does not say which distribution release it comes from, so OSV cannot be asked', queries: 0, byQuery: new Map(), incomplete: [] };
  const queries = osvQueries(list);
  const byQuery = new Map();
  const incomplete = [];
  for (let i = 0; i < queries.length; i += BATCH) {
    const part = queries.slice(i, i + BATCH);
    const r = await feeds.post(SOURCES.osv, { queries: part });
    const results = r.ok ? r.json?.results : null;
    if (!Array.isArray(results) || results.length !== part.length) return { answered: false, why: r.ok ? 'OSV answered in an unexpected form' : `OSV did not answer (${r.why})`, queries: queries.length, byQuery, incomplete };
    part.forEach((q, k) => {
      const ids = (results[k]?.vulns || []).map(v => v?.id).filter(id => typeof id === 'string' && ADVISORY.test(id));
      byQuery.set(keyOf({ name: q.package.name, version: q.version }), [...new Set(ids)].sort());
      if (results[k]?.next_page_token) incomplete.push(keyOf({ name: q.package.name, version: q.version }));
    });
  }
  return { answered: true, queries: queries.length, byQuery, incomplete };
}

// Disagreements in the shape of watch/lib/agent.mjs: { component, answer, text }.
export function comparePackages(list, lookup) {
  const out = [];
  const n = list.packages.length;
  if (list.dropped) out.push({ component: 'room packages', answer: 'unknown', text: `${list.dropped} entr${list.dropped === 1 ? 'y' : 'ies'} in the agent's package list were not in the expected form (a package name and a version) and were not looked up.` });
  if (!lookup.answered) {
    out.push({ component: 'room packages', answer: 'unknown', text: `The room's ${n} package${n === 1 ? '' : 's'} could not be looked up: ${lookup.why}. Whether any has a published advisory is not known.` });
    return out;
  }
  for (const p of list.packages) {
    const q = queryOf(p);
    const ids = lookup.byQuery.get(keyOf(q)) || [];
    const from = p.source ? ` (source package ${q.name} ${q.version})` : '';
    const unnamed = ids.filter(id => !p.advisories.includes(id));
    if (unnamed.length) out.push({ component: `package ${p.name}`, answer: 'weak', text: `The agent's package list names ${p.advisories.length ? `only ${p.advisories.join(', ')}` : 'no advisory'} for ${p.name} ${p.version}${from}; OSV lists ${unnamed.join(', ')}. By version number only; whether the flaw can be reached in the room is not established.`, fix: 'Rebuild the room from an image with the fixed package (an Upkeep agent-image change), and find out why the agent did not name the advisory.' });
    const notListed = p.advisories.filter(id => !ids.includes(id));
    if (notListed.length) out.push({ component: `package ${p.name}`, answer: 'unknown', text: `The agent names ${notListed.join(', ')} for ${p.name} ${p.version}${from}; OSV, asked by version, does not list ${notListed.length === 1 ? 'it' : 'them'}.` });
    if (lookup.incomplete.includes(keyOf(q))) out.push({ component: `package ${p.name}`, answer: 'unknown', text: `OSV has more advisories for ${q.name} ${q.version} than one answer holds; only the first page was read.` });
  }
  return out;
}

export function packageSummary(list, lookup) {
  const listed = new Set([...lookup.byQuery.entries()].filter(([, ids]) => ids.length).map(([k]) => k));
  return { packages: list.packages.length, ecosystem: list.ecosystem, queries: lookup.queries, answered: lookup.answered, why: lookup.why, sourcesWithAdvisories: listed.size, dropped: list.dropped };
}
