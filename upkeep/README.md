# Upkeep

Upkeep is how a fix to the software around the agent gets made. The agent may notice that
something is out of date and **suggest** an update. It can never apply one. A second check, made
outside the room, gives its own opinion. You read one screen and approve or refuse. A backup is
taken first. The change is applied with a tested way back, and the Inspector looks again
afterwards. Anything worse, and the change is not kept.

The design, and your answers to its questions, are in `tasks/design_inspector_upkeep.md`.

## The loop

```
 check -> propose -> second opinion -> approve -> back up -> apply -> inspect -> keep or go back
 (agent, inside)    (outside)          (you)       (script)  (you or   (outside)   (script)
                                                              script)
```

| Step | File | Where it runs | What it may do |
|---|---|---|---|
| Check and propose | `self-check.mjs` | inside the room, under `policy/self-check.yaml` | read a copy of the parts list and the room's own package list; ask GitHub for release and advisory lists (GET only); write three files into its own workspace. Nothing else. |
| Second opinion | `second-opinion.mjs` | outside, as you | ask the same public lists, with the Inspector's own code; write its opinion next to the proposal |
| Approve | `approve.mjs` | outside, with you at the keyboard | show one screen; record your approval only if you type the phrase |
| Back up, apply, inspect | `apply.mjs` | outside | take the snapshot; for host parts print each step and wait for you; for the agent's own room, build the new room beside the old one; run the Inspector; keep or not |
| Go back | `go-back.mjs` | outside | restore the previous line of the parts list; explain the snapshot import; restart the old room |

## What the agent can and cannot say

The agent's proposal is a list of entries like this, and nothing else:

```json
[{ "part": "runc", "from": "1.5.2", "to": "1.5.3", "advisories": ["GHSA-g2c3-j8g3-7gpw"] }]
```

- `part` must be one of: `openshell`, `docker-engine`, `containerd`, `runc`, `wsl-kernel`,
  `agent-image`, `agent-policy`.
