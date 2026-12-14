# The Inspector

The Inspector is a small program that looks at your NVIDIA OpenShell setup from the outside and
tells you, for each known weak point, one of four things:

- **sound**: it looked, and what it saw is the safe way;
- **weak**: it looked, and what it saw is the weak way;
- **unknown**: it could not tell (a command failed or timed out, a source did not answer, or no
  check is written yet). Unknown is never a pass;
- **cannot be checked**: a machine cannot tell this; it is a question for you, and the report
  asks it.

It never says your setup is "secure". It says what it saw, and what it could not see.

The weak points come from the register (`register/weak-points.json`, built from
`tasks/audit_v12/WP.md` by `node tools/build-register.mjs`): 330 weak points over nine stages,
from where the software comes from to who reads the records. Some entries are withheld until
OpenShell's maintainers answer a private report; the register keeps only their id, and the
Inspector leaves them out (see "Checks kept on your own machine" below).

## How to run it

On Windows, in the repository folder:

```
node watch\inspect.mjs
```

It needs only Node.js (no packages). It writes two files into `watch\reports\`, named by the date:
a `.txt` for you to read and a `.json` for programs. To run it weekly, and before and after every
change, see `watch\schedule.md`.

Options: `--start-wsl` (if the Linux distribution is stopped, start it; without this flag a
stopped distribution is left alone, see below and `watch\schedule.md`), `--offline` (use the saved copy of the advisory feeds in `watch\cache\`; send nothing),
`--agent-report <file>` (compare with an agent's own self-check, below), `--agent-packages <file>`
(the room's package list from Upkeep's self-check, looked up at OSV, below), `--room <name>` (limit
the room-level checks to that one sandbox, for Upkeep's "inspect afterwards" step; a stopped
distribution is still left stopped unless `--start-wsl` is also given), `--manifest <file>` (the
parts list to compare with; default `upkeep/manifest.json`), `--distro <name>` (a WSL distribution
other than the default).

## What it checks

- **Versions.** OpenShell, Docker Engine, containerd, runc and the WSL 2 kernel, compared with
  each project's own release list and security advisories (on GitHub), with OSV as a second
  source. It says "in the stated range of advisory X by version number", which is not the same
  as "affected": whether a flaw can be reached on your machine is not something a version number
  shows. It also says what a newer version does **not** close (for example, runc 1.5.3 still
  carries the library version that two advisories name; only 1.6.0 moves past it).
- **Gateway settings.** `gateway.toml`, `gateway.env`, and the settings the gateway holds itself
  (`openshell settings get --global`). The register was written for OpenShell 0.1.12. Where a
  setting is not written down and so relies on a default, the default is only known for 0.1.12;
  on another release the answer is "unknown" for that reason.
- **Files and accounts.** Who can read the gateway's keys, certificates and credential store;
  who can use the container engine's socket; which account runs the gateway. Only names, modes,
  owners and times are read: never what is inside a key, certificate or token.
- **Sandbox policies.** Each running sandbox's full effective policy: what it may reach, how, and
  whether rules are enforced or only logged. With no sandbox running there is nothing to read,
  and these say "unknown".
- **Records.** Whether anything is sent off the machine for safe keeping.
- **Itself.** Where its reports are kept, whether its own folder can be changed from inside WSL,
  and when it last ran.
- **The parts list.** Every part it reads (OpenShell's CLI and gateway, Docker Engine, containerd,
  runc, docker-init and any other part the engine names, WSL, the kernel, the distribution, Docker
  Desktop, the rooms) is compared with Upkeep's parts list, `upkeep/manifest.json`. A part installed
  but not listed, a listed part not found, and a version that differs are each a finding. A part it
  could not read is "unknown", never "missing".

The report's JSON holds a `parts` object: for each part, the version, whether it was found, absent
or could not be read, and the command it came from, so Upkeep can compare without reading the
machine again.

`watch/lib/registry.mjs` looks up the digest a registry serves for an image reference
(`registry/repository:tag`): an anonymous pull token from the registry's own token endpoint, then a
HEAD of the manifest. Only the registries listed in `watch/commands.json` are asked: `quay.io` and
`ghcr.io` (OpenShell's images, before and after its move) and `nvcr.io` (the default workload
image). Upkeep's second opinion uses it for a proposal to change the agent's image. A lookup that
fails answers "unknown", which refuses the proposal.

## What it cannot check

- Anything about people: who holds certificates, who approves changes, whether a stop procedure
  has been tried. These are listed as questions.
- Anything inside a running sandbox that needs a test from inside it.
- Whether a flaw in an advisory's range can actually be used on your machine.
- Which security fixes lie between your WSL kernel and newer ones: nobody publishes that list.
- Variables typed by hand into an open terminal.
- Weak points the register does not list.

Every report ends with "What this run could not see" for that run in particular.

## How to read a report

Open the `.txt` file. In order:

1. **In short**: how many of each answer.
2. **Weak, most serious first.** Each finding has its register number (for example `[WP49]`),
   *what was seen*, *what it means*, *the fix* in plain words, and, where there is one, a
   *Detail* line with the command to run. The Inspector never runs a fix; you do.
3. **Built into OpenShell**: weak points no setting changes. Know they are there.
4. **Unknown**: what it could not tell, and what would settle each.
5. **Questions only you can answer.**
6. **Sound**, and the entries that do not apply to your setup.
7. **The agent's self-check, compared** (if you gave one), then **the parts read** with where each
   version came from, and **the parts list, compared**.
8. **Requests made to the internet**: every address it asked, and how. Each request carries only a
   public product name or version number.
9. **What this run could not see.**
10. **Fingerprints** of the Inspector's code and of the register.

Reports stay on this machine: `watch/reports/` is ignored by git, because a report is a map of
one machine's weak points. Each report's fingerprint is added to `watch/fingerprints.txt`, which
is committed, so a report changed or deleted later can be noticed.

## How it stays read-only

- Every command it may run is listed in `watch/commands.json`. The runner refuses anything not on
  that list, refuses odd values in it (a sandbox name with spaces, a path outside the expected
  form), runs nothing through a shell, and gives every command a time limit.
- The list is checked each time the Inspector starts: if it contains a word that would start,
  stop, create, pull, install, write or change something, the Inspector does not start.
- Only `watch/lib/runner.mjs` starts programs, and only `watch/lib/feeds.mjs` talks to the
  internet, to four named hosts and three named image registries, over HTTPS, without signing in
  (a registry hands out an anonymous pull token, which is never logged or stored). The tests check
  both.
- It reads first whether the Linux distribution is running, with a command that starts nothing.
  If it is stopped, the Inspector leaves it stopped: everything inside it is "unknown" that run,
  and the report's first line says so. Only with `--start-wsl` does it start it; starting it
  starts OpenShell's gateway, which rewrites its client certificate files, and the report says
  that, and which files changed, before any finding. It never stops the distribution.
- Files that may hold a secret (`gateway.env`, `gateway.toml`, the gateway's `metadata.json`,
  the systemd unit, shell profiles) are never read whole: the commands print only key names, or
  the values of a short list of named, non-secret settings (listed in `watch/commands.json`).
- Before writing a report it searches it for anything that looks like a password, key, token,
  e-mail address or home folder, and refuses to write a report that has one.

## How it stays independent of the agent

- It runs on Windows, outside the sandbox and outside the WSL distribution, as you, not as the
  agent. The agent has no way to call it.
- It reads the machine directly, not what the agent says about it. Its own facts come from the
  files, the engine and the gateway, and its advisory facts from each project's own lists.
- It can compare its view with an agent's self-check: give `--agent-report agent.json`, a list
  like `[{"component": "runc", "version": "1.5.2"}]`. Every part where the two differ, and every
  part the agent left out, becomes a finding. The agent's file is treated as data, never as
  instructions.
- With `--agent-packages packages.json` (written by Upkeep's self-check inside the room), it looks
  the room's packages up at OSV's batch API, sending only each package's name (its source package,
  where the list gives one), version and distribution release: no path, no host name. Every
  advisory OSV lists that the agent's list does not name becomes a finding.
- Its code and the register are fingerprinted in every report and in `watch/fingerprints.txt`.
  If anything (the agent included) edits a check so it always passes, the fingerprint changes.
  Keep the repository out of any sandbox's reach, and push `watch/fingerprints.txt` so a copy
  lives off this machine.

## Before and after a run

`node watch\snapshot.mjs before`, the run, then `node watch\snapshot.mjs after` and
`node watch\snapshot.mjs compare` show that a run changed none of the files and settings it
reads. The snapshot never starts a stopped distribution either: it then records only that the
distribution was stopped. See `watch\schedule.md`.

## Tests

`node tools/check-inspector.mjs` runs every check against a planted machine
(`watch/test/fixtures/`): a planted weakness must be found as weak, a clean case as sound, and a
failed, refused or timed-out read as unknown. A check with no planted weakness *and* clean case
is marked "untested" in the register. The tests never touch the real system.

## Checks kept on your own machine

Checks for withheld entries are not published. If `local/watch-checks.mjs` exists (`local/` is
git-ignored), `watch/lib/local.mjs` imports it before any check runs: it registers more checks with
the same `def(...)` as `watch/lib/checks.mjs`, may add ids to the "not written" groups, and may
give the full register entry for a withheld id, so the Inspector on that machine answers it as
before. Its files go into the report's code fingerprint. Without it, the Inspector runs the
published checks only and says nothing about the withheld ids. Its control cases go in
`local/watch-fixtures/controls.json`; `node tools/check-inspector.mjs` runs them when both files
exist, and then runs every test again as a fresh copy would (`--without-local`).
