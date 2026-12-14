# The Inspector and Upkeep: design note

**Status:** approved by the author at Stop 2 on 2026-12-14, with the answers below.
**Written:** 2026-12-14, after the evidence rows were reviewed and corrected.
**Row ids** (UP52, VS97 and so on) point into `tasks/audit_v12/`.

## The idea in five lines

1. The safe room keeps the agent in. It does not keep itself up to date, and it does not tell you where it is weak.
2. **The Inspector** stands outside the room. It looks at every part, at every stage, and says which are sound, which are weak, and which it could not check.
3. **Upkeep** is how a fix gets made. The agent may notice a problem and suggest a fix. It can never apply one.
4. A person approves every change, after seeing what it fixes, what it does not fix, what stops while it runs, and how to go back.
5. Before anything changes, a backup is taken, and going back has been shown to work.

## Three places, and what each may do

| Place | Who is there | May read | May write | May never |
|---|---|---|---|---|
| Inside the room | the agent | a copy of the parts list; its own package list; advisory feeds through one narrow rule | a proposal file in its own workspace | change the parts list, the register, the Inspector, a report, a policy, or run any apply step |
| Outside, on the machine | the Inspector; the apply and go-back scripts | versions, settings, policy files, file permissions, advisory feeds | reports; the parts list; a backup; the change itself, only after approval | act on a proposal that has no recorded approval |
| The person | you | the report; the proposal; the second opinion | the approval | be asked to paste a command that the agent wrote |

The last cell matters. A hijacked agent's best move is to talk its owner into running something (OWASP ASI09). So the agent's proposal contains no commands. It names a part, the version it has, the version it should have, and the advisory ids. The steps come from a fixed list kept outside the room, one per part, written and reviewed in advance.

## The loop

```
  check ──► propose ──► second opinion ──► approve ──► back up ──► apply ──► inspect ──► keep or go back
 (agent,     (agent,     (Inspector,        (you)       (script,    (script    (Inspector,   (script,
  inside)     inside)     outside)                       outside)    or you)    outside)      outside)
```

1. **Check.** Inside the room, the agent compares the parts list with the advisory feeds. The Inspector does the same outside, on its own schedule, without asking the agent.
2. **Propose.** The agent writes `{ part, from, to, advisories }` to a file. The outside script reads that file as data, checks it against a fixed shape, and discards anything else in it.
3. **Second opinion.** The Inspector checks that the target version exists, is newer, comes from the pinned source, and is not a release known to be bad. It adds what the agent did not say: advisories the upgrade does **not** close, and any difference between the agent's findings and its own.
4. **Approve.** You see one screen: what is wrong, what the change fixes, what it leaves open, what stops while it runs, how long, and the way back. You approve or refuse. The approval is recorded with the date and a fingerprint of exactly what was approved.
5. **Back up.** Taken and checked before the first change.
6. **Apply.** The fixed steps for that part run.
7. **Inspect.** The Inspector runs again. If anything is worse than before, the change is not kept.
8. **Keep or go back.** Going back restores the backup and the previous line of the parts list.

## What the Inspector checks

It reads `register/weak-points.json`, built from the weak-point register (`tasks/audit_v12/WP.md`). Each entry says how to check it and whether a machine can.

| Kind of check | Example | How |
|---|---|---|
| Version | the container engine is behind a published fix | installed version against each project's own advisory feed and release list |
| Setting | rules are in `audit`, so a broken rule is logged and the request still goes through (UP7) | read the policy and the gateway settings |
| File | the sign-in certificate can be read by other programs on the machine | read file permissions |
| Record | logs are not exported, so the record is a small buffer (UP18) | read the logging settings |
| People and process | nobody reads the logs; one person approves everything | **cannot be checked by a machine.** A short list of questions for you; the report shows your answers as "you told us", never as "sound" |

**Four answers, never two.** Sound, weak, unknown, cannot be checked. A check that fails to run, times out, or is refused answers "unknown". It never answers "sound".

**Careful words for versions.** The reviewed evidence showed three traps, and the report is worded to avoid each:
- "In the range of an advisory" means the version number matches. It does not mean the weakness can be reached on this machine. The report says which of the two is established.
- The latest patch does not always close everything. runc 1.5.3 closes one advisory and leaves two in a bundled library that only 1.6.0 closes (VS97, VS135). Every proposal lists what it leaves open.
- The general advisory databases miss things. Seven of the ten advisories cited in the evidence were absent from GitHub's global feed, and OpenShell's own appear only in its repository (VS105, VS120). The Inspector asks each project's repository directly, and says which sources answered.

**Why you can trust it more than the agent's own check.**
- Nothing it reads or writes can be changed from inside the room. This is tested by trying.
- Each report records a fingerprint of the Inspector's own code and of the register it used.
- Each check that can run here has a planted weakness it must find, and a clean case it must pass. A check with neither is marked "untested".
- Each report ends with what it could not see.
- It reports any disagreement between its findings and the agent's.

**What it sends out.** Public part names and versions, to public advisory feeds. Nothing about you, the machine, or the project. The requests are logged so this can be read back. An offline mode uses a downloaded copy of the feeds.

