// The checks as the Inspector runs them: watch/lib/checks.mjs, plus the owner's local add-on when
// there is one. Everything that runs checks imports CHECKS and NOT_WRITTEN from here.
//
// The add-on is local/watch-checks.mjs (local/ is git-ignored, so it is never published). When it
// exists it is imported once, before any check runs; it registers further checks with the same
// def(...) that checks.mjs uses, and may add ids to the NOT_WRITTEN groups. It may export
//   ENTRIES  { id: full register entry } for entries published only as a withheld stub
//            (guide/data/withheld.json, tools/withhold.mjs)
//   FILES    the paths of other files it reads; they go into each report's code fingerprint with
//            the add-on itself, since they change what is checked When it does not exist, the Inspector runs the
// published checks only, leaves withheld stubs out, and says nothing about either.
//
// INSPECTOR_LOCAL_CHECKS=<path> reads the add-on from another path (relative to the repository).
// Only tests and the published example use it: a missing path runs exactly as a fresh copy of the
// repository would, without the add-on.

import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHECKS, NOT_WRITTEN, REGISTER_VERSION } from './checks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PATH = process.env.INSPECTOR_LOCAL_CHECKS ? resolve(ROOT, process.env.INSPECTOR_LOCAL_CHECKS) : join(ROOT, 'local', 'watch-checks.mjs');
const addon = existsSync(PATH) ? await import(pathToFileURL(PATH).href) : null;

export { CHECKS, NOT_WRITTEN, REGISTER_VERSION };
export const LOCAL = { loaded: Boolean(addon), entries: addon?.ENTRIES || {}, files: addon ? [PATH, ...(addon.FILES || [])] : [] };

// The stub tools/withhold.mjs leaves in the register in place of a withheld entry.
export const isWithheldStub = e => typeof e?.weak === 'string' && e.weak.startsWith(`${e.id}: withheld until OpenShell's maintainers have answered a private report`);

// The register as this machine runs it: each withheld stub becomes the add-on's full entry, or,
// without one, is left out.
export const withLocal = register => register.flatMap(e => (isWithheldStub(e) ? (LOCAL.entries[e.id] ? [LOCAL.entries[e.id]] : []) : [e]));
