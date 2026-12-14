# How OpenShell wants contributions

Read from the clone at tag `v0.1.12` (commit `2b9b535`) and compared with public `main` on 14
December 2026. Every rule has a file and line at `v0.1.12`. On `main` the rule files read the
same, except small edits to `CONTRIBUTING.md` (lines after 108 sit one to five lines higher) and
`AGENTS.md`. Nothing here has been sent to the project.

## Where the project lives and what to call it

- Repository: `github.com/ai-openshell/openshell`. The older `github.com/NVIDIA/OpenShell`
  address redirects there (checked anonymously on 14 December 2026). The rule files use the new
  address, for example `SECURITY.md:5` and `CONTRIBUTING.md:27`.
- Name: write "OpenShell". `docs/CONTRIBUTING.mdx:152` lists "Open Shell, openShell, Openshell,
  openshell" under "Do not use".
- Published docs: `docs.nvidia.com/openshell` (`README.md:14`); the source is `docs/`
  (`CONTRIBUTING.md:510` "`docs/` is the source-of-truth docs tree").
- Docker, Podman and VM drivers moved out: `.github/frozen-paths.toml:18` "Driver changes now go
  to https://github.com/ai-openshell/desktop." SDKs also (`AGENTS.md:217`, `:221`).

## The rule that shapes everything: issue first, accepted, then a pull request

- `CONTRIBUTING.md:527` "Every PR must close an existing issue, except automated dependency
  updates and the build and flaky-test fixes described below."
- `CONTRIBUTING.md:23` "Pull requests from authors without write access must link an issue
  labeled `state:accepted`." `CONTRIBUTING.md:529` "This applies to drafts".
- `CONTRIBUTING.md:138` the pull request counts only if "the PR author is that issue's submitter
  or a current assignee."
- `CONTRIBUTING.md:58` "Do not start substantial issue-backed work until a maintainer has
  accepted the issue".

There is no exception for a one-line docs fix, so for us nothing is a "direct PR". Every "send
first" item is an issue draft plus a PR draft, sent one or two at a time (`candidates.md`).

## Which kind of change needs what

| Change | What they ask for | Rule |
|---|---|---|
| Docs fix or docs gap | A Bug Report issue, then a PR after `state:accepted` | `CONTRIBUTING.md:48` lists "The available documentation or configuration does not explain how to complete a supported workflow" under "When to Open an Issue"; `.github/ISSUE_TEMPLATE/config.yml:1` "blank_issues_enabled: false" |
| Bug | Bug Report issue with reproduction steps | `CONTRIBUTING.md:40` "reproduction steps using only an OpenShell deployment, the OpenShell version and relevant environment" |
| Feature | Feature Request issue with a user story and a design | `CONTRIBUTING.md:479` "New features always start as GitHub issues using the feature request template." |
| RFC | Only when a maintainer asks for one from the issue and gives it a number | `rfc/README.md:5` "An RFC is created only when maintainers decide the originating issue needs that level of design review."; `rfc/README.md:92` "Do not open an RFC PR before an issue exists." Docs changes do not need one (`rfc/README.md:49`). |
| Question | GitHub Discussions, not an issue | `CONTRIBUTING.md:53` |

Every issue needs User Story, Problem Statement, Impact / Why This Matters and Acceptance
Criteria (`CONTRIBUTING.md:35-38`):

- `CONTRIBUTING.md:35` "attest that you personally use OpenShell and describe the specific use
  case and behavior you directly encountered or need. Agents must ask the human operator for
  this first-hand context before filing if it is missing." The owner writes this part.
- `CONTRIBUTING.md:40` "Frame every issue entirely in terms of OpenShell."
- Issue titles in their issue skill: `bug: <concise description>`, `feat: <concise description>`
  (`.agents/skills/create-github-issue/SKILL.md:26`, `:72`).

## Sign-off (DCO)

- `CONTRIBUTING.md:595` "All human contributions must include a `Signed-off-by` line in each
  commit message. ... The DCO check fails a PR if any of its commits lacks the trailer".
- Exact trailer, as written by `git commit --signoff` (`CONTRIBUTING.md:637`):
  `Signed-off-by: Full Name <email@example.com>`, name and email from git config
  (`AGENTS.md:212`). It certifies DCO 1.1 and is public and permanent (`DCO:1-34`).
- Cryptographic commit signing "applies to org members and collaborators only"
  (`CONTRIBUTING.md:643`). An outside contributor needs the sign-off only.

## Commit messages, PR titles, branch names

- Commits and PR titles: Conventional Commits, `<type>(<scope>): <description>`
  (`CONTRIBUTING.md:563-566`; `.agents/skills/create-github-pr/SKILL.md:102`). Types: feat, fix,
  docs, chore, refactor, test, ci, perf (`CONTRIBUTING.md:575-582`).
