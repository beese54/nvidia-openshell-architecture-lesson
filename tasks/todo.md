# Plan 3 (2026-12-14): a safe room for your agent, explained for your own setup

Status: **approved by the author on 2026-12-14 with all five recommendations, and with two additions (see "Added on approval"). Phase 1 started.**
Playbook: Pattern BG (Visual Lesson Page Builder). Blueprint files: `specification.json`, `definition_of_done.md`, `progress_tracking.json`, `init.sh`.

## Goal
One immersive page that a person who wants to run an autonomous agent can read in about twenty minutes and leave with three things:

1. **The picture.** How OpenShell keeps an agent in a safe room, layer by layer, in plain words.
2. **Their own version of the picture.** They answer six short questions about their situation and the architecture diagram, the starter policy and the checklist change to fit. Every change says which answer caused it and where the fact comes from.
3. **The threat view.** The ten risks in OWASP's Top 10 for agents, each shown against the layers: what the room stops, what it only limits, and what is still their job.

"Explainable" means three things on this page, and each gets its own section:
- the architecture is explained (analogy, mnemonic, explorer, journey);
- the tailoring is explained (each recommendation shows its rule and its source row);
- the running system explains itself (OpenShell's own log line and denial reason, taken apart word by word).

## What the research found (four agents, 2026-12-14)
These change the brief. Each will be re-read at the source in Phase 1 before it appears on the page.

1. **Which OWASP list.** "OWASP Top 10" is three different lists. The one written for autonomous agents is the **OWASP Top 10 for Agentic Applications 2026** (ASI01 to ASI10, December 2025, CC BY-SA 4.0). It is the only one whose mitigation lines name the runtime controls OpenShell provides: sandboxes, egress allow-lists, short-lived credentials kept from the agent, a policy enforcement point, human approval, kill switches, audit logs. A 2027 edition is in community review with the same ten entries. The web list (Top 10:2025) and the LLM list (now a 2026 edition, with renumbered ids) are about other layers.
2. **NVIDIA publishes no OWASP mapping.** So every line that ties an OpenShell control to an ASI risk is this project's own mapping and must be labelled that way.
3. **The existing page is eleven releases behind.** It proves OpenShell 0.1.2 on the Docker driver. The research reports the latest as 0.1.12, with four drivers (Docker, rootless Podman, a microVM per sandbox, Kubernetes), sign-in to the gateway made mandatory, credentials given to the agent only as placeholders, a rule-proposal flow with human approval, a standalone policy prover, and OCSF log export. It also reports that managed inference (`inference.local`) was removed, that the product is now named OpenShell, and that the project moved to the CNCF. These are what differ between one person's setup and another's, so the situation section depends on them.
4. **The reference engine draws only a stack or a chain of 3 to 9 parts.** It has no form, no shared state between sections and no boxes-and-arrows diagram. The situation section and the threat map are new section types whichever repo they are built in.
5. **Small drift in this repo:** this file's old counts are out of date (the page now has 10 modules, 46 questions, 37 scenario steps, 296 citation lists), and eight audit rows are never cited.

## Decisions I need from the author
| # | Decision | My recommendation | Why |
|---|---|---|---|
| 1 | Where the page is built | **This repo, in a new `guide/` folder**, with the lesson engine copied in at a recorded commit. The current `index.html` stays where it is and becomes the "see the evidence" deep dive that the new page links into | The audit, the evidence and the checks live here. The lesson engine repo is tied to live study notes and its own 230-check self-test. Cost: two copies of the engine |
| 2 | Which OWASP list is the spine | **Agentic Top 10 2026 (ASI01 to ASI10)**; the LLM 2026 ids appear only as cross-references | See finding 1 |
| 3 | Which OpenShell version the page describes | **0.1.12, read from the docs and source at that tag**, badged DOCS. A 0.1.2 observation is reused only if the 0.1.12 source still says the same. I will not upgrade the OpenShell on your machine unless you ask | Upgrading could disturb your other project; without it, nothing on 0.1.12 is badged OBSERVED |
| 4 | Who picks the look | **You pick**, from three concept pages on one contact sheet (stop point 2) | Last time the pick was made without you and was redone later |
| 5 | Licence (needed before publishing, not before building) | **CC BY-SA 4.0 for the page content** | OWASP's text is CC BY-SA 4.0 and asks that work built on it carries the same licence. This also closes the open licence decision below |

All five were answered on 2026-12-14: go with the recommendations.

## Added on approval (2026-12-14)
The author's picture: a fortress falls at its one weak point, so a person must be able to see every weak point, at every stage, and the system must keep itself patched. Two units are added. Both are tools that run on a real machine, not only pictures on the page.

### The Inspector: an independent unit that finds the weak points
- **A weak-point register** (one data file, shared by the tool and the page). For every stage and every component: the weak point, how an attacker would use it, which layer stops it or does not, how to check it, and what cannot be checked. People are components too: a compromised user, a stolen laptop, an approver who approves everything, an insider with the operator certificate.
- **Stages** (draft): Supply (what you install) · Host · Sign-in · Create · Run · Reach · Change (approvals, updates, rollback) · Record.
- **A read-only checker** that looks at the real installation and writes a report: versions against known vulnerabilities and end-of-life dates (kernel, container engine, OpenShell, sandbox image, agent tools), and posture (sign-in mode, `audit` rules, `best_effort` file rules, wide hosts, uninspected traffic, wide program globs, mounts, root, log export, approval mode).
- **Four answers, never two.** Each check reports *sound*, *weak*, *unknown* or *cannot be checked*. A check that could not run is never shown as a pass.
- **Independent** means: it runs outside the sandbox, on its own schedule, with read-only access; the agent cannot write to its code, its settings or its reports; it does not trust what the agent says about itself, and a disagreement between the two is a finding.
- **On the page:** a weak-point map by stage, and a way to open a report file so the diagram shows the weak points of the reader's own system. The file is read in the browser and sent nowhere.
- **Honest limit:** "all possible weak points" cannot be promised. The register says what it covers, and lists what it knows it cannot see (an unknown kernel bug, a compromise of the checker itself).

### Upkeep: the agent checks itself and proposes patches; a person approves
- **A manifest** pins every component by version and digest. It is kept in git, so its history is the record of every change.
- **Self-check, inside the room:** the agent reads the manifest and the image's package list and looks up advisories through one narrow, read-only rule. It writes a patch proposal: what is vulnerable, the fixed version, the risk, how to roll back.
- **The agent cannot apply anything.** A hijacked agent that could change its own guard could also weaken it. This is the page's own first principle: separate the thing that decides from the thing that is contained.
- **Second opinion:** the Inspector checks each proposal against its own data: the version exists, it is newer, it comes from the pinned registry, it is not a known-bad release.
- **Approve, apply, roll back, outside the room:** a person reads the difference and approves. A script outside the sandbox pulls by digest, builds a new sandbox, runs the Inspector against it, and switches over. The previous manifest line is the rollback.
- **Host parts** (kernel, container engine, the gateway itself) are never patched by the agent. The Inspector reports them and prints the commands, each word explained.
- **The first real proposal is already known:** OpenShell 0.1.2 is ten releases behind. Upgrading it, and whatever host parts the Inspector finds behind with it, becomes the first proposal the system puts in front of the author, instead of something done on the side.

### What this changes in the steps
- Phase 1 also gathers: the weak points per stage, where each component publishes its vulnerabilities, how each component is updated and rolled back in 0.1.12, and a read-only inventory of the author's machine.
- Two new sections on the page (weak-point map, your report) and two new phases (Inspector, Upkeep) before Verify.
- **Stop 2 now also covers the design of the two units**, written up after Phase 1 with the evidence in hand. No Inspector or Upkeep code is written before that.
- Verify adds: planted weaknesses that the Inspector must find, and an attempt from inside the sandbox to change the Inspector or apply a patch, which must fail.

## Added while Phase 1 was running (2026-12-14, the author's four comments)

### 1. The reader is not technical, and the page shows the whole system
- **Reader:** someone deciding whether and how to let an agent work for them. They may never have used a terminal. They do not need to know what a container is.
- **Purpose:** to promote safe and secure environments for autonomous agents, and to give the reader insight that fits their own constraints and circumstances.
- **What "the whole system" means:** the safe room (OpenShell), the Inspector, and Upkeep, as one picture. Not a page about OpenShell with two tools mentioned at the end.
- **Rules this adds for every section:**
  - Say what a thing does before its name. The technical name comes second, as a small label.
  - Two depths. The page reads complete in plain words; "show the detail" opens the commands, the policy lines and the source rows for the reader who wants them. Nothing a non-technical reader needs sits behind that switch.
  - No command is shown at the first depth.
  - Every screen answers "what does this mean for me?" in one line.
  - A reader test in Verify uses a made-up non-technical reader: can they say, in their own words, what protects them and what does not?
- **Sections added:** "How it keeps itself safe" (the Inspector and Upkeep as one loop: check, propose, second opinion, approve, apply, go back), and "Where this goes further" (below).

### 2. "Where this goes further": what this project adds to OpenShell
A section that states the gap, with its source, and then what was added. Worded to match the corrected evidence:

| OpenShell 0.1.12, as its own docs and source say | What this project adds |
|---|---|
| Nothing in OpenShell checks for a newer version or a published advisory | Upkeep's self-check, and the Inspector's independent check |
| Its own advisories appear only in its repository's feed, not in the general databases | The Inspector asks each project's repository directly |
| Gateway rollback is stated as unsupported; the way back is restoring a database backup | Upkeep takes the backup before applying, and shows the way back working once |
| An upgrade can stop running sandboxes, depending on how OpenShell was installed | Upkeep treats an upgrade as planned downtime and says so before a person approves |
| The record is small, can drop events and is not described as tamper-evident | The Inspector keeps its own reports outside the sandbox, with a hash of its code and register |
| No single list of weak points | The weak-point register, by stage, people included |

Each line cites its rows. The section does not claim OpenShell is flawed; it says what it does not do and what was built beside it.

### 3. No credentials reach GitHub
- `tools/check-secrets.mjs` scans for keys, tokens, password-like values, secret-bearing file names, e-mail addresses and home-folder paths. It has a self-test. Exceptions go in `tools/secret-allow.txt` with a reason.
- Git hooks in `tools/hooks/` run it on every commit (staged changes) and every push (every line the push would add). `init.sh` turns them on for a fresh clone.
- Names specific to this machine are listed in `local/private-markers.txt`, which is never committed.
- The Inspector and Upkeep handle credentials, so they follow three rules: never write a secret to the repository or to a report; reports show that a credential exists, never its value; anything they need at run time is read from the environment or from OpenShell's own store.
- Still to do by the author, because it is a repository setting: turn on GitHub's secret scanning and push protection.
- Checked so far: the whole tree and every line added on this branch are clean. One finding in already-published files was looked at and accepted: a `gateway-token-id` label in the two recorded runs is the id of a token on a sandbox deleted in November, not the token.

### 4. Give back to OpenShell as a contributor
- The audit and its review found about thirty places where OpenShell's docs disagree with each other or with the code, plus gaps (no update check, an approval-undo with no command, an example labelled production-ready that ships with sign-in off).
- `contrib/` holds: the project's own contribution rules summarised, a table of candidates with evidence on both sides and whether each is still true on the main branch, and drafts for the first few.
- **Order:** small docs fixes first; then a feature request for an update and advisory check, and a proposal for one "upgrade, back up and go back" page; larger ideas only if the maintainers want them.
- **Nothing is filed without the author's go-ahead for that item.** Issues and pull requests are public and are made in the author's name.
- **Anything that could be a security weakness goes through the project's private reporting route**, never a public issue, and is not described on the guide until the maintainers have answered.
- New phase: **P12 Contribute**, after Publish, one item at a time.

## Stop 2 (2026-12-14): the author's decisions
- **Look:** concept A, the stack, with borrows from B (step-by-step questions, phone layout with the picture pinned, a list of what changed) and from C (the ring of ten risks as the threat-map figure). Scores and reasons in `guide/docs/01-concepts.md`.
- **Inspector and Upkeep:** design approved (`tasks/design_inspector_upkeep.md`). The author runs host-part steps after approving; the first real run is this machine's update, snapshot first; the Inspector runs weekly and before and after every change.

## Round 2 (2026-12-14): pictures, a storyboard journey, and fewer stacks (awaiting the author's go-ahead)
The author's comments after viewing the page: the phrase section needs pictures; the journey should be a storyboard of pictures and diagrams, more interactive; the layer stack appears too often; the setup section needs a "start here" guide, and its small layer stack should become pictures. The prompts are in `guide/media/prompts-openshell-safe-room.md` (a cast sheet, 8 phrase pictures, 10 journey panels, 7 setup pictures).

**Where the stack appears today, and the proposal:**

| Section | Today | Proposal |
|---|---|---|
| 01 Hero | the stack, drawn apart | keep: the first sight of the whole |
| 04 Phrase | the stack beside the words | the 8 pictures carry it; the stack shrinks to a slim column of the words in order |
| 05 Explorer | the stack, one layer at a time | keep: the one place each layer is studied |
| 06 Journey | the stack with a request passing up | **storyboard**: 10 picture panels, a small plan strip (room, hatch, guard, outside, logbook, desk) under each, and a fork at panel 5 where the reader picks "no rule" or "a rule allows it" |
| 07 Threat map | the layers as rings | keep: the one place risks meet layers |
| 09 Setup | a small stack lit per question | **picture per question**, the layers it concerns as words under it; a "Start here" mark and a numbered reading path on the plan of the whole system |
| 11 Loop | a stack icon for the room | the room picture from the cast |

The two recall sections repeat on purpose: one at the start to predict, one at the end to remember.

**Build rules:** each picture has a drawn stand-in until its file exists, so the page never shows a gap; the words stay in the page, never in a picture; every picture has a written description for screen readers; the journey still works by keys, taps and with reduced motion; the self-test covers the fork and both endings at all four sizes.

## The lesson
**Shape:** a stack of layers, drawn apart, with one request from the agent passing through. This is the engine's own hero figure, so the hero is the lesson's data.

**Draft spine** (bottom to top; names and mnemonic are drafts until Phase 2, and I will ask for the author's own mnemonic first):

| # | Layer | Plain words | Cast (kept from the first page) |
|---|---|---|---|
| 1 | Boundary | The wall under everything: a shared kernel, or a small VM with its own | the floor |
| 2 | Fence | The room has no door to the outside at all | no outside door |
| 3 | Locks | What the process cannot do: no root, no capabilities, filtered system calls, listed folders only | locked cupboards |
| 4 | Guard | A separate program that every connection must ask | the babysitter |
| 5 | Rulebook | The policy: nothing allowed unless a rule names the program and the place | the rulebook |
| 6 | Keys | Real credentials stay outside; the agent holds a placeholder | the pen stays outside |
| 7 | Desk | The gateway: who you are, which policy revision, who approved what | the front desk |
| 8 | Witness | A log line for every decision, sent somewhere the agent cannot reach | the logbook |

**Sections, one idea per screen** (target windows 1440x900, 1366x650, 1280x580, 390x844):

| # | Type | What it teaches |
|---|---|---|
| 01 | hero | The stack, drawn apart, a request passing through |
| 02 | recall (warm-up) | Predict first: "the agent reads a poisoned issue. What is the worst it can do on your machine today?" |
| 03 | bigPicture | The safe room and its cast. Honest note: a sandbox bounds the damage, it does not decide what is appropriate |
| 04 | mnemonic | One word and one linking picture per layer |
| 05 | explorer | Each layer: what it does, what it stops, how we know |
| 06 | journey | One `connect()` through the layers, with its deny ending and its allow ending (at most 10 steps; the 14-step version stays on the deep-dive page) |
| 07 | **threatMap** (new) | The ten ASI risks. Pick one: the layers that answer it light up, with OWASP's own mitigation line, what OpenShell does, a verdict and what is left to you. Three risks carry a dated real incident |
| 08 | **situation** (new) | Six questions as chips beside a live architecture diagram that redraws for each answer |
| 09 | **plan** (new) | For the answers given: why the diagram changed (rule by rule), the checklist, and the threat verdicts for this setup |
| 10 | decoder | The starter policy for those answers, line by line |
| 11 | decoder | The commands that create it, each word explained |
| 12 | decoder (read only) | "Ask it why": a real log line and denial reason taken apart |
| 13 | compare | Container and microVM side by side; same rows drawn once |
| 14 | twoPlaces | The real key and its placeholder: one value, two places (kept only if it passes the fit test) |
| 15 | recall | Six questions, one on the mnemonic |
| 16 | recap | Pocket card, the checklist to copy, sources, link to the deep dive |

## The situation section
Six questions, chips only, no typing, no server, no AI call. The answers live in the URL so a setup can be shared as a link.

| Question | Choices | What it changes |
|---|---|---|
| Where will the agent run? | Docker · rootless Podman · microVM · Kubernetes | The boundary, where the guard sits, how the guard and the room talk, who builds the fence |
| Who uses it? | only me · a team | Sign-in (certificate or single sign-on), workspaces and roles |
| What will it meet? | my own code and data · code or content from strangers | How strong the boundary needs to be; the verdict on code execution |
| What must it reach? (any of) | a model API · a code host · a package registry · an internal service · nothing | The network rules, the credential bindings, how many ways out exist |
| Where is the model? | a hosted API · on my own machine | The provider entry and the host name to use |
| Will someone audit it later? | no · yes | Log export, and what is lost without it |

Rules are data: `{ when, set, say, rows }`. The validator walks every combination of answers (about a thousand) and fails if any one gives an incomplete diagram, a contradiction or an output line with no source row. A host-system question (Linux, macOS, Windows) is added only if the support matrix gives a clear answer for every cell.

## The threat map (draft, every cell to be proven in Phase 1)
Verdict words: **contains**, **limits**, **not its job**.

| Risk | What the room does | Verdict | Still your job |
|---|---|---|---|
| ASI01 Agent Goal Hijack | Does not stop the hijack. A hijacked agent still has no network, no keys and read-only files unless a rule says otherwise | limits | Treating input as untrusted; the model side |
| ASI02 Tool Misuse and Exploitation | Per-program allow-list, request rules by method and path, tool-name checks for MCP | contains for network tools, only in `enforce` | The default is `audit`, which logs and allows |
| ASI03 Identity and Privilege Abuse | Placeholders in, real keys added outside for one bound endpoint; no root; one-sandbox tokens | contains for stolen keys | Delegation between agents |
| ASI04 Agentic Supply Chain Vulnerabilities | Program identity pinned by hash; a bad package still has nowhere to send data | limits | Choosing and checking the image and the tools |
| ASI05 Unexpected Code Execution (RCE) | The reason the room exists: assume code runs | contains; a shared kernel is the limit, a microVM narrows it | Picking the boundary for the code you expect |
| ASI06 Memory & Context Poisoning | Folders can be read-only; a new sandbox starts clean | not its job | The agent's memory design |
| ASI07 Insecure Inter-Agent Communication | Its own parts prove identity to each other; agent-to-agent traffic is ordinary traffic under policy | limits | Checking what the messages mean |
| ASI08 Cascading Failures | One room per agent, freezes when the guard is lost, budgets and limits | limits | Limits are opt-in on some drivers |
| ASI09 Human-Agent Trust Exploitation | New access is a proposal a person approves; risky ones are flagged | limits | Not approving everything; approvals widen the policy for good |
| ASI10 Rogue Agents | Every decision logged; delete the sandbox or detach the key to stop it | limits | Logs are short-lived and best-effort unless exported |

### After the evidence (2026-12-14): no risk earns "contains"
The draft table above was a hypothesis. Tested against the corrected rows, `guide/lessons/parts/threats.json` gives nine risks "limits" and one "not its job". Three draft "contains" verdicts fell:
- **ASI02:** request rules block only when set to block; as shipped they log and forward.
- **ASI03:** a key can still be misused in place by a hijacked agent, and keys passed another way are not protected.
- **ASI05:** the room does not stop code running; it bounds what that code can reach.

With nine risks on one word, the word no longer tells them apart. The threat map will therefore show a second mark beside each verdict: **works as shipped** or **needs you to switch something on**, taken from each item's condition. This is a display choice for the author to confirm at Stop 2.

## Evidence rules (carried over, and extended)
- Every claim on the page cites audit rows. No rows, no claim. The audit stays the single source; a tool turns it into `guide/data/claims.json` and the validator fails if the two differ.
- Badges: **OBSERVED 0.1.2**, **SOURCE 0.1.2**, **DOCS 0.1.12**, **OWASP** (quoted, with attribution and licence), **OUR MAPPING** (this project's reasoning).
- A fact observed on 0.1.2 is reused only after the 0.1.12 source is checked; the row records "same", "changed" or "not found".
- Not affiliated with NVIDIA, OWASP or the CNCF; said in the footer and the README.
- Nothing from `local/` and no private project names in any published file.

## Steps and stop points
- [x] **P0 Ground.** Playbook matched; reference engine, this page, OWASP and current OpenShell researched; blueprint written. **Stop 1: the author approves this plan and the five decisions.**
- [ ] **P1 Evidence.** (Also the four items under "What this changes in the steps".) Clone OpenShell at tag v0.1.12 into a folder git ignores. Write the new audit rows (drivers, gateway sign-in, credentials, proposals and prover, logs, policy schema), about 60 to 90 rows, each with file and line. Re-check every 0.1.2 row the new page will reuse. Add OWASP rows from the PDF text and three incident rows from pages read in full. A fresh agent tries to break every row marked verified.
- [ ] **P2 Content before look.** Copy the engine into `guide/`. Write `guide/lessons/openshell-safe-room.json`. Extend the validator: the new section types, the situation rules over every combination, citations on every claim. Write two small fixture files of a different shape (a chain, a three-risk map, a two-question form) that exist only to prove the new code is driven by data.
- [ ] **P3 Concepts.** Scoring sheet written first: fits my situation 25, hero impact 20, reading comfort 20, honesty you can see 20, finish 15. Three agents each build hero + threat map + situation as a real page with the same text, in the lab-notebook style: (A) the drawn-apart stack throughout; (B) an isometric floor plan of the rooms; (C) the room in the middle with the ten risks arriving from outside and stopping at named layers. I score all three from screenshots I have read. **Stop 2: the author picks from the contact sheet.**
- [ ] **P4 Hero and diagram module.** One module draws the architecture from data at four sizes (hero, situation, threat-map marker, thumbnail). Tested at the smallest and largest setups and at phone width.
- [ ] **P5 Layers.** One section at a time: screenshot at the stated size, read it, one note, one change. Self-test by real clicks, keys, hover and taps after each round.
- [ ] **P6 Media.** One drawing per mnemonic word, in code, each with its link sentence. Named slots and image prompts for generated pictures; nothing generated is required.
- [ ] **P7 The kit.** Starter policies and the checklist as files in `guide/kit/`, the same text the page shows. Checked with OpenShell's offline policy lint and prover if they can run without touching the installed 0.1.2; otherwise marked "not run".
- [ ] **P8 Inspector.** The checker in `watch/`, reading the register. Run for real on the author's machine (Docker on WSL 2); checks for the other three drivers are written from the docs and marked "not run here".
- [ ] **P9 Upkeep.** The manifest, the in-sandbox self-check and proposal, the Inspector's second opinion, and the approve, apply and roll-back scripts in `upkeep/`. First real run: the out-of-date container engine and OpenShell, with the author approving.
- [ ] **P10 Verify.** Validator and self-test clean. A fresh agent with no context is given three made-up readers and must reach the right diagram and checklist from the page alone. A second fresh agent attacks every "contains" verdict. Planted weaknesses must be found by the Inspector. From inside a sandbox, changing the Inspector or applying a patch must fail. **Stop 3: the author reads the page locally.**
- [ ] **P11 Publish, on the author's word.** Licence file, README, one commit per task, push, then open the live page and check it.

## Not doing
- No upload box, no typed description, no AI call in the page. The tailoring is fixed rules, which is what makes it explainable.
- No claim that a setup is "secure". The page says what each layer stops and what it does not.
- No dark theme in the first version (the engine is light only).
- No new live testing on 0.1.12 unless decision 3 changes.
- The deep-dive page is not rewritten for 0.1.12; it stays a dated study of 0.1.2 and says so.

## Risks
- **Version drift.** OpenShell ships about weekly. The page states its version and fetch date on every DOCS badge, and the footer says how to re-check.
- **The docs facts so far were read through a summarising tool.** Phase 1 replaces each with a file-and-line citation or drops it.
- **Two engines.** Fixes made here will not reach the lesson repo by themselves. The README records the source commit and lists every change.
- **Publishing a list of unpatched versions.** Settled on 2026-12-14: the machine's inventory and parts list are git-ignored and stay on it (`evidence/inventory.example.md` and `upkeep/manifest.example.json` show their shape with invented values), the version rows in `tasks/audit_v12/VS.md` are written for any version below a stated one, and `tools/check-public.mjs` refuses a push that names a value from `local/machine-values.txt`.
- **Web rows are not machine-checked.** The checker proves quotes from the source clone. Rows that cite a web page or an OWASP document were re-fetched by a second agent; they still depend on pages that can change.
- **Size.** This is several sessions of work. `progress_tracking.json` and this file carry the state between them.

---

# Plan 2 (2026-11-19): picture cards for "How it really works"

Status: **done 2026-11-19.** The author approved the first batch ("okay with this approach, lets do this") and asked for a guided starting point on the system map, added as step 6.

## Problem
Each panel explains "how it really works" in one paragraph of text. The reader gets the ELI5 picture and the technical paragraph, but nothing in between that shows the moving parts falling into place.

## Design decisions
1. **Drawn by the page, not AI-generated images.** No image-generation tool is available here. An AI image would also invent wrong text and detail, and 87 images would weigh several MB. Inline SVG stays exact, sharp at any size, follows light/dark, and keeps `index.html` one self-contained file. Expected cost: about 40–60 KB.
2. **One stage, many states.** Almost every frame is the same small map: you, the front desk (gateway), the internet, the playroom (workload), the babysitter's room (supervisor), the hatch (channel) between them, and the shared floor (kernel). A frame lights up the parts involved, dims the rest, and adds arrows, tickets and labels. Because the layout never changes, the reader builds one mental map.
3. **Close-up frames** for mechanisms that happen inside one part, for example the rulebook check, the placeholder-address table, the two TLS sessions, the folder list, and the 5/10/30-second freeze timeline.
4. **The cast is the page's own ELI5 cast** (playroom, child, doorkeeper, babysitter, front desk, hatch, floor). Each figure also carries its technical name, so the card connects the ELI5 line to the paragraph.
5. **A stepper, not a long strip.** The card shows one frame at a time, with numbered dots and ◀ ▶. It works by keyboard and by swipe, and fits the 384px panel and the phone sheet. Each frame has one plain caption and one technical line.
6. **No new facts.** A card only depicts what the panel's text and evidence already say. Example values (binary, host, address, error) come from the recorded runs: `python3.12`, `example.com:443`, `198.18.0.2`, `EACCES`, HTTP 403. The text paragraph stays under the card.

## Frame families (87 panels)
| Family | Panels | Card shape |
|---|---|---|
| Fig 1 components | 26 | Frame 1: where it sits on the stage. Then 1–3 frames showing its one job (for example policy DNS: name → `198.18.x.x` table; proxy: two TLS sessions; channel: Exchange and Mediate lanes) |
| Fig 2 policy | 11 | The rulebook's journey: file → desk stores revision → babysitter fetches → split: network part to OPA (outside), file part to Landlock (inside). `y-*` panels: close-up of the YAML line and what it changes |
| Fig 3 locks | 12 | Three frames: what the agent tries → where the lock stops it on the stage → what the agent sees |
| Fig 4 `connect()` | 14 | One frame per step on the stage; the card shows previous, this and next step, with a 1–14 progress rail |
| Fig 5 lifecycle | 18 | Startup rail 1–6, phase chips, freeze timeline (5 s / 10 s / 30 s), generation badges |
| Limits | 6 | "The gap": what still gets through, drawn as the hole in the picture |

About 230 frames, each defined in one line of data by a small drawing library: a stage, figures, arrows, tickets, tags, close-ups.

## Steps
- [x] 1. **Engine:** `VIS` data keyed like `CONTENT`, the stage and close-up drawing functions, the stepper card in `showPanel`, light/dark tokens, reduced motion.
- [x] 2. **Slice:** Fig 4 (14 panels) plus four Fig 1 parts: broker, channel, policy DNS, proxy. Screenshots at 1440px and 375px, light and dark, sent for review. **Stop for approval of the look.** Built: 18 cards, 211 frames (the 14 Fig 4 steps share one 14-frame sequence and open on their own step). Self-test checks every frame at 1440px and 375px: labels inside the picture, at least 10.5px on screen, tags not covering lit labels, stepping works. Both pass. Contact sheets reviewed by eye in light and dark; fixed a cross over the word "internet", arrows crossing the babysitter's title, and tags spilling past the playroom wall.
- [x] 3. **The rest** of the families. All 87 panels have a card: 400 frame views, about 150 distinct pictures. Shared sequences: Fig 4 (14), policy journey (5), startup (6), phases (4), fail-closed (5), generations (3).
- [x] 4. **Verify:**
  - The self-test (not `check_content.py`) checks that every panel has a card and every card has a panel. Example values were checked by hand against each panel's text and evidence, not by a script.
  - Self-test: every card renders, each frame steps, nothing overflows at 375px, no SVG text smaller than 11px on screen.
  - Screenshots by eye.
- [x] 6. **Guided tour (added by the author):** a "Start here" bar above Figure 1 and a pulsing Start marker on the harness. Next walks eleven steps (you → CLI → gateway → dockerd → two containers → supervisor dials home → locks on → exec → agent reaches out → supervisor decides → allowed traffic → one kernel). Each step lights its parts, puts a numbered marker on the main one, cites audit rows, and on desktop opens that part's panel with its picture card. On a phone it scrolls the figure to the marked part.
- [x] 5. **Ship:** README line, review section, one commit, push. The Pages site updates on its own.

## Review (2026-11-19)
- Self-test passes at 1440px and 375px: 87 cards, 400 frame views, 37 scenario steps including the 11 tour steps. Each frame is checked for labels inside the picture, at least 10.5px on screen, and tags not covering lit labels.
- Every distinct picture was looked at on contact sheets in light and dark. Fixed: YAML indentation lost in SVG text, foot notes floating far below short lists, tags touching the room labels, an arrow over the agent label, the Start button unreadable in light mode, and the tour marker covering node titles.
- Not checked: a real phone, Safari and Firefox. Overlap between two labels that are not tags is not checked by the script, only by eye.

## Fixes already seen in the mockup
- Frame 1 draws the dashed arrow through the wall to the internet, as if a path existed. It should stop at the wall.
- Small mono labels are about 9px; the minimum should be 11px. Dimmed parts should drop their technical label.
- The "seccomp filter" tag overlaps the floor label.
- The example rule in the close-up (`curl → api.github.com`) is invented. Use the deny-all policy, which has no rules, or the allow example.

---

# Plan: Interactive architecture diagram and lesson on NVIDIA OpenShell

Status: **built and verified, 2026-11-12.** One decision remains open (see the end).

## Goal
One page that lets you understand OpenShell from the inside, and a guided lesson on top of it that carries over to running AI agents safely in general.

- **Explore mode:** every component, every boundary, and the path each kind of request takes. Hover over, tap or tab to any part and a panel explains it.
- **Learn mode:** nine short modules that use the same figures, with a predict-first question, recall checks, a command to run yourself, and the general principle.

Each panel has: an **ELI5** line (the playroom and babysitter analogy), **How it really works**, **Evidence** with a badge and audit row ids, and where relevant a **Gotcha** and a version note.

| Badge | Meaning |
|---|---|
| `OBSERVED` | seen on a real machine running 0.1.2 |
| `SOURCE` | read in NVIDIA/OpenShell at tag `v0.1.2` |
| `DOCS` | NVIDIA's docs as shipped with `v0.1.2` |
| `INFERRED` | reasoning, not proven |

## Scope
OpenShell **0.1.2 with the Docker driver on WSL 2**. Latest is 0.1.8. Anything not used in this setup (VM and Kubernetes drivers, providers, middleware) gets a note instead of being drawn as fact.

## Steps
- [x] 1. **Gather evidence.** `tasks/doc_audit.md` built from a live inspection and the OpenShell source at tag `v0.1.2`.
- [x] 2. **Close the gaps.** More source reading, then two live runs in throwaway sandboxes: run A (deny all) and run B (allow one host). Raw output in `evidence/runs/`.
- [x] 3. **Wireframe check.** Figure 1's arrows name mechanisms (`gRPC + mTLS`, `Docker API`, outbound session, channel).
- [x] 4. **Vertical slice**, then
- [x] 5. **the rest:** five figures, the limits strip, five request scenarios, nine lesson modules, the policy simulator with a seven-test capstone.
- [x] 6. **Verify.** See the review below.
- [x] 7. **Review.** Below.

## Review (2026-11-12)

### What was built
- `index.html`: one self-contained file, no libraries, opens by double-click.
  - Figure 1, system map, with step-through scenarios for exec, `connect()`, DNS lookup, file write and upload.
  - Figure 2, where each part of the policy file is enforced, with the deny-all and allow-example policies.
  - Figure 3, twelve locks in four groups on one shared kernel.
  - Figure 4, the `connect()` sequence with its deny and allow endings.
  - Figure 5, startup order, phases, the fail-closed sequence and generation identity.
  - A limits strip and a policy simulator.
- 87 panels, 26 scenario steps, 40 quiz questions.
- `tasks/doc_audit.md`: 100 claims. 95 verified (34 of them from source only), 1 corrected, 3 inferred, 1 unverified and not shown.

### How it was checked
- `python scripts/check_content.py`: every one of the 277 citation lists in the page points at an audit row that exists and is not unverified. Evidence that rests only on inferred rows carries the INFERRED badge.
- `scripts/selftest.sh` runs the page's built-in self-test in headless Chrome at 1440px and inside a 375px frame. It opens and pins all 87 panels and checks each fits the screen and has a badge; steps all 26 scenario steps and checks the right boxes light up; clicks every option of all 40 questions and checks the feedback; runs 10 simulator cases plus the capstone reference solution; and checks the page does not scroll sideways. Both widths pass with no failures.
- Screenshots were reviewed by eye for all figures at desktop width, light and dark, for a lesson module and the simulator, and for two views at 375px. Three defects were found and fixed: a hidden title in Figure 1, message numbers in Figure 4 that did not match their panels, and bold labels breaking onto their own line in Figure 2.

### What was not checked
- **No real browser session.** Everything ran in headless Chrome. Hover and touch were exercised through events, not a hand; Safari and Firefox were not tried.
- **"Try it" outputs are taken from the two recorded runs**, not from running each lesson command on its own afterwards. The commands are the ones in `evidence/inspect.sh` and `evidence/probe.py`, apart from two `grep` filters.
- **Reader simulation was done by the author.** Walking module 3 cold, the `connect()` path can be explained from Figure 4 and its panels alone. No second person has tried it.
- **Never tested live, shown with the SOURCE badge only:** the fail-closed freeze, a changed-binary denial, provider credentials, rule proposals, live policy updates, stop and start.

### Findings worth keeping
- The `connect()` mechanism is seccomp user notification. There is no proxy variable; a denial is `EACCES` in under 10 ms; an unused loopback port gives `ECONNREFUSED`, so `EACCES` specifically means "policy said no".
- The SSH server that receives exec belongs to the supervisor, not the workload. An early draft had this wrong.
- The agent only ever sees placeholder addresses (`198.18.x.x`), even on an allowed connection. The supervisor resolves, pins and dials the real ones.
- The log reports `NET:LISTEN 127.0.0.1:3128`, but nothing answers there from the workload or the host.
- `landlock.compatibility: best_effort` means that if file rules cannot be applied, the sandbox runs without them.
- Request rules default to `audit`, which logs and allows.
- The gateway refuses connections for a few seconds after WSL starts; scripts must wait for `openshell status`.

### Privacy
The page was first written with links into a private project. Those were removed from everything published. Rows that rest on that project's notes are marked `OBS-P` in the audit and say so. A local, uncommitted `local/project_links.js` can add an "In your project" section to panels for the author's own use; the published page works without it.

## Open decisions
1. **Licence:** none chosen. Without one, others may read the repository but not reuse it.
2. ~~GitHub Pages~~ Enabled 2026-11-15 from `main`: https://beese54.github.io/nvidia-openshell-architecture-lesson/
