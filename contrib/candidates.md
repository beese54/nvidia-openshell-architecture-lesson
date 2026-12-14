# Contribution candidates for OpenShell

Prepared 14 December 2026. Nothing here has been sent. Rules for sending are in
`contrib/README.md`; drafts are in `contrib/drafts/`.

## How to read this

- **Evidence** is file and line at tag `v0.1.12` (commit `2b9b535`), read in the local clone. Each
  quote was found at that line by a text search in this session unless the row says "audit row
  only".
- **Still on main?** compares against the public `main` branch as one archive fetched
  anonymously on 14 December 2026 (commit `d870761`). "Still present" means the quoted text is
  still there; a different line number on `main` is given where it moved. "Fixed on main" means
  the text is gone or corrected. "Cannot tell" means the file moved out of the repository or the
  behaviour could not be judged from text.
- **Existing issue/PR** comes from anonymous searches of the repository's public issue and pull
  request list, 66 queries (those for the public rows are listed at the end). "None found" means a search ran and the results on the
  first page were not about this. "Not searched" means no query was aimed at it. A search like
  this can miss things; search again from your own account before filing.
- **Route.** Their rules have no direct pull request for outside contributors, not even for a
  one-word docs fix: "Every PR must close an existing issue" (`CONTRIBUTING.md:527`). So:
  - **Issue, then PR** = file the Bug Report form; open the pull request only after a maintainer
    labels the issue `state:accepted`; same account for both; `Closes #N` in the description.
  - **Feature Request** = file the Feature Request form; an RFC only if maintainers ask for one
    from that issue (`rfc/README.md:5`).
  - **Comment on #N** = an issue already covers it; do not open a second one.
  - **Private report** = the repository's private vulnerability form (`SECURITY.md:5`), and only
    with a reproduction or code trace (`SECURITY.md:19`, `:21`). Never a public issue.
- Nothing was run. Every row is a reading of text and code.

## The table