- `from` and `to` must match a strict pattern for that part (three numbers for most parts, four
  for the kernel, a `sha256:` digest for the agent's image and policy).
- `advisories` must be GHSA or CVE ids.
- Any other field, any other value, a repeated key, or one bad entry: the **whole file** is
  rejected and nothing in it is acted on. Error messages name the field, never the value.

There is no place for a command, a path or a reason. The steps for each part come from a fixed
list kept outside the room, in `steps/<part>.json`, written and reviewed in advance. The agent can
never get you to paste something it wrote (OWASP ASI09).

## The second opinion

For each proposal, using the Inspector's own version lookups (`watch/lib/versions.mjs`) and
feeds (`watch/lib/feeds.mjs`):

- the target version **exists** in the project's own release list, as a full release;
- the release entry, the parts list and the steps file all name the **pinned source** (for example
  `github.com/opencontainers/runc`);
- the target is **newer** than what is installed;
- it is **not known-bad**: not in `known-bad.json`, and not inside an advisory range that the
  installed version is outside of;
- what the change **closes**, and what it **leaves open**, including advisories in a library a part
  pins. Example: runc 1.5.3 closes GHSA-g2c3-j8g3-7gpw and leaves open GHSA-ffh6-8jcg-cjmw and
  GHSA-mjcv-p78q-w5fw, because it still pins `moby/sys/user` v0.4.0; only 1.6.0 moves past it
  (VS136);
- every **difference** between the agent's version and advisory list and the Inspector's own.

Anything it cannot establish counts against the proposal. "Unknown" is never a pass.

## Approving

`node upkeep/approve.mjs runc` shows one screen in this order: what is wrong now; what the change
fixes; what it leaves open; what stops while it runs, and for how long; the way back (OpenShell's
own, with its row, and ours); where the agent and the Inspector differ; and, for the first real
run, what the docs say about that path. Then the fingerprint, and the phrase to type, for example
`approve runc 1.5.3`.

Anything other than that exact phrase refuses. With no person at the keyboard (a pipe, a scheduled
job), the answer is no. The approval is saved as `approvals/<date>-<part>.json` with the
fingerprint: the SHA-256 of the proposal, the second opinion and the steps, exactly as shown. If
any of the three changes afterwards, `apply.mjs` refuses and you must approve again.

## Who presses the button

- **Host parts** (OpenShell, Docker Engine, containerd, runc, the WSL kernel): **you do** (Level 1,
  your answer at Stop 2). `apply.mjs` takes the snapshot, prints each fixed step with every word
  explained, and waits for you to type `done <step>`. It never runs a host step itself.
- **The agent's own image and policy**: the script does, because the new room is built *beside* the
  running one. It is switched in only after the Inspector finds nothing worse. If it fails, the old
  room was never touched.

## The snapshot, and the way back for host parts

On this machine everything on the Linux side lives in one WSL distribution. Windows can export it
to one file and import it again (`steps/snapshot.json`). That file holds OpenShell, its database,
the engine and every setting, so restoring it puts them all back together.

This is **our** way back, not OpenShell's. For host parts OpenShell's docs give none, and for its
own binaries none either: no downgrade command (UP56), no down migration for the database (UP94),
no restore procedure written out (UP155). Each steps file says so, with its rows, and the approval
screen shows it.

A real host change is refused until the snapshot has been shown working once, start to finish, on
a copy, and recorded in `records/rehearsal-snapshot.json` (your answer 3). Until then, `apply.mjs`
only simulates: it shows every step and touches nothing.

The WSL kernel is **not offered** yet: no way to roll it back is documented (VS115), and the
snapshot does not hold the kernel, which belongs to Windows.

## Running it

```
node upkeep\second-opinion.mjs                       # after copying the room's proposal.json into upkeep\inbox\
node upkeep\approve.mjs runc
node upkeep\apply.mjs runc --snapshot-dir D:\upkeep-snapshots          # simulated: shows everything, changes nothing
node upkeep\apply.mjs runc --snapshot-dir D:\upkeep-snapshots --real   # only after the rehearsal
node upkeep\go-back.mjs runc --real
```

Files: `manifest.json` (every component, one per line; it names the versions one machine runs, so
it is git-ignored and stays on that machine; start it by copying `manifest.example.json`, whose
values are invented, and replacing each version with your own), `manifest.schema.json`,
`known-bad.json`, `steps/`, `policy/`, `approvals/` and `records/` (committed), `inbox/`, `log/`
and `cache/` (not committed). Without a `manifest.json`, Upkeep stops and says to copy the example.

## Tests

`node tools/check-upkeep.mjs` runs everything against planted feeds, a fake command runner, a fake
Inspector and fake disk answers, in a scratch folder. Nothing real is run or sent. Each control is
also shown to fail when it is removed: the test copies the code, takes that one control out, and
checks that the same test then fails. `--show-screen` prints the approval screen for a simulated
runc proposal.

## For the real run (cannot be tested here)

These need a real room or a real update, and are for you to do, in this order:

1. Create the self-check room with `policy/self-check.yaml`, no provider attached, the manifest copied
   to `/opt/upkeep/` read-only. Run `openshell policy lint` on the file first (PL145). Confirm
   `/usr/bin/node` is node's real path (PL106) and that the `query` matcher accepts `per_page=100`.
2. From inside that room, try and record each failure: write to the manifest, the register, the
   Inspector, a report; run `apply.mjs`; reach any host other than `api.github.com`; send a POST.
3. Rehearse the snapshot on a copy: export, import as a new name, run the Inspector on it, remove
   the copy. Record it in `records/rehearsal-snapshot.json`. Write the measured times into each
   steps file's `howLong`.
4. Find how Docker Engine, containerd and runc were installed (`dpkg` lists none). The steps stop at
   their first step until this is known.
5. Check `openshell sandbox create --help` for the name flag, and `sandbox start` and `stop`, before
   the first script-applied room change.
6. The first real run, with the snapshot first: OpenShell 0.1.2 to 0.1.12 and the engine, in one
   window. Then go back, start to finish, once.
