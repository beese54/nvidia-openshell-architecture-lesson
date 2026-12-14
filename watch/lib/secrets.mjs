// The same patterns as tools/check-secrets.mjs, applied to a report before it is written. A
// report that trips any of them is not written. (Kept as a copy, not an import: that tool runs
// and exits when imported. tools/check-inspector.mjs checks that the two lists stay the same.)

export const RULES = [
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
  ['e-mail address', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/],
  ['home-folder path', /(?:[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}|\/(?:c|mnt\/c)\/Users\/|\/home\/|\/Users\/)([A-Za-z0-9._-]+)/],
];
const ASSIGN = /\b([A-Za-z0-9_.-]*(?:passw(?:or)?d|secret|token|api[_-]?key|apikey|access[_-]?key|client[_-]?secret|private[_-]?key|credential)[A-Za-z0-9_.-]*)\b["']?\s*[:=]\s*["']?([A-Za-z0-9+/_=.-]{20,})/i;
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
  if (/^[a-z]+(?:[_.-][a-z]+)*$/i.test(v)) return false;
  if (/^[A-Za-z0-9_.-]+\.(?:md|mdx|json|ya?ml|toml|rs|js|mjs|py|sh|txt|html|svg)$/.test(v)) return false;
  if (!/[0-9]/.test(v) || !/[A-Za-z]/.test(v)) return false;
  return entropy(v) >= 3.6;
}

// Returns a list of "line N: what" for every hit; extra: more regular expressions (e.g. names).
export function scanText(text, extra = []) {
  const hits = [];
  text.split(/\r?\n/).forEach((line0, i) => {
    let line = line0;
    if (line.length > 4000 && !/-----BEGIN|eyJ/.test(line)) line = line.slice(0, 4000);
    for (const [name, re] of RULES) {
      const m = line.match(re);
      if (!m) continue;
      if (name === 'e-mail address' && SAFE_EMAIL.test(m[0])) continue;
      if (name === 'home-folder path' && SAFE_HOME.has(m[1].toLowerCase())) continue;
      hits.push(`line ${i + 1}: ${name}`);
    }
    const a = line.match(ASSIGN);
    if (a && looksRandom(a[2])) hits.push(`line ${i + 1}: "${a[1]}" set to a random-looking value`);
    for (const re of extra) if (re.test(line)) hits.push(`line ${i + 1}: a private marker`);
  });
  return hits;
}
