// The only file in upkeep/ that starts programs. Used by apply.mjs and go-back.mjs, never by the
// self-check. It runs one list of words at a time, without a shell, with a time limit. Host-part
// steps never come here: apply.mjs prints them for the owner. What does come here: the snapshot
// commands (wsl.exe --terminate/--export, only in --real mode, only after a rehearsal record exists),
// the agent-part steps (inside WSL, through wsl.exe -d <distro> --exec), and the Inspector.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, PLACEHOLDERS } from './common.mjs';

export function makeRunner({ distro, timeoutMs = 10 * 60 * 1000 } = {}) {
  const log = [];
  function exec(argv) {
    const r = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', shell: false, timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    const out = { code: r.error ? null : r.status, stdout: String(r.stdout || '').slice(0, 20000), stderr: String(r.stderr || '').slice(0, 20000), error: r.error ? String(r.error.code || r.error.message) : undefined };
    log.push({ argv, code: out.code });
    return out;
  }
  return {
    log,
    windows: argv => exec(argv),
    // Inside the Linux side, without a shell.
    wsl: argv => {
      if (!PLACEHOLDERS.distro.test(distro || '')) return { code: null, error: 'no distribution name given' };
      return exec(['wsl.exe', '-d', distro, '--exec', ...argv]);
    },
  };
}

// Runs the Inspector (read-only; it never starts a stopped distribution unless told to) and
// returns its JSON report.
export function runInspector(label, outDir, { distro } = {}) {
  const dir = join(outDir, `inspector-${label}`);
  mkdirSync(dir, { recursive: true });
  const args = [join(ROOT, 'watch', 'inspect.mjs'), '--out', dir];
  if (distro) args.push('--distro', distro);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', shell: false, timeout: 15 * 60 * 1000, windowsHide: true });
  if (r.status !== 0 || !existsSync(dir)) return null;
  const files = readdirSync(dir).filter(n => /\.json$/.test(n)).sort();
  return files.length ? JSON.parse(readFileSync(join(dir, files[files.length - 1]), 'utf8')) : null;
}