## What Upkeep can change, part by part

This table follows what OpenShell 0.1.12 itself documents. Where it documents no way back, that is stated, and the way back is ours.

| Part | How it is updated | What stops while it runs | OpenShell's stated way back | Our way back |
|---|---|---|---|---|
| The agent's own image | build a new room from the new image, inspect it, then switch | nothing, until the switch | recreate from the earlier image (UP149) | the old room is kept until the new one passes |
| Policy | a new revision | nothing | submit the earlier revision as a new one; it can be refused when it touches file or process rules (UP104, UP105) | keep every revision in git; if refused, recreate the room |
| OpenShell (program and gateway) | rerun the installer for a named release (UP45, UP50) | the gateway restarts; running rooms can be stopped (UP142 to UP144) | none stated; no downgrade command (UP56). The database has no reverse step; the docs say to restore a backup (UP93, UP94) | whole-machine snapshot first (below) |
| Container engine, containerd, runc | the operating system's package manager; not shipped by OpenShell (UP113) | every room | not covered | whole-machine snapshot first |
| Kernel (WSL) | Windows updates it | everything in WSL | not covered | to be confirmed in testing before it is offered |

**Whole-machine snapshot.** On this setup everything on the Linux side lives in one WSL distribution. Windows can export it to a single file and import it again. That one file holds OpenShell, its database, the engine, and every setting, so restoring it puts all of them back together. This is the planned way back for host parts. It is our design, not something OpenShell documents, and it is not offered until it has been shown working once from start to finish on a copy.

## Who presses the button for host parts

This is a decision for the author.

- **Level 1: you run the steps.** The script takes the snapshot, prints the fixed steps with each word explained, waits, then inspects. Slower, and nothing with administrator rights runs unattended.
- **Level 2: the script runs the steps after you approve.** Faster and closer to "self-patching". It needs administrator rights at that moment, and a mistake in the fixed steps is applied without a person reading each line.

**Recommendation:** Level 1 for the first run, which is the jump from OpenShell 0.1.2 to 0.1.12 and the engine update. That jump crosses a breaking change (UP133). Move to Level 2 for a part only after its way back has been shown working once.

The agent's own image and policy are applied by script from the start. They are rebuilt beside the running room, so a bad change is simply not switched in.

## Ways this design could itself be attacked

| Attack | Answer |
|---|---|
| A hijacked agent writes a convincing proposal to install something bad | the proposal holds no commands; the target must exist at the pinned source and be newer; the Inspector's opinion is shown beside it |
| The agent hides a real problem from its own check | the Inspector checks separately and reports the difference |
| The agent changes the parts list or the register | they live outside the room and are copied in read-only; tested by trying |
| An advisory feed is wrong, late or tampered with | more than one source; each report says which answered; a missing source gives "unknown" |
| An attacker tricks you into approving | the approval screen always shows what is left open and the way back; a proposal that changes while waiting must be approved again |
| The Inspector's own tools are compromised (a scanner's download was, in March 2026) | no third-party scanner; plain scripts in this repository with a recorded fingerprint |
| Someone with your account changes the Inspector | not prevented. A person with your account can change anything. The fingerprint makes it visible afterwards, if a copy is kept elsewhere |
| A report or log leaks a secret | reports say that a credential exists, never its value; the commit hook scans every file |

## What this will not do

- It will not say a setup is secure. It says what was checked, what was found, and what could not be seen.
- It will not find every weak point. The register is what the evidence showed, with the gaps listed.
- It will not apply anything without a recorded approval.
- It is tested on one setup: Docker on WSL 2. Checks for Podman, microVM and Kubernetes are written from the docs and marked "not run".
- It will not check people for you. It asks, and shows what you answered.

## How it will be proven

- From inside a room, each of these is tried and must fail: writing to the parts list, the register, the Inspector or a report; running an apply step; reaching any host other than the advisory feeds.
- The second opinion rejects, in tests: a version that does not exist, an older version, a different source, a known-bad release.
- A full run on this machine, read-only: the list of files and settings before and after is identical.
- One real change, start to finish, with you approving: snapshot, apply, inspect. Then the way back, also start to finish.

## The author's answers at Stop 2 (2026-12-14)

1. **Host parts:** the author runs the steps (Level 1). The script snapshots, explains each step and waits.
2. **Fingerprint copy:** committed to this repository (the recommendation; not asked separately).
3. **First real run:** yes, this machine, when Upkeep is built, snapshot first and the way back shown on a copy first.
4. **Inspector schedule:** weekly, and before and after every change.

## The questions as they were asked

1. Level 1 or Level 2 for host parts on the first run? (Recommended: Level 1.)
2. Where should a second copy of each report's fingerprint be kept, so tampering can be seen? (Recommended: committed to this repository, which is the simplest thing that is off the machine once pushed.)
3. May the first real Upkeep run be the update of this machine's OpenShell and the host parts found behind, with the snapshot first?
4. How often should the Inspector run? (Recommended: weekly, and before any change.)
