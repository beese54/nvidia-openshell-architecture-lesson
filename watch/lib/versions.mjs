// Version numbers, advisory ranges, and the "installed versus current" assessment for each part,
// asked of each project's own release list and advisory list first and OSV second (VS3, VS24,
// VS27, VS28, VS32, VS105, VS140 to VS143). The words follow the corrected VS rows: "in the
// stated range" is about version numbers only; it is not "affected".

export const SOURCES = {
  openshell: {
    label: 'OpenShell',
    releases: 'https://api.github.com/repos/ai-openshell/openshell/releases?per_page=100',
    advisories: 'https://api.github.com/repos/ai-openshell/openshell/security-advisories?per_page=100',
    tag: /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/,
  },
  docker: {
    label: 'Docker Engine',
    releases: 'https://api.github.com/repos/moby/moby/releases?per_page=100',
    advisories: 'https://api.github.com/repos/moby/moby/security-advisories?per_page=100',
    branches: 'https://raw.githubusercontent.com/moby/moby/master/project/BRANCHES-AND-TAGS.md',
    tag: /^docker-v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/,
    // Ranges under these names count Docker Engine versions; github.com/moby/moby/v2 counts module versions.
    pkg: /^(Docker Engine|docker-ce|docker|Moby.*|github\.com\/docker\/docker(\/.*)?)$/i,
  },
  containerd: {
    label: 'containerd',
    releases: 'https://api.github.com/repos/containerd/containerd/releases?per_page=100',
    advisories: 'https://api.github.com/repos/containerd/containerd/security-advisories?per_page=100',
    tag: /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/,
    pkg: /^(|containerd|github\.com\/containerd\/containerd(\/v2)?)$/i,
    osv: v => ({ name: parseVersion(v).nums[0] >= 2 ? 'github.com/containerd/containerd/v2' : 'github.com/containerd/containerd', ecosystem: 'Go' }),
  },
  runc: {
    label: 'runc',
    releases: 'https://api.github.com/repos/opencontainers/runc/releases?per_page=100',
    advisories: 'https://api.github.com/repos/opencontainers/runc/security-advisories?per_page=100',
    tag: /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/,
    pkg: /^(|runc|github\.com\/opencontainers\/runc)$/i,
    osv: () => ({ name: 'github.com/opencontainers/runc', ecosystem: 'Go' }),
    library: {
      module: 'github.com/moby/sys/user',
      goMod: tag => `https://raw.githubusercontent.com/opencontainers/runc/${tag}/go.mod`,
      advisories: 'https://api.github.com/repos/moby/sys/security-advisories?per_page=100',
    },
  },
  kernel: {
    label: 'WSL 2 kernel',
    releases: 'https://api.github.com/repos/microsoft/WSL2-Linux-Kernel/releases?per_page=30',
    wsl: 'https://api.github.com/repos/microsoft/WSL/releases?per_page=30',
    upstream: 'https://www.kernel.org/releases.json',
    tag: /^linux-msft-wsl-(\d+\.\d+\.\d+(?:\.\d+)?)$/,
  },
  osv: 'https://api.osv.dev/v1/querybatch',
};

// ---- version numbers ------------------------------------------------------------------------