- Docs-only work uses `docs:` (`docs/CONTRIBUTING.mdx:164` "Open a PR with `docs:` as the
  conventional commit type.").
- PR body: the template headings Summary, Related Issue, Changes, Release Notes, Testing,
  Checklist (`.github/PULL_REQUEST_TEMPLATE.md:1-23`), with `Closes #NNN` (`CONTRIBUTING.md:140`).
- Branch: `docs/<issue-id>-<short-description>/<github-username>` (`docs/CONTRIBUTING.mdx:159`).
  Open the PR with "Allow edits by maintainers" on (`CONTRIBUTING.md:68`).

## Checks before a PR, and whether they need a full build

- `CONTRIBUTING.md:555` "Run docs validation when published docs or navigation change. These
  changes do not require full Rust or SDK suites when they cannot affect those components."
- `CONTRIBUTING.md:559` "`mise run ci` runs the full repository checks ... they are not blanket
  prerequisites for every change. Report what actually ran".
- Docs validation is `mise run docs` (`docs/CONTRIBUTING.mdx:46`, `:162`): the Fern check and a
  navigation check (`tasks/docs.toml:8`, `:17-28`), no Rust build. Without `mise`:
  `docs/CONTRIBUTING.mdx:49` "the equivalent commands from `fern/` are `fern docs dev` and
  `fern check`."
- A change to `skills/`, `examples/` or a `README.md` needs "formatting, links, YAML, and cross
  references as applicable" (`CONTRIBUTING.md:555`), not the Rust suites.
- CI for an outside contributor waits: `CI.md:9` "Workflow runs from outside contributors wait
  for a maintainer to approve them in the Actions tab."
- `CONTRIBUTING.md:647` "Only mark a checklist item as complete after you have run and verified
  it". A new docs page must be listed in `docs/index.yml` (`CONTRIBUTING.md:489`).

## AI-assisted and agent-written work

Their position: agents are welcome and the person is accountable. They do not ask for a
disclosure line. Their agent instructions ask for the opposite.

- `CONTRIBUTING.md:7` "You must understand your code. Using AI agents to write code is not just
  acceptable, it's how this project works. But you must be able to explain what your changes do".
- `CONTRIBUTING.md:9` "Submitting agent-generated code without understanding it ... wastes
  maintainer time and will result in your PR being closed. Repeat offenders will be blocked".
- `AGENTS.md:213` "Never mention Claude or any AI agent in commits, PR descriptions, or issues
  (no author attribution, no Co-Authored-By, no "Generated with" footers)".
- `CONTRIBUTING.md:42` "summarize any useful result in your own words rather than pasting a
  diagnostic transcript." `GOVERNANCE.md:27`: contributors answer for "the correctness and
  provenance of their work, including work created with AI tools or agents."
- The Feature Request form has an optional "Agent Investigation" box
  (`.github/ISSUE_TEMPLATE/feature_request.yml:76-80`). Docs reviewers "Watch for LLM-generated
  patterns (excessive bold, em dashes, filler)" (`docs/CONTRIBUTING.mdx:181`).

So the drafts carry no "prepared with AI" line and no AI trailer in anything meant to be pasted.
The owner must have read each cited line and be able to explain the change. Practice is looser
than the written rule: accepted public issue #6174 ends with a note that it was drafted by an AI
assistant and reviewed by a person. If the owner wants to disclose, ask a maintainer first.

## Who reviews docs

- A maintainer from `MAINTAINERS.md` must approve (`CONTRIBUTING.md:62`). Reviewers are added by
  label after acceptance (`CONTRIBUTING.md:68`); do not add `area:` or `topic:` labels yourself
  (`CONTRIBUTING.md:150`).
- `topic:documentation` is Drew Newberry, Kris Hicks and Piotr Mlocek (`REVIEWERS.md:102-110`).
  Upgrade, backup and restore fall under `topic:operability` (`REVIEWERS.md:186-194`).
- `.github/CODEOWNERS:1` "No wildcard rule." Code owners cover only CI and review machinery.

## Security: private route only

- `SECURITY.md:5` "Report OpenShell vulnerabilities through GitHub's private reporting form
  (https://github.com/ai-openshell/openshell/security/advisories/new). ... Do not disclose
  vulnerabilities in public issues, discussions, or pull requests." Repeated at
  `CONTRIBUTING.md:49`, `:129` and `.github/ISSUE_TEMPLATE/bug_report.yml:12`.
- The report needs three parts: Summary and impact, Scope and prerequisites, Reproduction and
  evidence (`.github/VULNERABILITY_REPORT.yml:13-53`).
- `SECURITY.md:19` "A human reporter must review the report, verify its accuracy, and be able to
  explain the attack scenario and supporting evidence. Distinguish reproduced behavior, code
  inspection, and unverified claims. Raw scanner output, agent transcripts, or speculative
  vulnerability lists alone are not sufficient."
- `SECURITY.md:21` reports without "concrete reproduction or code evidence will be returned".
  So each of our "private" items needs a reproduction or a code trace first, one report each.

## First-contribution etiquette they state

- Start from issues labeled `good first issue` (`CONTRIBUTING.md:27`).
- `CONTRIBUTING.md:33` "Search open and closed issues for the same need."
  `CONTRIBUTING.md:127` "Check for an existing owner, branch, or PR before starting."
- `AGENTS.md:258` "Scope changes to the issue at hand." One issue per PR (`CONTRIBUTING.md:527`).
  `AGENTS.md:242` "make the smallest necessary changes to the relevant published docs pages".
- `CONTRIBUTING.md:72` if a PR sits idle, "ask for a reviewer in the pull request or in the CNCF
  Slack channel rather than waiting." Issues go stale after 28 days (`CONTRIBUTING.md:516`).
