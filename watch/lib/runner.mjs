// The only way the Inspector runs a command. It runs a command only by its id in
// watch/commands.json, fills placeholders only with values that match their patterns, never
// uses a shell, and gives every command a time limit. It never throws: a refused, failed or
// timed-out command comes back as { ok: false, why }, and the checks turn that into "unknown".

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const PROGRAMS = {
  windows: new Set(['wsl.exe', 'reg.exe']),
  wsl: new Set(['printenv', 'id', 'uname', 'cat', 'openshell', 'dpkg-query', 'stat', 'systemctl', 'ps', 'find', 'grep', 'getent', 'curl', 'ss', 'sha256sum']),
};

// Load and audit the allow-list. Throws if the list itself breaks the read-only rules, so a bad
// edit to commands.json stops the Inspector before it runs anything.
export function loadAllowList(source) {
  const list = typeof source === 'string' ? JSON.parse(readFileSync(source, 'utf8')) : source;
  const problems = [];
  const forbidden = new Set(list.forbiddenWords || []);
  const except = list.forbiddenWordsExceptions || {};
  const audit = (name, argv) => {
    const ok = new Set(except[name] || []);
    for (const w of argv) if (forbidden.has(w) && !ok.has(w)) problems.push(`${name}: "${w}" is a word that changes something`);
  };
  if (!Array.isArray(list.wslPrefix) || list.wslPrefix[0] !== 'wsl.exe') problems.push('wslPrefix must start with wsl.exe');
  else audit('wslPrefix', list.wslPrefix);
  for (const [id, c] of Object.entries(list.commands || {})) {
    if (!['windows', 'wsl'].includes(c.where)) problems.push(`${id}: "where" must be windows or wsl`);
    if (!Array.isArray(c.argv) || !c.argv.length) { problems.push(`${id}: no argv`); continue; }
    if (!PROGRAMS[c.where]?.has(c.argv[0])) problems.push(`${id}: program "${c.argv[0]}" is not one the Inspector may run`);
    audit(id, c.argv);
    for (const a of c.argv) for (const m of a.matchAll(/\{([a-z]+)\}/g)) if (!list.placeholders?.[m[1]]) problems.push(`${id}: placeholder {${m[1]}} has no pattern`);
  }
  if (problems.length) {
    const e = new Error(`watch/commands.json breaks the read-only rules:\n  ${problems.join('\n  ')}`);
    e.problems = problems;
    throw e;
  }
  return list;
}

function decode(buf) {
  if (!buf || !buf.length) return '';
  // wsl.exe writes UTF-16LE; most programs write UTF-8.
  let zeros = 0;
  for (let i = 1; i < Math.min(buf.length, 200); i += 2) if (buf[i] === 0) zeros++;
  const text = zeros > 10 ? buf.toString('utf16le') : buf.toString('utf8');
  return text.replace(/^﻿/, '').replace(/\u0000/g, '');
}

export function realExec(argv, timeoutMs) {
  return new Promise(resolve => {
    execFile(argv[0], argv.slice(1), { timeout: timeoutMs, windowsHide: true, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, shell: false }, (err, stdout, stderr) => {
      resolve({
        code: err ? (typeof err.code === 'number' ? err.code : -1) : 0,
        stdout: decode(stdout),
        stderr: decode(stderr),
        timedOut: Boolean(err && err.killed),
        spawnError: err && typeof err.code === 'string' ? err.code : null,
      });
    });
  });
}

// exec(argv, timeoutMs) -> { code, stdout, stderr, timedOut, spawnError }; tests pass a fake.
export function makeRunner({ allow, exec = realExec, values = {}, timeoutMs = 20000 }) {
  const log = [];
  async function run(id, params = {}, opts = {}) {
    const entry = { id, at: Date.now() };
    log.push(entry);
    const refuse = detail => { entry.result = 'refused'; entry.detail = detail; return { ok: false, why: 'refused', detail }; };
    const c = allow.commands?.[id];
    if (!c) return refuse(`"${id}" is not on the allow-list in watch/commands.json`);
    const vals = { ...values, ...params };
    const fill = a => a.replace(/\{([a-z]+)\}/g, (m, k) => {
      const v = vals[k];
      const re = allow.placeholders?.[k];
      if (typeof v !== 'string' || !re || !new RegExp(re).test(v)) throw new Error(`placeholder {${k}} has no allowed value`);
      return v;
    });
    let argv;
    try {
      argv = [...(c.where === 'wsl' ? allow.wslPrefix : []), ...c.argv].map(fill);
    } catch (e) { return refuse(e.message); }
    if (argv.some(a => /[\r\n\0]/.test(a))) return refuse('an argument holds a line break');
    entry.argv = argv;
    const r = await exec(argv, opts.timeoutMs || timeoutMs);
    entry.code = r.code;
    if (r.timedOut) { entry.result = 'timeout'; return { ok: false, why: 'timeout', detail: `no answer within ${Math.round((opts.timeoutMs || timeoutMs) / 1000)} s` }; }
    if (r.spawnError) { entry.result = 'failed'; return { ok: false, why: 'failed', detail: `could not start ${argv[0]} (${r.spawnError})` }; }
    entry.result = r.code === 0 ? 'ok' : 'exit ' + r.code;
    // A non-zero exit is not ok, but what the command printed is kept: "no such file" and
    // "not found" are answers some checks need.
    if (r.code !== 0) return { ok: false, why: 'failed', code: r.code, out: r.stdout, err: r.stderr, detail: `exit code ${r.code}${r.stderr ? ': ' + r.stderr.trim().split(/\r?\n/)[0].slice(0, 160) : ''}` };
    return { ok: true, out: r.stdout, err: r.stderr, code: r.code };
  }
  return { run, log };
}
