# 08. Feature request: show installed versus latest version and link the security advisories

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026).
- Route: Feature Request issue. Their form says "New features start here, not as RFC pull
  requests. If maintainers decide an RFC is necessary, they will request one from this issue and
  assign the RFC number." Do not write an RFC unless asked.
- Existing issues: none found that ask for this (anonymous searches: `update check newer
  version`, `version check latest release notify`, `check for updates`, `"new version" available
  CLI notify`, `outdated version warning`, `advisory GHSA notify`, `security advisories notify
  users`). See `contrib/candidates.md` for which of these searches completed. Search again from
  your own account before filing; their checklist asks you to confirm it.
- You write the User Story. Their rule: "Agents must ask the human operator for this first-hand
  context before filing if it is missing."
- Their rule "Frame every issue entirely in terms of OpenShell" (`CONTRIBUTING.md:40` area) pulls
  against mentioning your own tool. You asked for a note that you are building an
  outside-the-sandbox version and can share what you learn. I put it as one plain sentence under
  "Alternatives Considered", which is where their form asks about other ways to meet the need,
  and did not name the tool. Remove the sentence if you would sooner keep the issue strictly
  about OpenShell.
- Their agent rules say not to mention AI tools in issues. The "Agent Investigation" box is
  their own optional field for findings from a codebase search, so the findings are there in
  plain words, as their contributing guide asks ("summarize any useful result in your own words
  rather than pasting a diagnostic transcript").
- Possible extra evidence, not re-checked by me: the audit's web rows found that the project's
  own advisories do not appear in the global advisory database or in OSV, so a dependency
  scanner would not flag an old OpenShell install. If you confirm that yourself, add one
  sentence to "Impact"; it is the strongest reason for the advisories link.
- The proposal is a network call from the CLI. Expect a maintainer to ask about privacy and
  air-gapped use first. The design below is opt-in by being an explicit command.

---

## Issue (Feature Request form)

**Title:** `feat(cli): report installed versus latest release and link security advisories`

### User Story

[OWNER TO WRITE, in the form's own shape:
"I use OpenShell for <specific use case>.
I directly encountered or need <specific behavior>.
This affects <outcome>."
For example: that you run a gateway and CLI you installed some weeks ago, wanted to know whether
a newer or security release existed, and found no command that tells you.]

### Problem Statement

OpenShell does not tell an operator whether the installed CLI or gateway is behind the current
release, or whether a published security advisory applies to the installed version.

Today the pieces exist separately:

- `openshell --version` prints the CLI version, and `openshell status` prints the version the
  gateway reports.
- `install.sh` resolves the latest tagged release, but only when you run the installer again.
- Security advisories are published on the repository's advisories page, which `SECURITY.md`
  links.

Nothing compares the first with the second, and nothing points from the CLI to the third.

### Impact / Why This Matters

Without this, users must remember to visit the releases page and the advisories page and compare
version numbers by hand.

This matters because the release notes and the security policy both expect users to keep up:

- The support matrix says "Tagged stable releases generally go out every week" and "A security
  release may ship sooner."
- `SECURITY.md` says "Users of older patches must upgrade to the current maintenance patch.
  Security fixes may ship outside the regular release cadence."

A weekly cadence with out-of-band security releases means an install is usually behind within
days, and an operator has no signal from the product when that matters. The cost is highest for
single-operator installs, where nobody else is watching the release feed.

### Proposed Design

One explicit command that the operator runs when they want to know. It prints three things:
what is installed, what is current, and where the advisories are.

Notional example:

```shell
openshell version --check
```

```text
CLI        0.1.12
Gateway    0.1.12   (gateway "local")
Latest     <latest stable version and its date>

A newer stable release is available.
Release notes:        https://github.com/ai-openshell/openshell/releases/tag/<latest>
Security advisories:  https://github.com/ai-openshell/openshell/security/advisories
Upgrade:              <link to the installation page>
```

Behaviour from the operator's side:

- It runs only when asked. Plain `openshell --version` and `openshell status` stay offline and
  unchanged.
- It makes one anonymous read of the public release information and sends nothing about the
  install.
- If the lookup fails or the machine is offline, it prints the installed versions, says the
  latest version could not be read, and exits without an error status that would break scripts.
- `-o json` prints the same fields for automation.
- The exit status can distinguish "up to date" from "newer release available" behind a flag, so
  a scheduled job can alert.

What it deliberately does not do:

- It does not update anything. Upgrading stays with the install channel (script, package
  manager, Helm).
- It does not run in the background, on a timer, or as a side effect of other commands.
- It does not decide whether an advisory affects this install. It links the advisories page and
  leaves the reading to the operator. Matching advisories to installed versions can be a later
  step if maintainers want it.
- It does not involve the sandbox or the supervisor. Nothing inside a sandbox makes the call.

The command name, the output layout and the URLs above are placeholders for review.

### Acceptance Criteria

- [ ] An operator can run one documented command and see the installed CLI version, the
      version of the active gateway, and the latest stable release.
- [ ] The output includes a link to the repository's security advisories page.
- [ ] No network request for release information happens unless the operator runs that command.
- [ ] With no network, the command still prints the installed versions and states that the
      latest release could not be read.
- [ ] The command has machine-readable output.
- [ ] The installation page documents the command.

### Alternatives Considered

- **OpenShell extension points.** Middleware, interceptors and providers act on sandbox traffic
  and credentials. The question here is about the operator's own install, outside any sandbox,
  so I did not find an extension point that fits. I may have missed one.
- **Do nothing in the CLI and document the manual check.** A short "check whether you are
  current" section on the installation page, linking the releases and advisories pages, would
  cover part of the need with no code. I would be glad to draft that as a first step if it is
  preferred.
- **Watch the repository.** Subscribing to release and advisory notifications on the hosting
  site works for people with an account there who know to do it. It does not tell them what is
  installed on a given machine.
- **Package manager notifications.** Homebrew, `dnf` and `apt` report newer packages for
  installs that came from them. This does not cover the gateway image or the Helm chart, and it
  says nothing about advisories.
- **A check at gateway start-up or in `openshell status`.** This reaches more people but adds a
  network call nobody asked for, which seems the wrong default for a security tool and for
  air-gapped installs.
- **A separate tool outside OpenShell.** I am building a small host-side check of this kind for
  my own use, outside the sandbox, and can share what I learn from it here if that is useful.

### Agent Investigation

Read-only search of the source at tag `v0.1.12` and of `main`:

- No update or version check was found in the CLI or gateway crates. A search of `crates/` for
  `releases/latest`, "update check", "newer version", "self-update" and `check_for_update` found
  nothing relevant on either.
- The only place that resolves the latest release is the installer: `install.sh` says "When
  OPENSHELL_VERSION is unset, this resolves the latest tagged release from
  ${GITHUB_URL}/releases/latest."
- The gateway already reports its version to the CLI: `GetGatewayInfoResponse` has "OpenShell
  gateway binary version" as `gateway_version` in `proto/openshell.proto`, and `openshell status`
  prints it (`crates/openshell-cli/src/commands/gateway.rs`).
- Advisory data is checked for dependencies in CI (`.github/workflows/cargo-deny.yml`). No
  runtime lookup of the project's own advisories was found.
- The published docs have no page or section on checking whether an install is current.

Nothing was built or run for this investigation.

### Checklist

- [ ] I've reviewed existing issues and the published docs
- [ ] This is a design proposal, not a "please build this" request

---

## Evidence table (for the owner; file and line at `v0.1.12`)

| Statement | Where | On `main` | Exact words |
|---|---|---|---|
| Installer resolves latest | `install.sh:71-72` | `:63` | "When OPENSHELL_VERSION is unset, this resolves the latest tagged release from ${GITHUB_URL}/releases/latest." |
| Gateway reports its version | `proto/openshell.proto:1120-1121` | not re-read | "// OpenShell gateway binary version." then `string gateway_version = 2;` |
| CLI prints gateway version | `crates/openshell-cli/src/commands/gateway.rs:409` | not re-read | `version: info.gateway_version,` |
| `openshell status` exists | `crates/openshell-cli/src/main.rs:672-674` | not re-read | "/// Show gateway status and information." |
| Weekly cadence | `docs/about/support-matrix.mdx:29-31` | not re-read | "Tagged stable releases generally go out every week. ... A security release may ship sooner." |
| Must upgrade | `SECURITY.md:41` | same (file identical) | "Users of older patches must upgrade to the current maintenance patch. Security fixes may ship outside the regular release cadence." |
| Advisories page | `SECURITY.md:47` | same | "Published [GitHub Security Advisories (GHSA)](https://github.com/ai-openshell/openshell/security/advisories) describe impact, affected and fixed versions, and mitigation or upgrade instructions." |
| CI-only advisory check | `.github/workflows/cargo-deny.yml:4` | not re-read | `name: Cargo Deny (scheduled)` |

The notional example uses `0.1.12` as the installed version because that is the tag the text
was read at. The latest version, its date and the docs link are left as angle-bracket
placeholders on purpose. `openshell version --check` is a made-up name for review; today the
CLI has only the `--version` flag (`crates/openshell-cli/src/main.rs:548-550`).
