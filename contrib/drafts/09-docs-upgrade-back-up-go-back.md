# 09. Docs proposal: one page for "Upgrade, back up and go back"

Owner notes (not part of anything to send)

- Status: prepared, not sent. Statements checked at `v0.1.12` and on `main` (commit `d870761`,
  14 December 2026).
- **An accepted issue already covers most of this.** #6174, open, labelled `state:accepted`,
  `topic:documentation` and `topic:operability`, no assignee when checked: "feat(upgrade): keep
  running sandboxes working across a gateway upgrade, and support rolling back past a
  migration". Its acceptance criteria include "Each release documents what happens to running
  sandboxes on upgrade" and "The upgrade docs include a tested rollback procedure". Its text
  also names #2975 (an upgrade test suite) and #4398 (per-release upgrade notes); I did not open
  those two.
- So the right first step is not a new issue. Their rules: "Search open and closed issues for
  the same need", and a pull request counts as accepted work only when "the PR author is that
  issue's submitter or a current assignee". Route:
  1. Comment on #6174 offering the gathering page as a first, docs-only slice (section A).
  2. Open a pull request only if a maintainer assigns you or asks for a separate issue. If they
     ask for a separate issue, use section B.
- RFC: not needed for docs ("Documentation changes" are in the list of work that does not need
  an RFC, `rfc/README.md:49`). The engineering half of #6174 (a real way back) may get an RFC
  from the maintainers; that is theirs to call.
- What this page can honestly be: a gathering of statements the docs already make, plus a short
  list of questions only maintainers can answer. It cannot be "a tested rollback procedure". I
  ran nothing, and the docs do not contain one.
- You write the first-hand sentence in the comment. No AI line in the text (their written rule).

---

## A. Comment for #6174 (recommended route)

```markdown
[OWNER: one first-hand sentence, for example which install channel you run and that you looked
for upgrade and rollback guidance before upgrading.]

While reading the docs for this I listed every statement they make today about upgrading,
backing up and going back. There are about twenty, spread over nine pages (installation,
Kubernetes setup, high availability, gateway configuration, sandboxes, providers, the 0.1.0
upgrade guide, the protobuf time types page and the support matrix). A reader who opens
"Upgrade Guides" finds only the 0.1.0 guide and the registry move.

Would a docs-only first slice help here: one page under "Upgrade Guides" that gathers those
existing statements in upgrade order, links back to each source, and says plainly where the docs
are silent? It would not claim a tested rollback procedure and would not change behavior. It
would cover the "back up first" prompt from the alternatives above and give later work on this
issue a place to land.

I can share the list of statements with file and line, and draft the page if a maintainer wants
it and assigns it. The open questions I could not answer from the docs are:

1. Is `helm rollback` to the previous chart supported when the upgrade applied a database
   migration? The docs do not mention `helm rollback`.
2. Is restoring the pre-upgrade database backup with the previous release the supported way
   back in general, or only for the time-type migration where it is written down?
3. What happens to running sandboxes when a gateway installed from a `.deb` or from Homebrew is
   upgraded? The Helm and snap paths say; these two do not.
4. Can a snap install be pinned to a release?
```

---

## B. Separate issue, only if a maintainer asks for one (Feature Request form)

**Title:** `docs: add one page that gathers upgrade, backup and rollback guidance`

### User Story

