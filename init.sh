#!/usr/bin/env bash
# Set up and check this project on a fresh machine. Safe to run again.
# It installs development tools only and runs read-only checks. It does not touch OpenShell.
set -euo pipefail
cd "$(dirname "$0")"

command -v node >/dev/null || { echo "Node.js 20 or newer is needed: https://nodejs.org"; exit 1; }
echo "node $(node --version)"

PY=python
command -v "$PY" >/dev/null || PY=python3
command -v "$PY" >/dev/null || { echo "Python 3 is needed for scripts/check_content.py"; exit 1; }
echo "$("$PY" --version)"

# Refuse any commit or push that would add a credential or a personal detail.
git config core.hooksPath tools/hooks
node tools/check-secrets.mjs --selftest
node tools/check-secrets.mjs

# Dev tools only (the screenshot and self-test browser driver). The pages have no dependencies.
if [ -f package.json ]; then
  npm install --no-audit --no-fund
fi

# The deep-dive page: every citation points at a real audit row.
"$PY" scripts/check_content.py

# The 0.1.12 evidence: every quoted line is at the cited place (needs the clone in .cache/).
if [ -d .cache/openshell-v0.1.12 ]; then
  node tools/check-audit.mjs --quiet
else
  echo "Skipping tools/check-audit.mjs: clone OpenShell v0.1.12 into .cache/openshell-v0.1.12 to run it."
fi

# The guide: claims in step with the audit, then the lesson file.
if [ -f tools/build-claims.mjs ]; then
  node tools/build-claims.mjs --check
fi
if [ -f tools/validate-lesson.mjs ]; then
  node tools/validate-lesson.mjs "guide/lessons/*.json"
fi
# Every combination of the reader's answers gives a complete, sourced plan.
if [ -f tools/check-situation.mjs ]; then
  node tools/check-situation.mjs
fi
# The starter kit (guide/kit/): in step with the data, and the page's own text for every combination.
if [ -f tools/build-kit.mjs ]; then
  node tools/build-kit.mjs --check
  node tools/check-kit.mjs
fi
# Every citation on the page names a reviewed row.
if [ -f guide/lessons/openshell-safe-room.json ]; then
  node tools/build-claims.mjs --cites guide/lessons/openshell-safe-room.json guide/lessons/parts/*.json | tail -1
fi

echo
echo "Ready."
if [ -f tools/serve.mjs ]; then
  echo "Start the guide with:  npm run serve"
  echo "Then open:             http://127.0.0.1:5173/guide/"
fi
echo "The deep-dive page opens by double-click: index.html"
