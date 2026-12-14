# Definition of done: the safe room guide

Each line is a check that can be run or looked at. "Shot" means a screenshot taken with
`tools/shot.mjs`, opened and read, with the window size stated.

## P0. Ground
- The author has approved `tasks/todo.md` Plan 3 and answered its five decisions.

## P1. Evidence
- OpenShell is cloned at tag `v0.1.12` outside this repository, and the commit hash is recorded
  in `tasks/doc_audit.md`.
- Every new audit row names a file and line at that tag, or an OWASP document and page, or a
  web page read in full with its date. No row rests on a summary.
- Every 0.1.2 row the guide reuses carries one of: same in 0.1.12, changed (with the new
  wording), not found.
- The ten ASI ids and titles match the OWASP PDF character for character.
- `node tools/check-audit.mjs` passes: every quoted line is at the cited file and line.
- A fresh agent has tried to break each verified row; its findings are fixed or the row is
  downgraded.
- `tasks/audit_v12/UP.md` says, for every component, how it is updated, how an update is
  verified and what the way back is, or states that none is documented.
- `tasks/audit_v12/VS.md` names, for every component, where its vulnerabilities are published
  and how to ask.
- `tasks/audit_v12/WP.md` is the first draft of the weak-point register, people included.
- The author's machine is recorded as read in a dated inventory under `evidence/` that is
  git-ignored and stays on that machine; `evidence/inventory.example.md` shows its shape with
  invented values.
- `python scripts/check_content.py` still passes for the deep-dive page.

## P2. Content before look
- `node tools/validate-lesson.mjs guide/lessons/openshell-safe-room.json` reports 0 errors and
  0 warnings, and fails on a deliberately broken copy.
- The validator walks every combination of situation answers and reports the count. Each
  combination gives a diagram with no missing node, a checklist, a policy and ten verdicts.
- Every claim-bearing field cites rows that exist and are not unverified.
- Two fixture lessons of a different shape render the new section types with no code change.
- `guide/data/claims.json` matches `tasks/doc_audit.md` (the validator checks).

## P3. Concepts
- `guide/docs/01-concepts.md` holds the scoring sheet with a date earlier than any concept.
- Three concept folders, each a real page with hero, threat map and situation, each with shots
  at 1440x900 and 390x844 and its builder's note on its weakest part.
- My scores for every row of every concept, the builders' own scores beside them, a borrow
  list, and how to overrule the pick.
- The author has picked.

## P4. Hero and diagram
- Changing the parts, the nodes or the variant in the lesson file changes the figures with no
  code edit (tested with the fixtures).
- The diagram is drawn at four sizes by one module. Every label is real text (self-test).
- Shots at the smallest setup, the largest setup and 390 wide, with no overlap or clipped text.
- Motion stops off screen and under reduced motion (self-test).

## P5. Layers
- Every section fits 1440x900, 1366x650 and 1280x580 with its heading, measured after it is
  drawn, and reads without sideways scroll at 390x844 (self-test and shots).
- Glossary notes and citation badges open on hover, on keyboard focus and on tap.
- The journey moves by button, by pressing a step and by arrow keys; all steps are visible and
  the current and next are marked. The test alternates steps, never pressing the current one.
- Situation: every chip changes the diagram within one frame of the click; the answers appear
  in the URL; opening that URL in a new window restores them.
- Plan: every line shows the answer that caused it and a citation badge.
- Threat map: ten risks, each lights at least one layer or says plainly that none applies;
  arrow keys move between risks; each shows OWASP's line with attribution.
- Every command and every policy line is split into labelled parts with one sentence of purpose.
- Recall asks for an answer before it shows one.
- No console errors, desktop or phone, with web fonts blocked, and with reduced motion.

## P6. Media
- Every mnemonic word has a picture drawn in code and a one-line link between the word and
  what the layer does.
- A file placed at the slot's path replaces the drawing (tested with a stand-in, then removed).
- `guide/docs/image-prompts.md` is produced from the lesson file and one house-style file.

## P7. The kit
- `guide/kit/` holds the starter policies and the checklist; each is byte-for-byte the text the
  page shows for the matching answers (checked by the validator).
- Each policy is either checked with OpenShell's offline lint and prover, with the output
  saved, or marked "not run" on the page and in the file.

## P8. The Inspector
- `register/weak-points.json` covers every stage and every component, people included. Each
  entry has: the weak point, how it is used, what stops it or that nothing does, how to check
  it, whether the check can run, the fix, and source rows. The validator fails on a missing
  field.
- Every check returns one of four answers: sound, weak, unknown, cannot be checked. A check
  that throws, times out or lacks access returns unknown, never sound (unit-tested).
- It runs on the author's machine with read-only commands and changes nothing: the list of
  files and settings before and after a run is identical (checked).
- The report names the register entry for each finding, what was seen, and the fix; it records
  a hash of the Inspector's own code and of the register it used; it lists what it could not
  see.
- Positive controls: for each check that can run here, a planted weakness is found, and the
  clean case is reported sound. A check with no positive control is marked untested.
- Checks for Podman, microVM and Kubernetes are marked "written from the docs, not run".
- Lookups send only public component names and versions (the requests are logged and read).

## P9. Upkeep
- `upkeep/manifest.json` (git-ignored; copied from `upkeep/manifest.example.json`) lists every
  component in use with version and digest, and the Inspector reports any component it finds that
  the manifest does not list.
- The self-check runs inside a sandbox under a policy with one read-only rule, and produces a
  proposal for a planted old version.
- From inside that sandbox, each of these fails and the failure is recorded: writing to the
  manifest, the register, the Inspector or a report; running the apply script; reaching any
  host other than the advisory source.
- The Inspector's second opinion rejects, in tests: a version that does not exist, an older
  version, a different registry, a known-bad release.
- Nothing is applied without a person's recorded approval. Apply builds a new sandbox, runs
  the Inspector against it and only then switches; a failed check leaves the old one running.
- Roll back returns to the previous manifest line and is shown working once, end to end.
- Host parts are reported with commands, each word explained; the scripts never change them.
- Every mechanism used is one that `tasks/audit_v12/UP.md` shows 0.1.12 really has. Where
  OpenShell documents no way back, the page and the tool say so.

## P10. Verify
- A fresh agent, given three made-up readers and only the page, reports the diagram and
  checklist for each; all three match the expected results written beforehand.
- A fresh agent has attacked every "contains" verdict; each stands with its rows or is
  downgraded.
- A fresh agent, given the register and the docs, has looked for weak points the register
  misses; each one found is added or answered.
- The author has read the page on their own screen.

## P11. Publish
- A licence file is present and the OWASP attribution is on the page.
- README says what the guide is, which version it describes, how to open it and how to re-check
  it.
- `progress_tracking.json` is current; one commit per task.
- The live page is opened and checked, not inferred from local.
- Nothing personal or private is in any published file: no names, emails, machine names,
  private project names or anything from `local/`.