[OWNER TO WRITE: "I use OpenShell for <specific use case>. I directly encountered or need
<specific behavior>. This affects <outcome>."]

### Problem Statement

The published docs make about twenty separate statements on upgrading a gateway, backing up its
database, pinning a version and rolling back. They are spread across nine pages, most of them
inside feature sections. The "Upgrade Guides" section has two pages, one for 0.1.0 and one for
the registry move. There is no page a reader can open before a routine upgrade to learn what to
back up, what happens to running sandboxes, and what the way back is.

### Impact / Why This Matters

Without this, users must find and combine the statements themselves. The most important one,
"Back up the SQLite database or PostgreSQL database" before upgrading, is on the protobuf time
types page under the SDK section, where an operator doing a patch upgrade has no reason to
look. The instruction to back up SQLite with `sqlite3 openshell.db ".backup <copy>"` and not by
copying the file is in the first paragraphs of the gateway configuration page. #6174 describes
an upgrade where no backup was taken for this reason.

### Proposed Design

One new page under "Upgrade Guides", written from existing statements only, each linked to its
source page. Proposed outline:

1. **Before you upgrade.** Check versions. Back up the database, and the key-encryption key
   with it. Read the release notes and any guide for the release.
2. **Pin a version.** How each install channel selects a release.
3. **Upgrade, by install channel.** For each channel, the command and what the docs say happens
   to running sandboxes.
4. **Version skew.** Which components must match and what mixed versions do during a rollout.
5. **Go back.** What the docs say about rollback and downgrade today: restore the backup with
   the previous release; the feature-specific rollback steps, linked; the cases stated as
   unsupported.
6. **Not covered.** A short list of what the docs do not state yet, so readers do not assume.

Notional navigation entry in `docs/index.yml`:

```yaml
- section: "Upgrade Guides"
  slug: upgrade
  contents:
  - page: "Upgrade, Back Up, and Roll Back"
    path: upgrade/upgrade-backup-rollback.mdx
  - page: "0.1.0"
    path: upgrade/0-1-0.mdx
  - page: "Registry Move"
    path: upgrade/registry-move.mdx
```

### Acceptance Criteria

- [ ] "Upgrade Guides" contains one page that a reader can follow before a routine upgrade.
- [ ] The page states the backup step and the SQLite backup command before any upgrade command.
- [ ] For each documented install channel, the page states what happens to running sandboxes
      on upgrade, or states that the docs do not say.
- [ ] The page states what is and is not supported for going back, with a link to each source.
- [ ] Every statement on the page links to the page it comes from, so the two cannot drift
      apart unnoticed.

### Alternatives Considered

- **OpenShell extension points.** Not applicable; this is a documentation page.
- **Leave the statements where they are and add links from the installation page.** Smaller,
  but the reader still has to visit nine pages.
- **Per-release upgrade notes only.** These say what changed in one release. They do not
  replace a standing page for the steps that are the same every time (back up, pin, skew, way
  back).
- **Wait for the engineering work in #6174.** The page would then be written once. The cost is
  that the backup prompt stays hard to find until then.

### Agent Investigation

A read-only search of the published docs for "upgrade", "rollback", "roll back", "downgrade",
"back up" and "backup" produced the list of statements. Nothing was built or run. No search hit
for `helm rollback` in the docs or the README.

### Checklist

- [ ] I've reviewed existing issues and the published docs
- [ ] This is a design proposal, not a "please build this" request

---

## C. Every existing statement, with source

Line numbers are at `v0.1.12` first, then on `main`. "Gone" means the sentence is not on `main`
at `d870761`.

### Before you upgrade and backing up

| # | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| 1 | `docs/sdk/protobuf-time-types.mdx:40-47` | `:40-47` | "Before upgrading a gateway with persisted state: 1. Stop all gateway replicas. 2. Back up the SQLite database or PostgreSQL database. 3. Upgrade every gateway replica, client, driver, middleware service, and sandbox supervisor from the same OpenShell release. 4. Start one gateway replica and wait for startup to complete before starting the remaining replicas." |
| 2 | `docs/how-it-works/gateways/configuration.mdx:24` | `:24` | "a backup must use `sqlite3 openshell.db \".backup <copy>\"` rather than copying `openshell.db` on its own." |
| 3 | `docs/how-it-works/gateways/configuration.mdx:1402` | `:1355` | "Back up the database and key-encryption key together; losing either makes stored credentials unrecoverable." |
| 4 | `docs/upgrade/0-1-0.mdx:25` | `:25` | "Stop all gateway replicas, back up the database, and upgrade gateways, compute and credential drivers, supervisors, middleware, CLI clients, and SDK clients from the same release." |
| 5 | `docs/kubernetes/high-availability.mdx:18-20` | `:18-20` | "Use a managed PostgreSQL service or a separately operated PostgreSQL cluster with its own backup and failover plan." |
| 6 | `install.sh:63-65` | `:54-56` | "OPENSHELL_ACK_BREAKING_UPGRADE Set to 1 only after backing up and cleaning up a pre-v0.0.37 or non-snap installation." |

### Pinning a version

| # | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| 7 | `docs/about/installation.mdx:27` | `:27` | "To install a specific release, set `OPENSHELL_VERSION` to a release tag." |
| 8 | `docs/kubernetes/setup.mdx:249` | `:249` | "rerun `helm upgrade --install` with the new `--version` and the values you installed with." |
| 9 | `docs/about/installation.mdx:50` | `:33` | "For Kubernetes, select the corresponding Helm chart version. Helm chart versions omit the leading `v` from release tags:" |
| 10 | `deploy/docker/docker-compose.yml:55` | `:55` | `image: &gateway-image quay.io/ai-openshell/gateway:${IMAGE_TAG:-latest}` |
| 11 | `install.sh:77-79` | gone | "snap installs use latest/stable by default, latest/beta for pre, and latest/edge for dev. They do not support explicit release tags." |

### What an upgrade does to running sandboxes, by install channel

| # | Channel | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|---|
| 12 | Helm | `docs/kubernetes/setup.mdx:249` | `:249` | "Running sandboxes keep their supervisor and sandbox runtime images until they stop. When a stopped sandbox starts, it takes both images from the upgraded gateway and keeps its workload image and workspace." (`main` ends "workspace PVC.") |
| 13 | snap | `install.sh:1510` | `:1358` | "restarting the OpenShell gateway to use the refreshed snap; active sandbox sessions will be interrupted" |
| 14 | snap | `snapcraft.yaml:141-142` | file not in this repository on `main` | "refresh-mode: endure prevents snapd from restarting the gateway daemon during snap refreshes, which would kill active sandbox sessions." |
| 15 | RPM | `deploy/rpm/TROUBLESHOOTING.md:220-221` | file not in this repository on `main` | "The SQLite database schema is auto-migrated on startup. Running sandboxes are stopped during the restart." |
| 16 | RPM | `deploy/rpm/TROUBLESHOOTING.md:229-233` | file not in this repository on `main` | "Package upgrades preserve edited `~/.config/openshell/gateway.toml` files. ... direct `dnf` or `rpm` upgrades do not use the breaking-upgrade guard in `install.sh`." |
| 17 | deb | `install.sh:857` | `:733` | `-o Dpkg::Options::=--force-confnew` (the installer replaces changed package configuration files; no docs sentence found on running sandboxes) |
| 18 | 0.0.x | `docs/upgrade/0-1-0.mdx:11` | `:11` | "Local OpenShell 0.0.x installations cannot be upgraded in place." |

### Version skew

| # | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| 19 | `docs/how-it-works/sandboxes/overview.mdx:914-915` | `:914-915` | "Drivers, gateway, and supervisor must use the matching OpenShell release." |
| 20 | `docs/kubernetes/high-availability.mdx:531-534` | `:531-534` | "While gateways from the earlier release and the new release run together during the upgrade, the older replicas serialize every mutation across the fleet. Mutations can be slower and can briefly fail under load until the rollout finishes." |
| 21 | `docs/kubernetes/high-availability.mdx:526-529` | `:526-529` | "raise `max_connections` to the minimum in [Size PostgreSQL Connections](#size-postgresql-connections) before you upgrade." |
| 22 | `docs/how-it-works/providers/overview.mdx:428-429` | `:428-429` | "During an upgrade or rollback, use one gateway version at a time against the same refresh records." |
| 23 | `docs/about/support-matrix.mdx:33-34` | `:33-34` | "Stable APIs and other Stable interfaces remain backward-compatible across patch releases." |

### Going back

| # | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| 24 | `docs/sdk/protobuf-time-types.mdx:59-60` | `:59-60` | "Restore the backup or repair any other reported record with the previous OpenShell version before retrying the upgrade." |
| 25 | `docs/how-it-works/gateways/configuration.mdx:2527-2528` | gone | "Mixed lease/report versions and rollback to lease-based installations are unsupported." |
| 26 | `docs/how-it-works/gateways/configuration.mdx:775-776` | gone from this page; see row 30 | "Do not downgrade while an image update is pending or retained sandboxes require the private image" |
| 27 | `docs/how-it-works/gateways/configuration.mdx:797` | `:770` | "Before rolling back to a release without workspace secrets:" (numbered steps follow) |
| 28 | `docs/how-it-works/gateways/configuration.mdx:823` | `:796` | "Older gateways reject unknown configuration" |
| 29 | `docs/how-it-works/gateways/configuration.mdx:1853` | `:1841` | "Use a higher revision for rollbacks too; older replicas cannot overwrite a newer" |
| 30 | `docs/kubernetes/high-availability.mdx:548-550` | reworded at `:536-556`, section "Sandbox Update Upgrades and Rollbacks" | `v0.1.12`: "Pin compatible images and retire old rollback targets, Jobs, and other launch configurations that could reconnect to the database." `main`: "Before rolling back to an incompatible release, stop submitting compute updates and let pending updates finish. Do not roll back while any retained sandbox still requires the private update revision protocol." |
| 31 | `docs/how-it-works/sandboxes/overview.mdx:956-957` | `:956-957` | "After a downgrade, replaced entries stop connecting, because earlier releases do not accept `--known-hosts`." |

### What the docs do not say (searched, no statement found)

- Whether `helm rollback` is supported. No hit for `helm rollback` in `docs/` or `README.md` at
  `v0.1.12` or on `main`.
- A general restore procedure. Row 24 is the only "restore the backup" sentence and it sits in
  the time-type migration section.
- That database migrations only go forward. The migration directories at `v0.1.12`
  (`crates/openshell-server/migrations/sqlite/`, `.../postgres/`) hold numbered forward files
  and no down files; no docs sentence states this. #6174 reports an older gateway refusing to
  start after newer migrations; I did not reproduce that.
- What an upgrade does to running sandboxes for `.deb` and Homebrew installs.
- How to pin a snap install, now that row 11 is gone from `main`.
- Where the RPM and snap guidance lives now. `deploy/rpm/` and `snapcraft.yaml` are not in the
  repository on `main`; I did not look in the repository they moved to.

Rows 13 to 17 come from the installer and packaging files, not from the docs site. On the page
they would need a maintainer to confirm them, since a docs page should not cite a warning string
as the contract.