export function parseVersion(s) {
  const m = /^v?(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?/.exec(String(s).trim());
  if (!m) return null;
  return { nums: m[1].split('.').map(Number), pre: m[2] || null, text: String(s).trim().replace(/^v/, '') };
}

export function cmp(a, b) {
  const x = typeof a === 'string' ? parseVersion(a) : a;
  const y = typeof b === 'string' ? parseVersion(b) : b;
  if (!x || !y) throw new Error(`cannot compare versions "${a}" and "${b}"`);
  const n = Math.max(x.nums.length, y.nums.length);
  for (let i = 0; i < n; i++) {
    const d = (x.nums[i] || 0) - (y.nums[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  if (x.pre && !y.pre) return -1;
  if (!x.pre && y.pre) return 1;
  if (x.pre && y.pre) return x.pre < y.pre ? -1 : x.pre > y.pre ? 1 : 0;
  return 0;
}

const line = (v, parts = 2) => (typeof v === 'string' ? parseVersion(v) : v).nums.slice(0, parts).join('.');

// ---- advisory ranges ------------------------------------------------------------------------
// GitHub writes ranges such as ">= 0.1.0, <= 0.1.7", "< 29.8.2", "<= 25.0.18, 26.0.0 - 29.7.9",
// ">= 1.5.0-rc.1, < 1.5.3", "<= v0.5.0" or "N/A". A comma joins a lower bound to the upper bound
// that follows it; an upper bound with no lower bound before it, an "a - b" pair and an "= a"
// each stand alone. A version is in the range if it is in any of the groups.

export function parseRange(text) {
  if (!text || /^\s*(n\/a|none|unknown)?\s*$/i.test(text)) return null;
  // Also seen: ">= 2.0.0 < 2.0.13, 2.4.0" (no comma inside a pair; a bare version is one release).
  const flat = text.replace(/v?(\d[\w.+]*(?:-[A-Za-z][\w.]*)?)\s*-\s*v?(\d[\w.+]*(?:-[A-Za-z][\w.]*)?)/g, '>= $1 <= $2');
  const tokens = [...flat.matchAll(/(>=|<=|>|<|=)?\s*v?(\d[\w.+]*(?:-[A-Za-z][\w.]*)?)/g)];
  if (!tokens.length || flat.replace(/(>=|<=|>|<|=)?\s*v?(\d[\w.+]*(?:-[A-Za-z][\w.]*)?)/g, '').replace(/[\s,|]/g, '')) return null;
  const groups = [];
  let cur = null;
  for (const [, opRaw, v] of tokens) {
    const op = opRaw || '=';
    if (op === '>' || op === '>=') { cur = [[op, v]]; groups.push(cur); } else if ((op === '<' || op === '<=') && cur && cur.length === 1) { cur.push([op, v]); cur = null; } else { groups.push([[op, v]]); cur = null; }
  }
  return groups.length ? groups : null;
}

export function inRange(version, text) {
  const groups = parseRange(text);
  if (!groups) return null; // not stated
  return groups.some(g => g.every(([op, v]) => {
    const c = cmp(version, v);
    return op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : c === 0;
  }));
}

function lowestBound(text) {
  const groups = parseRange(text);
  if (!groups) return null;
  const lows = groups.map(g => g.find(([op]) => op === '>=' || op === '>' || op === '=')).filter(Boolean).map(([, v]) => v);
  if (lows.length < groups.length) return null; // a group with no lower bound reaches down to 0
  return lows.sort(cmp)[0];
}

const FIRST_UNKNOWN = /first affected (release|version) is unknown|earlier releases:\s*unknown/i;

// ---- one part ----------------------------------------------------------------------------------

// feeds: the object from makeFeeds. installed: the version string. Returns an assessment that
// says only what the answering sources say, and which sources answered.
export async function assess(key, installedRaw, feeds) {
  const src = SOURCES[key];
  const installed = String(installedRaw || '').trim().replace(/^v/, '');
  const out = { part: src.label, installed, sources: [], inRange: [], outsideFirstUnknown: [], rangeNotStated: [], newest: null, newestOnLine: null, behind: null, leftOpenByLinePatch: [], leftOpenByNewest: [], namedLater: [], library: null };
  if (!parseVersion(installed)) throw new Error(`the installed ${src.label} version "${installed}" could not be read`);

  const rel = await feeds.get(src.releases);
  out.sources.push({ name: `${src.label} release list`, url: src.releases, answered: rel.ok, why: rel.ok ? undefined : rel.why });
  let releases = [];
  if (rel.ok && Array.isArray(rel.json)) {
    releases = rel.json.filter(r => !r.draft && !r.prerelease).map(r => {
      const m = src.tag.exec(r.tag_name || '');
      return m ? { version: m[1], date: (r.published_at || '').slice(0, 10), body: r.body || '' } : null;
    }).filter(r => r && !parseVersion(r.version).pre).sort((a, b) => cmp(b.version, a.version));
    if (releases.length) {
      out.newest = releases[0];
      out.newestOnLine = releases.find(r => line(r.version) === line(installed)) || null;
      out.behind = cmp(installed, releases[0].version) < 0;
      out.installedDate = releases.find(r => cmp(r.version, installed) === 0)?.date || null;
      out.releasesBehind = releases.filter(r => cmp(r.version, installed) > 0).length;
    }
  }

  if (src.advisories) {
    const adv = await feeds.get(src.advisories);
    out.sources.push({ name: `${src.label} repository advisories`, url: src.advisories, answered: adv.ok && Array.isArray(adv.json), why: adv.ok ? undefined : adv.why, count: Array.isArray(adv.json) ? adv.json.length : undefined });
    if (adv.ok && Array.isArray(adv.json)) {
      for (const a of adv.json) {
        if (a.state && a.state !== 'published') continue;
        const vulns = (a.vulnerabilities || []).filter(v => !src.pkg || src.pkg.test((v.package?.name || '').trim()));
        if (!vulns.length) continue; // about another product the project also publishes for
        const ranges = vulns.map(v => v.vulnerable_version_range).filter(Boolean);
        const item = { id: a.ghsa_id, cve: a.cve_id || null, severity: a.severity || null, summary: (a.summary || '').slice(0, 140), published: (a.published_at || '').slice(0, 10), range: ranges.join(' | '), fixed: vulns.map(v => v.patched_versions).filter(Boolean).join(', ') || null };
        // A range with no upper bound but a stated fix: past the fix on the same line, or past
        // every fix, counts as outside (e.g. ">= 1.12" fixed in 23.0.3).
        const patched = (item.fixed || '').split(',').map(s => s.trim().replace(/^>=?\s*/, '')).filter(p => parseVersion(p) && !parseVersion(p).pre);
        const pastFix = v => {
          const sameLine = patched.filter(p => line(p) === line(v));
          return sameLine.length ? sameLine.some(p => cmp(v, p) >= 0) : patched.length > 0 && patched.every(p => cmp(v, p) >= 0);
        };
        const hitsFor = v => ranges.map(r => { const h = inRange(v, r); return h === true && pastFix(v) ? false : h; });
        const hits = hitsFor(installed);
        if (hits.some(h => h === true)) {
          out.inRange.push(item);
          if (out.newestOnLine && hitsFor(out.newestOnLine.version).some(h => h === true)) out.leftOpenByLinePatch.push(item);
          if (out.newest && hitsFor(out.newest.version).some(h => h === true)) out.leftOpenByNewest.push(item);
        } else if (!ranges.length || hits.every(h => h === null)) {
          out.rangeNotStated.push(item);
        } else if (FIRST_UNKNOWN.test(a.description || '') && ranges.some(r => { const lo = lowestBound(r); return lo && cmp(installed, lo) < 0; })) {
          out.outsideFirstUnknown.push(item);
        }
      }
      // The advisory's own text can confirm less than its version field (VS137).
      for (const item of out.inRange) {
        const a = adv.json.find(x => x.ghsa_id === item.id);
        if (a && FIRST_UNKNOWN.test(a.description || '')) item.textSaysEarlierUnknown = true;
      }
    }
  }

  // Docker: CVE ids that later release notes name as fixed (VS121 to VS129). Not "affected".
  if (key === 'docker' && releases.length) {
    const advIds = new Set(out.inRange.map(a => a.cve).filter(Boolean));
    const ids = new Set();
    for (const r of releases) if (cmp(r.version, installed) > 0) for (const m of r.body.matchAll(/CVE-\d{4}-\d{4,}/g)) if (!advIds.has(m[0])) ids.add(m[0]);
    out.namedLater = [...ids].sort();
  }

  if (src.osv) {
    const q = await feeds.post(SOURCES.osv, { queries: [{ package: src.osv(installed), version: installed.replace(/^v/, '') }] });
    const found = q.ok && q.json?.results ? (q.json.results[0]?.vulns || []).map(v => v.id) : null;
    out.sources.push({ name: 'OSV, asked by version', url: SOURCES.osv, answered: Boolean(q.ok && q.json?.results), why: q.ok ? undefined : q.why, found });
    if (found) {
      const known = new Set(out.inRange.map(a => a.id));
      out.osvOnly = found.filter(id => !known.has(id));
      out.osvMissing = out.inRange.map(a => a.id).filter(id => !found.includes(id));
    }
  }

  if (src.library) out.library = await assessLibrary(src, installed, out, feeds);
  return out;
}

// runc pins moby/sys/user; a newer runc patch may pin the same library (VS132 to VS136).
async function assessLibrary(src, installed, out, feeds) {
  const lib = src.library;
  const res = { module: lib.module, sources: [], pins: {}, open: [], closedBy: null };
  const tags = [installed, out.newestOnLine?.version, out.newest?.version].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const v of tags) {
    const url = lib.goMod(`v${v.replace(/^v/, '')}`);
    const r = await feeds.get(url);
    res.sources.push({ name: `runc ${v} go.mod`, url, answered: r.ok });
    if (r.ok) {
      const m = new RegExp(`^\\s*${lib.module.replace(/[./]/g, '\\$&')}\\s+v?(\\S+)`, 'm').exec(r.text);
      res.pins[v] = m ? m[1] : null;
    }
  }
  const adv = await feeds.get(lib.advisories);
  res.sources.push({ name: 'moby/sys repository advisories', url: lib.advisories, answered: adv.ok && Array.isArray(adv.json) });
  if (!(adv.ok && Array.isArray(adv.json)) || !res.pins[installed]) return res;
  const advOf = v => adv.json.filter(a => (a.vulnerabilities || []).some(x => (!x.package?.name || x.package.name === lib.module) && inRange(v, x.vulnerable_version_range) === true))
    .map(a => ({ id: a.ghsa_id, cve: a.cve_id || null, severity: a.severity || null, summary: (a.summary || '').slice(0, 140) }));
  res.open = advOf(res.pins[installed]);
  for (const v of tags.slice(1)) {
    if (res.pins[v] && !advOf(res.pins[v]).length && !res.closedBy) res.closedBy = v;
    res[`openAt_${v}`] = res.pins[v] ? advOf(res.pins[v]).map(a => a.id) : null;
  }
  return res;
}

// The WSL kernel: newest tag on the same series, the WSL release that ships it, and upstream.
export async function assessKernel(unameR, feeds) {
  const src = SOURCES.kernel;
  const m = /^(\d+\.\d+\.\d+(?:\.\d+)?)/.exec(unameR || '');
  if (!m) throw new Error(`the kernel version "${unameR}" could not be read`);
  const installed = m[1];
  const out = { part: src.label, installed, isWsl: /microsoft/i.test(unameR), sources: [], newest: null, newestOnLine: null, behind: null, stableWsl: null, upstream: null };
  const rel = await feeds.get(src.releases);
  out.sources.push({ name: 'WSL2-Linux-Kernel release list', url: src.releases, answered: rel.ok });
  if (rel.ok && Array.isArray(rel.json)) {
    const vs = rel.json.filter(r => !r.draft).map(r => { const t = src.tag.exec(r.tag_name || ''); return t ? { version: t[1], date: (r.published_at || '').slice(0, 10) } : null; }).filter(Boolean).sort((a, b) => cmp(b.version, a.version));
    out.newest = vs[0] || null;
    out.newestOnLine = vs.find(v => line(v.version) === line(installed)) || null;
    out.behind = out.newestOnLine ? cmp(installed, out.newestOnLine.version) < 0 : null;
    out.tagsBehind = vs.filter(v => line(v.version) === line(installed) && cmp(v.version, installed) > 0).length;
  }
  const wsl = await feeds.get(src.wsl);
  out.sources.push({ name: 'WSL release list', url: src.wsl, answered: wsl.ok });
  if (wsl.ok && Array.isArray(wsl.json)) {
    const kernelOf = body => (/Kernel[^\n]*?(\d+\.\d+\.\d+\.\d+)/i.exec(body || '') || [])[1] || null;
    const stable = wsl.json.find(r => !r.draft && !r.prerelease);
    if (stable) out.stableWsl = { version: stable.tag_name, kernel: kernelOf(stable.body) };
    if (out.newestOnLine) {
      const ships = wsl.json.find(r => kernelOf(r.body) === out.newestOnLine.version);
      if (ships) out.newestShippedIn = { version: ships.tag_name, prerelease: Boolean(ships.prerelease) };
    }
  }
  const up = await feeds.get(src.upstream);
  out.sources.push({ name: 'kernel.org releases.json', url: src.upstream, answered: up.ok });
  if (up.ok && Array.isArray(up.json?.releases)) {
    const r = up.json.releases.find(x => line(x.version || '0') === line(installed));
    if (r) out.upstream = { version: r.version, date: r.released?.isodate || null, moniker: r.moniker, eol: Boolean(r.iseol) };
  }
  return out;
}

// Moby's branch table: is the installed engine's major branch Maintained? (VS25)
export async function dockerBranch(installed, feeds) {
  const r = await feeds.get(SOURCES.docker.branches);
  if (!r.ok) return { answered: false, why: r.why, url: SOURCES.docker.branches };
  const major = parseVersion(installed).nums[0];
  const row = r.text.split(/\r?\n/).find(l => /^\|/.test(l) && l.split("|")[1]?.trim() === `docker-${major}.x`);
  const state = row ? (/\b(Maintained|Unmaintained|Active|End of Life|EOL)\b/i.exec(row) || [])[1] || null : null;
  return { answered: true, url: SOURCES.docker.branches, branch: `docker-${major}.x`, state };
}
