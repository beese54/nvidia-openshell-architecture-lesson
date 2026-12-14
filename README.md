# OpenShell from the inside

Two interactive pages about [NVIDIA OpenShell](https://github.com/NVIDIA/OpenShell), the sandbox
that runs an AI agent in a closed room, and what it teaches about running agents safely. Claims on
the pages cite rows of evidence kept in this repository.

- **The guide** (OpenShell 0.1.12): what the safe room is, where it can still break, a plan for
  your own setup and a starter kit.
  https://beese54.github.io/nvidia-openshell-architecture-lesson/guide/?lesson=openshell-safe-room
- **The older lesson** (OpenShell 0.1.2): an architecture diagram with a guided tour, ten short
  modules and a network-rule simulator.
  https://beese54.github.io/nvidia-openshell-architecture-lesson/

This is an independent study project. It is not affiliated with or endorsed by NVIDIA or OWASP.

![The system map: a gateway, a supervisor container and a workload container on one host](docs/screenshot.png)

## Run it locally

Needs Node.js 20 or newer. The pages themselves have no dependencies and no build step.

```bash
node tools/serve.mjs 5190
```

Then open http://localhost:5190/guide/?lesson=openshell-safe-room for the guide, or
http://localhost:5190/ for the older lesson.

## What else is here

- **The Inspector** (`watch/`): a read-only check of a machine that runs OpenShell against the
  weak-point register; its report stays on that machine. It proposes; a person approves every
  change.
- **Upkeep** (`upkeep/`): the agent may suggest an update but can never apply one; a second check
  made outside its room gives its own opinion, a backup is taken first, and the Inspector looks
  again afterwards. It proposes; a person approves every change.
- **The evidence**: `tasks/audit_v12/` (rows for 0.1.12, each with its source and status),
  `tasks/doc_audit.md` (rows for 0.1.2), and `register/weak-points.json`, the weak-point register
  the guide and the Inspector read.
- **One machine's details stay off the repository.** A real inventory and parts list are
  git-ignored; `evidence/inventory.example.md` and `upkeep/manifest.example.json` show their shape
  with invented values. Before a push, `tools/check-secrets.mjs` and `tools/check-public.mjs` scan
  what would be published (`bash init.sh` turns the hooks on).

## Checks

```bash
node tools/validate-lesson.mjs guide/lessons/*.json
node tools/check-threats.mjs      # threat map verdicts and second marks, no browser
node tools/check-inspector.mjs
node tools/check-upkeep.mjs
node tools/check-audit.mjs        # needs the OpenShell v0.1.12 clone in .cache/ (it says how)
python scripts/check_content.py   # the older lesson
```

## Licence

Code under `tools/`, `guide/src/`, `watch/`, `upkeep/` and `scripts/` is under the MIT licence.
Everything else, including the page content, the lesson data and the pictures, is under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), because the guide builds on the
OWASP Top 10 for Agentic Applications, which OWASP publishes under that licence. See `LICENSE`.

## Report a problem

Open an issue on this repository: say which page and section, what it says and what you expected.
Please do not put the details of a security weakness in a public issue: open an issue asking for a
private contact instead. A flaw in OpenShell itself belongs with OpenShell's maintainers, through
the security policy in their repository.
