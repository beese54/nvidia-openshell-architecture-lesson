// Outgoing requests: only to the hosts in watch/commands.json ("requests"), only HTTPS, only GET
// (and POST to the URLs listed there), with no sign-in and a generic client name. Each request
// sends a public product name and version and nothing else. Every request is logged (method and
// URL) for the report. Answers are cached in watch/cache/ (git-ignored); --offline reads only
// that cache and sends nothing. Image registries (requests.registries) have their own narrower
// path below: registry(), used only by watch/lib/registry.mjs.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function makeFeeds({ allow, offline = false, cacheDir, fetchImpl = globalThis.fetch, timeoutMs = 20000, now = () => new Date() }) {
  const log = []; // { method, url, from: network|cache|refused, status?, error? }
  const hosts = new Set(allow.requests?.hosts || []);
  const posts = new Set(allow.requests?.post || []);

  const keyOf = (method, url, body) => {
    const h = createHash('sha256').update(`${method} ${url}\n${body || ''}`).digest('hex').slice(0, 16);
    return `${new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_')}_${h}.json`;
  };

  async function request(method, url, body) {
    let u;
    try { u = new URL(url); } catch { log.push({ method, url, from: 'refused', error: 'not a URL' }); return { ok: false, why: 'refused', detail: 'not a URL' }; }
    if (u.protocol !== 'https:' || !hosts.has(u.hostname) || (method === 'POST' && !posts.has(url)) || !['GET', 'POST'].includes(method)) {
      log.push({ method, url, from: 'refused', error: 'not on the request allow-list' });
      return { ok: false, why: 'refused', detail: `${method} ${u.hostname} is not on the request allow-list in watch/commands.json` };
    }
    const cacheFile = cacheDir ? join(cacheDir, keyOf(method, url, body)) : null;
    if (offline) {
      if (cacheFile && existsSync(cacheFile)) {
        const c = JSON.parse(readFileSync(cacheFile, 'utf8'));
        log.push({ method, url, from: 'cache', status: c.status, fetchedAt: c.fetchedAt });
        return answer(c.status, c.text, 'cache', c.fetchedAt);
      }
      log.push({ method, url, from: 'cache', error: 'not in the offline cache' });
      return { ok: false, why: 'not in the offline cache', detail: 'run once without --offline to fill watch/cache/' };
    }
    const entry = { method, url, from: 'network' };
    log.push(entry);
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      const headers = { 'User-Agent': 'openshell-inspector', Accept: u.hostname === 'api.github.com' ? 'application/vnd.github+json' : 'application/json' };
      if (body) headers['Content-Type'] = 'application/json';
      const res = await fetchImpl(url, { method, headers, body, signal: ctl.signal, redirect: 'follow' });
      clearTimeout(timer);
      const text = await res.text();
      entry.status = res.status;
      const fetchedAt = now().toISOString();
      if (res.ok && cacheFile) {
        mkdirSync(cacheDir, { recursive: true });
        writeFileSync(cacheFile, JSON.stringify({ method, url, status: res.status, fetchedAt, text }));
      }
      if (res.status === 403 || res.status === 429) {
        const limited = /rate limit/i.test(text);
        return { ok: false, why: limited ? 'rate limited' : `refused by the server (HTTP ${res.status})`, status: res.status };
      }
      return answer(res.status, text, 'network', fetchedAt);
    } catch (e) {
      entry.error = e.name === 'AbortError' ? 'timeout' : String(e.message || e).slice(0, 120);
      return { ok: false, why: e.name === 'AbortError' ? 'timeout' : 'no answer', detail: entry.error };
    }
  }

  function answer(status, text, from, fetchedAt) {
    if (status < 200 || status >= 300) return { ok: false, why: `HTTP ${status}`, status, from };
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { ok: true, status, text, json, from, fetchedAt };
  }

  const memo = new Map();
  const once = (method, url, body) => {
    const k = `${method} ${url} ${body || ''}`;
    if (!memo.has(k)) memo.set(k, request(method, url, body));
    return memo.get(k);
  };

  // Registries (watch/commands.json, requests.registries): read-only, anonymous. Only a GET of the
  // listed token endpoint, or a HEAD or GET of /v2/<repository>/manifests/<tag or digest> on a
  // listed host. No redirect is followed, nothing is cached, and nothing is asked offline (a stale
  // digest would look like an answer). The token is sent only to the host that issued it, and is
  // never logged or returned in a log entry.
  const registries = Object.fromEntries(Object.entries(allow.requests?.registries || {}).filter(([h, r]) => h !== 'about' && r && typeof r.token === 'string'));
  const MANIFEST_PATH = /^\/v2\/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*(?:\/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*){0,4}\/manifests\/(?:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|sha256:[0-9a-f]{64})$/;
  async function registry(method, url, { bearer, accept } = {}) {
    let u;
    try { u = new URL(url); } catch { log.push({ method, url, from: 'refused', error: 'not a URL' }); return { ok: false, why: 'refused', detail: 'not a URL' }; }
    const reg = registries[u.hostname];
    const isToken = reg && method === 'GET' && `${u.origin}${u.pathname}` === reg.token && !bearer;
    const isManifest = reg && ['HEAD', 'GET'].includes(method) && MANIFEST_PATH.test(u.pathname) && !u.search;
    if (u.protocol !== 'https:' || u.port || u.username || !reg || !(isToken || isManifest)) {
      log.push({ method, url, from: 'refused', error: 'not on the registry allow-list' });
      return { ok: false, why: 'refused', detail: `${method} ${u.hostname}${u.pathname} is not on the registry allow-list in watch/commands.json` };
    }
    if (offline) {
      log.push({ method, url, from: 'offline', error: 'registries are not asked offline' });
      return { ok: false, why: 'offline: registries are not asked offline' };
    }
    const entry = { method, url, from: 'network' };
    log.push(entry);
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      const headers = { 'User-Agent': 'openshell-inspector', Accept: isToken ? 'application/json' : accept };
      if (isManifest && bearer) headers.Authorization = `Bearer ${bearer}`;
      const res = await fetchImpl(url, { method, headers, signal: ctl.signal, redirect: 'error' });
      const text = method === 'HEAD' ? '' : await res.text();
      clearTimeout(timer);
      entry.status = res.status;
      const header = k => (res.headers && typeof res.headers.get === 'function' ? res.headers.get(k) : null);
      if (res.status < 200 || res.status >= 300) return { ok: false, why: `HTTP ${res.status}`, status: res.status };
      if (text.length > 4 * 1024 * 1024) return { ok: false, why: 'the answer is larger than 4 MB' };
      let json;
      try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
      return { ok: true, status: res.status, text, json, digest: header('docker-content-digest'), contentType: header('content-type') };
    } catch (e) {
      entry.error = e.name === 'AbortError' ? 'timeout' : String(e.message || e).slice(0, 120);
      return { ok: false, why: e.name === 'AbortError' ? 'timeout' : 'no answer', detail: entry.error };
    }
  }

  return {
    get: url => once('GET', url),
    post: (url, obj) => once('POST', url, JSON.stringify(obj)),
    registry,
    registries,
    log,
  };
}
