#!/usr/bin/env node
// Stops credentials and personal details from being committed.
//
//   node tools/check-secrets.mjs             every file git would track (tracked + new, not ignored)
//   node tools/check-secrets.mjs --staged    only what is staged for the next commit (the pre-commit hook)
//   node tools/check-secrets.mjs --range A..B   only lines added between two commits (the pre-push hook)
//   node tools/check-secrets.mjs --selftest  prove the patterns catch what they should
//
// It looks for: private keys, known token formats, signed tokens, password-like assignments
// with a random-looking value, files that usually hold secrets, e-mail addresses, home-folder
// paths, and anything listed in local/private-markers.txt (one regular expression per line;
// that file is never committed).
//
// To accept a line on purpose, add an entry to tools/secret-allow.txt:
//     <path glob>    <text that appears on the line>    # why it is safe
//
// This is one net, not the only one. Also turn on GitHub's secret scanning and push
// protection for the repository, and consider running gitleaks as a second scanner.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 3 * 1024 * 1024;
const args = process.argv.slice(2);
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

// ---- what to look for ------------------------------------------------------------------

const RULES = [
  ['private key block', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  ['AWS access key id', /\b(?:AKIA|ASIA|AGPA|AIDA|AROA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI-style key', /\bsk-(?:proj-|or-v1-|svcacct-)?[A-Za-z0-9_-]{32,}/],
  ['NVIDIA API key', /\bnvapi-[A-Za-z0-9_-]{30,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['Hugging Face token', /\bhf_[A-Za-z0-9]{30,}\b/],
  ['Stripe key', /\b[rs]k_live_[A-Za-z0-9]{20,}/],
  ['signed token (JWT)', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['credentials inside a URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"'`<>]{1,64}:[^\s/@"'`<>]{6,}@[^\s"'`<>]+/i],
  ['e-mail address', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/], // name@host.tld, not package@1.2.3
  ['home-folder path', /(?:[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}|\/(?:c|mnt\/c)\/Users\/|\/home\/|\/Users\/)([A-Za-z0-9._-]+)/],
];

// name: value   or   name = value, where the name says "secret" and the value looks random
const ASSIGN = /\b([A-Za-z0-9_.-]*(?:passw(?:or)?d|secret|token|api[_-]?key|apikey|access[_-]?key|client[_-]?secret|private[_-]?key|credential)[A-Za-z0-9_.-]*)\b["']?\s*[:=]\s*["']?([A-Za-z0-9+/_=.-]{20,})/i;

const SECRET_FILE = /(^|\/)(\.env(\..*)?|id_(rsa|dsa|ecdsa|ed25519)|.*\.(pem|key|p12|pfx|jks|keystore|kubeconfig)|credentials(\.json)?|.*service[-_]?account.*\.json|\.npmrc|\.netrc|\.pypirc|client\.(crt|key)|.*-key\.json)$/i;
const NEVER = /^(local|\.cache|node_modules)\//;

// Things that are plainly not secrets.
const SAFE_EMAIL = /@(?:example\.(?:com|org|net)|example|users\.noreply\.github\.com|anthropic\.com|localhost)$|^noreply@|^git@/i;
const SAFE_HOME = new Set(['user', 'username', 'you', 'me', 'name', 'runner', 'sandbox', 'root', 'ubuntu', 'vscode', 'node', 'app', 'shared', 'public', 'default', 'jovyan']);
const PLACEHOLDER = /^(?:x+|\*+|\.+|<.*>|\$\{.*|%.*%|your[_-].*|.*example.*|.*placeholder.*|.*redacted.*|.*changeme.*|openshell:resolve:.*|true|false|null|none)$/i;

function entropy(s) {
  const n = new Map();
  for (const ch of s) n.set(ch, (n.get(ch) || 0) + 1);
  let h = 0;
  for (const c of n.values()) { const p = c / s.length; h -= p * Math.log2(p); }
  return h;
}

function looksRandom(v) {
  if (PLACEHOLDER.test(v)) return false;
  if (/^[a-z]+(?:[_.-][a-z]+)*$/i.test(v)) return false;          // words: a_setting_name
  if (/^[A-Za-z0-9_.-]+\.(?:md|mdx|json|ya?ml|toml|rs|js|mjs|py|sh|txt|html|svg)$/.test(v)) return false; // a file name
  if (!/[0-9]/.test(v) || !/[A-Za-z]/.test(v)) return false;
  return entropy(v) >= 3.6;
}

// ---- allow list and private markers ------------------------------------------------------

function globToRe(g) {
  return new RegExp('^' + g.split('**').map(p => p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$');
}
const allow = [];
const allowFile = join(ROOT, 'tools', 'secret-allow.txt');
if (existsSync(allowFile)) {
  for (const raw of readFileSync(allowFile, 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s+(.+)$/);
    if (m) allow.push({ path: globToRe(m[1]), text: m[2].trim() });
  }
}
const allowed = (path, line) => allow.some(a => a.path.test(path) && line.includes(a.text));

const markers = [];
const markerFile = join(ROOT, 'local', 'private-markers.txt');
if (existsSync(markerFile)) {
  for (const raw of readFileSync(markerFile, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    try { markers.push(new RegExp(line, 'i')); } catch { console.error(`local/private-markers.txt: not a regular expression: ${line}`); }
  }
}

// ---- scanning -----------------------------------------------------------------------------

function scanLine(path, line) {
  const hits = [];
  if (line.length > 4000 && !/-----BEGIN|eyJ/.test(line)) line = line.slice(0, 4000);
  for (const [name, re] of RULES) {
    const m = line.match(re);
    if (!m) continue;
    if (name === 'e-mail address' && SAFE_EMAIL.test(m[0])) continue;
    if (name === 'home-folder path' && SAFE_HOME.has(m[1].toLowerCase())) continue;
    hits.push(name);
  }
  const a = line.match(ASSIGN);
  if (a && looksRandom(a[2])) hits.push(`"${a[1]}" set to a random-looking value`);
  for (const re of markers) if (re.test(line)) hits.push('a private marker from local/private-markers.txt');
  return hits;
}

const findings = [];
function scanText(path, text, lineNumbers) {
  if (text.includes('\u0000')) return; // binary: the name check below still applies
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const hits = scanLine(path, lines[i]);
    if (!hits.length || allowed(path, lines[i])) continue;
    const shown = lines[i].trim().slice(0, 60).replace(/[A-Za-z0-9+/_=-]{12,}/g, s => s.slice(0, 4) + '…');
    for (const h of hits) findings.push(`${path}:${lineNumbers ? lineNumbers[i] : i + 1}: ${h}   [${shown}]`);
  }
}
function scanName(path) {
  if (NEVER.test(path)) findings.push(`${path}: files under ${path.split('/')[0]}/ must never be committed`);
  else if (SECRET_FILE.test(path) && !allowed(path, basename(path))) findings.push(`${path}: this kind of file usually holds a secret`);
}

function selftest() {
  const j = (...p) => p.join('');
  const must = [
    j('-----BEGIN OPENSSH PRIV', 'ATE KEY-----'),
    j('aws_access_key_id = AKIA', 'ABCDEFGHIJKLMNOP'),
    j('token: gh', 'p_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'),
    j('sk-ant-', 'api03-abcdefghijklmnopqrstuvwxyz0123'),
    j('nvapi-', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'),
    j('eyJ', 'hbGciOiJIUzI1NiJ9', '.eyJ', 'zdWIiOiIxMjM0NTY3ODkwIn0', '.abcDEF123456ghiJKL'),
    j('postgres://admin:', 'S3cretPassw0rd', '@db.internal:5432/app'),
    j('API_KEY="', 'q7Zp2LmX9vB4nC8sT1wE6yR3uH5jK0aD', '"'),
    j('contact jane.doe', '@', 'corp-mail.io for access'),
    j('C:', '\\Users\\', 'realperson', '\\Documents'),
    j('/home/', 'realperson', '/.config/openshell'),
  ];
  const mustNot = [
    'api_key: openshell:resolve:env:GITHUB_TOKEN',
    'password = <your-password>',
    'token: ${GITHUB_TOKEN}',
    'client_secret: example-client-secret-value',
    'Co-Authored-By: Claude <noreply@anthropic.com>',
    'see /home/sandbox/workspace and C:\\Users\\you\\project',
    'policy_validation_failure_mode = retain_last_valid',
    'secret_key_base_path: config/credentials_file_name.yml',
    'commit 2b9b535669d7348d109ca3193a8114eb30d53435',
    'the unauthorised cline@2.3.0 release ran npm install -g openclaw@latest',
  ];
  let bad = 0;
  for (const s of must) if (!scanLine('x', s).length) { bad++; console.log('MISSED: ' + s.slice(0, 30) + '…'); }
  for (const s of mustNot) { const h = scanLine('x', s); if (h.length) { bad++; console.log(`FALSE ALARM (${h[0]}): ${s}`); } }
  for (const p of ['.env', 'deploy/.env.production', 'certs/client.key', 'a/b/id_ed25519', 'local/notes.md', 'x/service-account-prod.json']) {
    const before = findings.length; scanName(p); if (findings.length === before) { bad++; console.log('NAME MISSED: ' + p); }
  }
  for (const p of ['README.md', 'tools/check-secrets.mjs', 'docs/keys.md', 'environment.md']) {
    const before = findings.length; scanName(p); if (findings.length !== before) { bad++; console.log('NAME FALSE ALARM: ' + p); }
  }
  console.log(bad ? `self-test: ${bad} failures` : `self-test: ${must.length} secrets caught, ${mustNot.length} safe lines passed, file names checked`);
  process.exit(bad ? 1 : 0);
}

if (args.includes('--selftest')) selftest();

let scope;
if (args.includes('--staged')) {
  scope = 'staged changes';
  const names = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  for (const p of names) {
    scanName(p);
    let text;
    try { text = git('show', `:${p}`); } catch { continue; }
    if (text.length <= MAX_BYTES) scanText(p, text);
  }
} else if (args.includes('--range')) {
  const range = args[args.indexOf('--range') + 1];
  scope = `lines added in ${range}`;
  for (const p of git('diff', '--name-only', '--diff-filter=ACMR', '-z', range).split('\0').filter(Boolean)) scanName(p);
  let path = null, n = 0;
  const buf = new Map();
  for (const l of git('diff', '--unified=0', '--no-color', range).split(/\r?\n/)) {
    if (l.startsWith('+++ ')) { path = l.startsWith('+++ b/') ? l.slice(6) : null; continue; }
    const h = l.match(/^@@ -\S+ \+(\d+)/);
    if (h) { n = Number(h[1]); continue; }
    if (path && l.startsWith('+') && !l.startsWith('+++')) {
      if (!buf.has(path)) buf.set(path, { text: [], nums: [] });
      buf.get(path).text.push(l.slice(1)); buf.get(path).nums.push(n++);
    }
  }
  for (const [p, b] of buf) scanText(p, b.text.join('\n'), b.nums);
} else {
  scope = 'every file git would track';
  for (const p of git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    scanName(p);
    const abs = join(ROOT, p);
    if (!existsSync(abs) || !statSync(abs).isFile() || statSync(abs).size > MAX_BYTES) continue;
    scanText(p, readFileSync(abs, 'utf8'));
  }
}

for (const f of findings) console.log(f);
console.log(findings.length
  ? `\n${findings.length} possible secrets or personal details in ${scope}. Remove them, or add a line to tools/secret-allow.txt saying why each is safe.`
  : `No secrets or personal details found in ${scope}.${markers.length ? '' : ' (No local/private-markers.txt: names specific to this machine are not being checked.)'}`);
process.exit(findings.length ? 1 : 0);