| # | Type | Title | The problem in one sentence | Evidence (file:line, both sides, with short exact quotes) | Audit rows | Still on main? | Existing issue/PR | Size | Proposed change | Route |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | example hardening | Compose setup is called "production-ready" | The page introduces the `deploy/docker/` Compose files as production-ready, and the files say sign-in is off and the setup suits local development. | `docs/how-it-works/gateways/container-deployment.mdx:155` "contains a production-ready Compose setup" vs `deploy/docker/gateway.toml:35` `allow_unauthenticated_users = true`; `deploy/docker/docker-compose.yml:74` "This is appropriate for local development." | GW9, GW10 | Still present, same lines | None found | trivial | Say "Compose setup for local development". Draft 01. | Issue, then PR |
| 2 | docs fix | Metrics page tells Helm users to set `service.metricsPort` to `0` | The metrics page gives a disable value that the chart rejects; the configuration page gives the right setting. | `docs/observability/gateway-metrics.mdx:30-31` "Set it to `0` to disable the endpoint." vs `docs/how-it-works/gateways/configuration.mdx:614` "Set `metrics.enabled=false` to disable" and `:621` "The chart rejects legacy disable values"; `deploy/helm/openshell/templates/_helpers.tpl:935` "service.metricsPort must be an integer between 1 and 65535; to disable metrics, set metrics.enabled=false" | GW71 | Still present (`gateway-metrics.mdx:30`; configuration `:611`, `:618`; helper `:983`) | #5474 and #5478, both closed, added `metrics.enabled`; nothing found about this leftover sentence | trivial | Replace the sentence with `metrics.enabled=false`. Draft 02. | Issue, then PR |
| 3 | docs fix | Setup page says the gateway image defaults to `:latest` | The values table gives `:latest` as the default image tag; the chart defaults the tag to its `appVersion`. | `docs/kubernetes/setup.mdx:301` "Defaults to `quay.io/ai-openshell/gateway:latest`." vs `deploy/helm/openshell/values.yaml:38` "Gateway image tag. Defaults to the chart appVersion when empty."; `deploy/helm/openshell/Chart.yaml:10` "appVersion doubles as the default image tag"; `deploy/helm/openshell/templates/_helpers.tpl:178` `default .Chart.AppVersion` | UP126 | Still present, same lines | None found (#5692, closed, is about `appVersion` labels) | trivial | Change the table cell. Draft 03. | Issue, then PR |
| 4 | docs fix | `ttl_secs` example comment says "defaults to 900 seconds" | The comment in the full example gives one default; the page text says omitting the key gives non-expiring sandbox session credentials and 900 seconds applies to extension tokens only. | `docs/how-it-works/gateways/configuration.mdx:469` "# Optional; defaults to 900 seconds." vs same page `:635` "Omit it for non-expiring local sandbox session credentials" and "Typed extension JWTs retain a 900-second default when the field is omitted."; `crates/openshell-core/src/config.rs:1336` "Omission selects non-expiring sandbox" | GW54, GW109 | Still present (`:466`, `:632`) | None found (#2636, closed, is a dev-script fix) | trivial | Reword the comment. Draft 04. | Issue, then PR |
| 5 | docs fix | Public policy skill says an empty `binaries` list means any binary | The skill tells agents the opposite of the policy reference. | `skills/generate-sandbox-policy/SKILL.md:495` "An empty `binaries` list means any binary, so leaving it off widens the rule to every process." vs `docs/how-it-works/policies/schema.mdx:118` "An empty list matches no binary." and `docs/how-it-works/policies/network-rules.mdx:74` "matches no binary and allows nothing." | PL33, PL111, PL contradiction 1 | Still present (`SKILL.md:497`) | #3476, closed, settled the meaning; #6212, open, is about the advisor, not the skill | trivial | Replace the sentence. Draft 05. | Issue, then PR |
| 6 | docs fix | Profile example comment lists five of seven refresh strategies | The "Accepted values" comment in the example omits two strategies that the table on the same page and the parser accept. | `docs/how-it-works/providers/profiles.mdx:434-436` "# Accepted values: ... google_service_account_jwt." vs same page `:582` "`aws_sts_assume_role`", `:583` "`github_app_installation`"; `crates/openshell-providers/src/profiles.rs:1423-1424` | CR105 | Still present, same lines | None found; open PR #3975 adds strategies and may touch these lines | trivial | Add the two names. Draft 06. | Issue, then PR |
| 7 | docs fix | "256 per-supervisor limit" on the high-availability page | The monitoring table names a limit of 256; the same page, the chart and the code give a configurable limit with default 128 and maximum 1024. | `docs/kubernetes/high-availability.mdx:226` "against the 256 per-supervisor limit." vs same page `:688` "`supervisor.pool.maxInstancesPerMember` \| `128` \| `1` to `1024`"; `crates/openshell-supervisor-control/src/pool_limits.rs:20` `DEFAULT_MAX_INSTANCES_PER_MEMBER: usize = 128` | GW88 | Still present (`:226`; table at `:681`, default now "`128` (`300` with `supervisor_topology: node`)") | None found (#5748, #5756, closed, added the setting) | trivial | Name the setting, drop the number. Draft 07. | Issue, then PR |
| 8 | feature idea | No way to learn that an install is behind, or that an advisory exists | Neither the CLI nor the gateway compares the installed version with the latest release or points to the project's security advisories. | `install.sh:71-72` "this resolves the latest tagged release" (installer only); `proto/openshell.proto:1120-1121` "OpenShell gateway binary version." (version is reported); `SECURITY.md:41` "Users of older patches must upgrade to the current maintenance patch."; `SECURITY.md:47` advisories page; `docs/about/support-matrix.mdx:29-31` "Tagged stable releases generally go out every week"; no check found in `crates/` | UP124, UP125, VS22, VS105, VS120 | Still present (no check found on `main`) | None found in seven searches | medium; RFC only if maintainers ask | An explicit command that prints installed, latest, and the advisories link. Draft 08. | Feature Request |
| 9 | docs gap | No single page on upgrading, backing up and going back | More than twenty statements on upgrade, backup, pinning and rollback sit on nine docs pages, with more in the installer and packaging files; "Upgrade Guides" has two pages. | `docs/sdk/protobuf-time-types.mdx:43` "Back up the SQLite database or PostgreSQL database."; `:59` "Restore the backup ... with the previous OpenShell version"; `docs/how-it-works/gateways/configuration.mdx:24` "a backup must use `sqlite3 openshell.db \".backup <copy>\"`"; `docs/kubernetes/setup.mdx:249` "Running sandboxes keep their supervisor and sandbox runtime images until they stop."; `docs/how-it-works/gateways/configuration.mdx:2527` "rollback to lease-based installations are unsupported"; full list in draft 09 | UP55 to UP58, UP89 to UP101, UP122, UP123 | Still present; two rollback sentences are gone or reworded on `main` (see draft 09, rows 25, 26, 30) | **#6174, open, `state:accepted`, `topic:documentation`, no assignee**: asks for an upgrade guide, a backup step and a way back. #2975, open: upgrade test suite. #3063, closed: the 0.1.0 guide | medium | One gathering page under "Upgrade Guides". Draft 09. | Comment on #6174; separate Feature Request only if a maintainer asks |
| 10 | feature idea | An approval can be undone by RPC but not from the CLI | The gateway has an RPC that reverses an approval and one that edits a pending proposal; the CLI has neither, and one docs page calls approval permanent. | `proto/openshell.proto:860-861` "Reverse an approval (remove merged rule from active policy)." `rpc UndoDraftChunk(`; `:851` `rpc EditDraftChunk`; `docs/how-it-works/policies/advisor.mdx:141` "When you approve, remove, or undo a rule" vs `docs/security/best-practices.mdx:155` "permanently widens the running sandbox's policy"; `crates/openshell-cli/src/main.rs:2199` `enum DraftCommands` (Get, Approve, Reject, ApproveAll, Clear, History) | PL182, PL216, PL218 | Still present | None found for undo; #5701, open, is nearby (draft list paging and clearing); #2881, closed, asked for expiring approvals | small for the docs sentence; medium for a command | Ask whether `openshell rule undo` is wanted; fix "permanently" either way. | Feature Request |
| 11 | bug | Jupyter example policy uses identities the validator rejects | The shipped example sets a named user and group where the schema and the validator accept only `sandbox` or a number. | `examples/jupyter-sandbox/policy.yaml:15-16` `run_as_user: jovyan`, `run_as_group: users` vs `docs/how-it-works/policies/schema.mdx:94` "`sandbox` or a numeric UID for the workload."; `crates/openshell-policy/src/lib.rs:1433` "must be 'sandbox' or a numeric UID/GID in range" | PL24, PL25, PL contradiction 4 | Still present (`policy.yaml:15`; `lib.rs:1435`) | None found (#2252, #2253, closed, added the example) | small | Run the example once; if it is rejected, file with the error text and fix the two values. | Issue, then PR (owner must reproduce first) |
| 12 | example hardening | Policy-advisor example rule has no `binaries` and is labelled as allowing one API | The example's comment says the policy allows the Anthropic API; its only rule has no `binaries`, which the reference says matches no binary. | `examples/policy-advisor/sandbox-policy.yaml:4` "# Restrictive sandbox policy: only Anthropic API is allowed." with the rule at `:11-14` (no `binaries` key in the file) vs `docs/how-it-works/policies/schema.mdx:118` "An empty list matches no binary." | PL contradiction 1 | Still present | #6212, open, is the related advisor behaviour | small | Add a `binaries` entry or correct the comment. | Issue, then PR |
| 13 | docs gap | `sandbox suspend` exists; no page says which drivers support it | The CLI offers suspend and resume; every driver shipped at `v0.1.12` refuses the call; the docs do not say so. | `crates/openshell-cli/src/main.rs:1824-1827` "Requires a compute driver and isolation backend that support suspend and resume." vs `crates/openshell-driver-docker/src/lib.rs:3343`, `crates/openshell-driver-podman/src/grpc.rs:166`, `crates/openshell-driver-kubernetes/src/grpc.rs:185`, `crates/openshell-driver-vm/src/driver.rs:5410` "does not support sandbox suspend" | RT113, RT114 | Still present for the CLI text and the Kubernetes driver; Docker, Podman and VM driver sources are no longer in this repository | None found | small | One sentence on the sandboxes page naming the supported backends. | Issue, then PR |
| 14 | withheld | Withheld | Withheld until OpenShell's maintainers have answered a private report. | n/a | n/a | n/a | n/a | n/a | n/a | Private report |
| 15 | docs fix | Graph tutorial says a provider needs an initial credential | The tutorial and the profiles page disagree on whether a provider can be created without `--credential`. | `docs/tutorials/microsoft-graph-provider-refresh.mdx:112` "The current CLI requires an initial credential at provider creation time." vs `docs/how-it-works/providers/profiles.mdx:976` "can be created without `--credential`." | CR101 | Still present | None found | trivial | Ask which is current; fix the other. | Issue, then PR |
| 16 | docs fix | Two outcomes given for `allowed_ips` that overlaps blocked ranges | One page says such a policy blocks every connection to the endpoint; another says it fails to load. | `docs/how-it-works/policies/schema.mdx:149-151` "in a complete policy such an entry blocks every connection to the endpoint." vs `docs/security/best-practices.mdx:142` "fail to load with a clear validation error." | PL53 | Still present | None found (PR #815, closed, added load-time validation) | trivial | Ask which is current; fix the other. | Issue, then PR |
| 17 | docs fix | "Operator Approval" default reads as on; the advisor is off by default | The best-practices table says the default is "Enabled" without saying it means OpenShell's own drafts. | `docs/security/best-practices.mdx:146-153` "Enabled. The proxy blocks unlisted endpoints and requires approval." vs `docs/how-it-works/policies/advisor.mdx:20-21` "The policy advisor is off by default." | PL154, PL157, PL contradiction 11 | Still present | None found | trivial | Say what is on by default and what is opt-in. | Issue, then PR |
| 18 | docs fix | "Every `network_policies` entry requires a `binaries` list" | Best practices says required; the schema table marks the field not required. | `docs/security/best-practices.mdx:95` "Every `network_policies` entry requires a `binaries` list." vs `docs/how-it-works/policies/schema.mdx:118` Required column "No" | PL contradiction 10 | Still present | Not searched | trivial | Reword to "a rule without `binaries` allows nothing". Could ride with row 5. | Issue, then PR |
| 19 | docs gap | `protocol: sql` is accepted but not in the schema page | The validator and the proto list seven protocol values; the schema page lists six. | `crates/openshell-core/src/policy_l7.rs:261` "expected tcp, rest, websocket, graphql, sql, json-rpc, or mcp"; `proto/sandbox.proto:182-183`; `crates/openshell-policy/src/lib.rs:2034` "SQL enforcement requires full SQL parsing; use enforcement: audit" vs `docs/how-it-works/policies/schema.mdx:161` (six values) | PL56, PL209 to PL211, PL contradiction 12 | Still present | None found | small | Document the value and its limits, or say it is not supported. | Issue, then PR |
| 20 | docs fix | Proto comment says `websocket_credential_rewrite` applies on a `rest` endpoint | The proto comment and the schema page name different protocols for the same field. | `proto/sandbox.proto:229-231` "When true on a \"rest\" endpoint, OpenShell rewrites credential placeholders" vs `docs/how-it-works/policies/schema.mdx:175` "Requires `protocol: websocket`." | PL94, PL contradiction 8 | Still present | None found (PR #5336, closed, aligned REST and WebSocket handling) | trivial | Update the comment. | Issue, then PR |
| 21 | docs fix | `port` together with `ports` | The schema page says not to set both; the proto says `ports` wins when both are set. | `docs/how-it-works/policies/schema.mdx:133` "Use instead of `port`, not with it." vs `proto/sandbox.proto:204` "If both are set, `ports` takes precedence." | PL43, PL234, PL contradiction 3 | Still present | Not searched | trivial | Say what happens when both are set. | Issue, then PR |
| 22 | docs gap | macOS install section does not say Apple Silicon only | The installer refuses Intel Macs; the install page's macOS section does not mention it. | `docs/about/installation.mdx:93` "The script installs OpenShell with Homebrew and runs the gateway as a Homebrew service" vs `install.sh:729` "Intel macOS is not supported because no x86_64-apple-darwin release assets are published"; `docs/about/support-matrix.mdx:56` "Apple Silicon (arm64) \| Supported" | UP46 | Still present (`installation.mdx:76`, `install.sh:605`) | None found | trivial | Add "Apple Silicon" to the sentence. | Issue, then PR |
| 23 | docs gap | `rule clear` and `rule history` are not in the docs | Two CLI commands appear only in the CLI skill and the source. | `crates/openshell-cli/src/main.rs:2248`, `:2255`; `skills/openshell-cli/SKILL.md:854`; no hit for `rule clear` or `rule history` under `docs/`. (`rule approve-all` is documented at `docs/about/run-your-first-agent.mdx:102-105`.) | PL173, PL174 | Still present | #5701, open, nearby; #5556 and #5576, closed, are about `rule history` output | small | Add both to the advisor page. | Issue, then PR |
| 24 | docs fix | CLI skill gives one condition for automatic approval; the docs give two | The skill mentions only the prover result; the advisor page also requires that the destination is not flagged. | `skills/openshell-cli/SKILL.md:848` "`auto` approves only valid effective-policy candidates with an empty prover delta" vs `docs/how-it-works/policies/advisor.mdx:156-161` "when both of these are true" ... "OpenShell has not flagged the proposal's destination." | PL176, PL contradiction 7 | Still present (`SKILL.md:845`) | Not searched | trivial | Add the second condition to the skill. | Issue, then PR |
| 25 | docs fix | AppArmor comment in the configuration example | The example comment calls `Unconfined` the "supervisor-compatible default"; the driver default leaves the profile unset. | `docs/how-it-works/gateways/configuration.mdx:2077-2079` "# Explicit supervisor-compatible default." `app_armor_profile = "Unconfined"` vs `crates/openshell-driver-docker/src/lib.rs:356` `app_armor_profile: None,`; `crates/openshell-core/src/config.rs:1053` "An omitted value leaves the runtime default unchanged" | RT119, RT120 | Still present in the docs (`:2067`); Docker driver source no longer in this repository | None found | trivial | Reword the comment so "default" is not read as the driver default. | Issue, then PR |
| 26 | docs fix | `openshell-sandbox` is called the supervisor binary on one page | Two pages give the same binary different roles. | `docs/how-it-works/gateways/container-deployment.mdx:32` "The gateway bind-mounts the `openshell-sandbox` supervisor" vs `docs/about/support-matrix.mdx:84` "`openshell-sandbox` is the trusted workload-side runtime binary." | UP127 | Still present | Not searched | trivial | Use one name for the role. | Issue, then PR |
| 27 | docs gap | Telemetry page does not name the destination or the endpoint override | The page says what is collected and how to turn it off; it does not say where events go, that an environment variable changes the destination, or how the published report knows a country. | `crates/openshell-core/src/telemetry.rs:27` `DEFAULT_ENDPOINT`, `:340` `OPENSHELL_TELEMETRY_ENDPOINT`; `telemetry/2026-08-10.md:27` "Where sandboxes are created. The United States again leads"; `docs/observability/telemetry.mdx` has no hit for either | LG119 to LG125, LG140, LG141 | Still present | None found | small | Add destination, override and a sentence on location. | Issue, then PR |
| 28 | docs gap | No procedure for rotating locally generated certificates and keys | For local installs the only guidance found is a recovery hint in an error message. | `crates/openshell-server/src/certgen.rs:692` "partial PKI state in {dir}: some files exist but not all. Recover with: rm -rf {dir}"; `docs/how-it-works/gateways/authentication.mdx:136` "rotate the client certificate to regain access" (no steps); Kubernetes rotation is covered at `docs/kubernetes/managing-certificates.mdx:16` | GW46, GW49, GW115 | Cannot tell (docs on `main` not re-read for this) | None found (open PR #6509 is about discovery credentials, not these) | small | Ask whether a procedure exists; document it. | Issue, then PR |
| 29 | docs fix | OpenShift steps register an `https://` URL, then say the gateway runs plaintext HTTP | Two sentences six lines apart disagree on the scheme. | `docs/kubernetes/openshift.mdx:86` `openshell gateway add https://127.0.0.1:8080 --local --name openshift` vs `:92` "The steps above run the gateway over plaintext HTTP for quick evaluation." | RT could-not-confirm | Still present | None found (#2812, #2091, #2094, closed, reworked the guide) | trivial | Ask which is right; fix the other. | Issue, then PR |
| 30 | docs fix | Which 0.0.x installs cannot be upgraded in place | The upgrade guide says all 0.0.x; the installer's guard names only versions before 0.0.37. | `docs/upgrade/0-1-0.mdx:11` "Local OpenShell 0.0.x installations cannot be upgraded in place." vs `install.sh:65` "pre-v0.0.37 or non-snap installation." | UP128 | Still present (`install.sh:56`) | Not searched | trivial | Align the two. | Issue, then PR |
| 31 | docs fix | Symlinks in policy binary paths | The policy pages say to list real paths; the Cedar page speaks of a YAML path matching "symlink included". | `docs/how-it-works/policies/network-rules.mdx:65` "so list real paths rather than symlinks." vs `docs/how-it-works/policies/cedar.mdx:113` "the way a YAML binary path matches it, symlink included" | PL106, PL contradiction 6 | Still present | None found (#4834, closed, is related) | trivial | Ask which is current. | Issue, then PR |
| 32 | docs fix | AWS page exports the word `placeholder`; the profile says no configuration is needed | The page and the shipped profile comment read differently. The audit's reviewer doubted this is a real conflict. | `docs/how-it-works/providers/aws.mdx:216` `export AWS_ACCESS_KEY_ID=placeholder` vs `providers/aws.yaml:14` "as the standard AWS_* environment variables, so clients pick" | CR104 | Still present | Not searched | trivial | Low priority; ask before proposing. | Issue, then PR |
| 33 | docs gap | `openshell logs` returns 200 lines by default; not stated | The default is only in the CLI source. | `crates/openshell-cli/src/main.rs:591-592` "Number of log lines to return." `default_value_t = 200`; no mention in `docs/observability/accessing-logs.mdx` | LG section 13 | Still present | Not searched | trivial | One sentence. | Issue, then PR |
| 34 | docs fix | Example log lines differ between pages | The same events are shown with different fields and reasons on four pages. | `docs/observability/accessing-logs.mdx:23` "[policy:github_api]" vs `docs/observability/logging.mdx:37` "[policy:github_api engine:opa]"; `logging.mdx:147` "[reason:no matching policy]" vs `docs/observability/overview.mdx:92` "[reason:transparent_tcp_policy_denied]"; `docs/tutorials/first-network-policy.mdx:177` "engine:l7" | LG131 to LG133, LG135 | Cannot tell: pages were reorganised on `main` (`logs.mdx`, `ocsf-events.mdx`) and #6244 changed the policy field; which line is right needs a running sandbox | #6244, closed | small | Capture real lines once, then align the pages. | Issue, then PR (owner must capture lines first) |
| 35 | docs fix | Event table lists "Inference calls" under API Activity | The audit found no emitter for inference events in the code at `v0.1.12`; I did not settle it. | `docs/observability/logging.mdx:64` "\| `API:` \| API Activity \| 6003 \| Inference calls, gateway authorization denials \|"; `docs/upgrade/0-1-0.mdx:97` (managed inference removed, audit row only) | LG9 | Still present (moved to `docs/observability/ocsf-events.mdx:28`) | PR #2664, closed, once added such events | trivial | Ask; do not assert. | Issue, then PR |
| 36 | docs fix | JSON examples carry product version `0.1.4` | Cosmetic. | `docs/observability/ocsf-json-export.mdx:197` `"version": "0.1.4"` | LG134 | Still present (moved to `docs/observability/ocsf-events.mdx:88`, `:147`) | Not searched | trivial | Probably not worth an issue alone. | Issue, then PR |
| 37 | docs fix | Driver READMEs say "mutual TLS" for the supervisor link | The architecture page says no TLS client certificate is used. | `crates/openshell-driver-podman/README.md:84` "mutual TLS material", `crates/openshell-driver-vm/README.md:44` "mutual TLS" vs `docs/about/architecture.mdx:137` "No TLS client certificate is used." | RT100, RT101 | Cannot tell: both READMEs left this repository (`.github/frozen-paths.toml:18` points to `ai-openshell/desktop`), which I did not fetch | None found here | trivial | Check the other repository first. | Issue in `ai-openshell/desktop` |
| 38 | bug | OpenShell's own drafts can have no `binaries` | Already reported upstream; listed so it is not filed twice. | `docs/how-it-works/policies/advisor.mdx:55` "Each draft allows one binary to" vs code that builds drafts with an empty list (audit rows only) | PL158, PL222, PL223, PL contradiction 15 | Still present per the open issue | **#6212, open** | n/a | None. Add a comment only if you have a first-hand case. | Comment on #6212 |
| 39 | docs fix | "Rollback to lease-based installations are unsupported" lacked the release note's exception | The docs sentence was firmer than the release note. | `docs/how-it-works/gateways/configuration.mdx:2527-2528` "Mixed lease/report versions and rollback to lease-based installations are unsupported." | VS107 | **Fixed on main** (sentence gone) | n/a | n/a | None. | n/a |

## Send first

Seven small fixes with text on both sides, all still on `main`, each with a draft. In order:

1. Compose setup is called "production-ready" (row 1, draft 01)
2. Metrics page tells Helm users to set `service.metricsPort` to `0` (row 2, draft 02)
3. Setup page says the gateway image defaults to `:latest` (row 3, draft 03)
4. `ttl_secs` example comment says "defaults to 900 seconds" (row 4, draft 04)
5. Public policy skill says an empty `binaries` list means any binary (row 5, draft 05)
6. Profile example comment lists five of seven refresh strategies (row 6, draft 06)
7. "256 per-supervisor limit" on the high-availability page (row 7, draft 07)

Seven separate issues from a new account in one day would read as a batch from a tool. Their
guide asks for first-hand use and one accepted issue per pull request. A reasonable pace is one
or two issues, wait for the response, then the rest. Rows 1 and 2 are the strongest.

## Worth a discussion

- **Update and advisory check** (row 8, draft 08). Feature Request; a maintainer decides whether
  it needs an RFC.
- **Upgrade, back up and go back page** (row 9, draft 09). Covered by accepted issue #6174;
  offer the docs slice there.
- **A CLI command for the approval-undo RPC** (row 10). Ask first whether it is wanted; the
  "permanently widens" sentence can be fixed either way.
- **Jupyter example policy** (row 11) and **policy-advisor example** (row 12). Shipped examples
  that, by the reference, cannot work as labelled. Each needs one real run before filing.
- **Suspend support statement** (row 13), **`protocol: sql`** (row 19), **telemetry destination** (row 27), **certificate rotation for
  local installs** (row 28). Docs gaps where a maintainer has to say what the intended behaviour
  is.
- **Example log lines** (row 34). Needs lines captured from a running sandbox.

## Private

13 further rows (numbers 40 to 52) touch a security control. None is a confirmed weakness;
each is untested reasoning or a docs disagreement. They are kept in a folder that git ignores
(`contrib/private/`) and are not described here. If one is reproduced it goes to the project's
private reporting form.

## Counts

By type: docs fix 24, docs gap 8, example hardening 2, feature idea 2, bug 2, security (private)
13, withheld 1. Total 52.

By status on `main`: still present 41 (34 public, 6 private where the docs lines were checked, 1 withheld),
fixed on main 1, cannot tell 10 (3 public: rows 28, 34, 37; 7 private).

Already covered upstream: row 9 (#6174) and row 38 (#6212).

## Not included, and why

- Review rows that correct the audit's own wording and say nothing new about OpenShell.
- The advisory whose version range is wider than its text supports (audit row VS100), and the
  finding that the project's advisories are missing from the global advisory database and OSV
  (VS105, VS120). Both rest on web pages, not on a file in the clone, and I did not fetch them
  again. The second would be good supporting evidence for row 8 if you confirm it.
- `protocol: tcp` driver support, the default enforcement mode in the skill, and the
  provider-rules code comment (PL contradictions 5 and 9): no clear wrong sentence to point at.
- Could-not-confirm items that are plain unknowns with no text to fix (resource limits, minimum
  host versions, policy hash algorithm, multi-replica `logs`).

## What could not be checked

- Nothing was built or run, so no behaviour is observed. Rows 11, 12, 34 and every private row
  need a real run.
- "Which side is right" is open for rows 15, 16, 20, 21, 29, 30, 31, 32 and 35.
- The public search was anonymous: keyword search of titles and bodies, first ten results per
  query. 65 of 66 queries completed; the one that failed was re-run in a shorter form. It cannot see private advisories or draft work, and a keyword
  search can miss an issue worded differently.
- `ai-openshell/desktop` was not fetched, so row 37 and the Docker, Podman, VM, RPM and snap
  material that moved there are unchecked on `main`.
- `OW.md`, `VS.md` and `WP.md` were not mined row by row; only their review file was read.

## Search notes

All queries were `repo:ai-openshell/openshell` plus public product terms, sent without sign-in to
the public search API on 14 December 2026. Only the first ten results of each were read.

Aimed at the "send first" rows: `"production-ready" compose`; `docker-compose production`;
`ttl_secs 900 seconds`; `ttl_secs gateway_jwt docs`; `"per-supervisor limit"`;
`maxInstancesPerMember`; `appVersion gateway image tag latest docs`; `"gateway.image.tag"`;
`metricsPort disable metrics.enabled`; `aws_sts_assume_role github_app_installation accepted
values`; `refresh strategy docs comment`; `empty binaries "any binary"`; `empty network binary
scope semantics in:title`; `inert rule no binaries in:title`.

Aimed at the update check and the upgrade page: `update check newer version`; `version check
latest release notify`; `check for updates`; `"new version" available CLI notify`; `outdated
version warning`; `advisory GHSA notify`; `security advisories notify users`; `rollback`;
`downgrade`; `"helm rollback"`; `backup restore database`; `upgrade documentation page`;
`upgrade guide docs backup`; `rolling back past a migration in:title`; `"version skew"`;
`compatibility matrix CLI gateway version`; `qualify install.sh installs and upgrades in:title`.

Aimed at the other rows: `jovyan`; `run_as_user jupyter example`; `jupyter policy`; `"initial
credential" provider create`; `"Inference calls"`; `"Intel macOS"`; `"Apple Silicon" Intel`;
`allowed_ips overlap "fail to load"`; `allowed_ips loopback docs`; `websocket_credential_rewrite
rest`; `protocol sql undocumented`; `"protocol: sql"`; `app_armor_profile Unconfined default`
(failed, rate limited) and `app_armor_profile Unconfined` (ran); `transparent_tcp_policy_denied`;
`"no matching policy"`; `engine:l7 engine:opa`; `UndoDraftChunk`; `rule undo approval`; `revert
approved rule`; `"rule history"`; `"approve-all"`; `"Operator Approval" best practices`;
`"mutual TLS" README`; `openshift plaintext https`; `sandbox suspend resume driver support`;
`telemetry country`; `rotate CA certificate gateway`. Queries aimed at the private rows and the
withheld row are not listed.

Zero results: `"production-ready" compose`, `run_as_user jupyter example`, `advisory GHSA
notify`, `security advisories notify users`, `"Operator Approval" best practices`,
`telemetry country`, and one query aimed at a private row.

Issues and pull requests that matter, all named in the table: #6174 (row 9), #6212 (rows 5, 12,
38), #3476 (row 5), #5474 and #5478 (row 2), #3975 (row 6), #5701 (rows 10, 23), #6244 (row 34),
#5177 (row 48), #5948, #6375 and #6503 (row 40).
