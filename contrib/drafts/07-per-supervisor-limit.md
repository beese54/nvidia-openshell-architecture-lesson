# 07. High-availability page names a "256 per-supervisor limit"; the documented limit is a setting with a different default

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The sentence is still on `main` at the same line. The rest of the page changed on
  `main`: the default is now "`128` (`300` with `supervisor_topology: node`)", so the proposed
  text names the setting and gives no number.
- No existing issue or pull request found for the sentence (anonymous searches for
  `"per-supervisor limit"` and `maxInstancesPerMember`; the hits are the features that added the
  setting, for example #6074, closed).
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- Lowest confidence of the seven. The number 256 is used on another page for a different limit
  (pending relays per replica). It is possible a maintainer knows of a 256 limit that I did not
  find. The issue is worded as a question for that reason.

---

## 1. Issue (Bug Report form)

**Title:** `docs: high-availability page refers to a 256 per-supervisor limit that is not documented elsewhere`

### User Story

[OWNER TO WRITE. For example: that you are sizing or evaluating a multi-replica Kubernetes
deployment and used the "Monitor Capacity" table to decide what to alert on.]

### Problem Statement

The "Monitor Capacity" table on the high-availability page says to watch "the busiest
supervisor's sandbox count against the 256 per-supervisor limit". The "Size Sandbox Capacity"
table on the same page gives the per-supervisor limit as `supervisor.pool.maxInstancesPerMember`,
default `128`, range `1` to `1024`. The chart values and the code constants agree with that
table. The only other `256` in the docs is the pending relay limit per replica on the gateway
metrics page, which is a different limit.

If there is a separate fixed limit of 256 sandboxes per supervisor, it is not described on
either page.

### Impact / Why This Matters

A reader who sets an alert threshold from this sentence uses 256. With the default setting the
supervisor is full at 128, so the alert never fires before capacity runs out. With a raised
setting the threshold is too low.

### Acceptance Criteria

- [ ] The "Monitor Capacity" row names the setting that defines the per-supervisor limit, or
      states where the number 256 comes from.

### Reproduction Steps

1. Open `docs/kubernetes/high-availability.mdx` and read the "Shared supervisors per replica"
   row of the "Monitor Capacity" table.
2. On the same page, read the first row of the table under "Size Sandbox Capacity".
3. Open `deploy/helm/openshell/values.yaml` and search for `maxInstancesPerMember`.
4. Open `crates/openshell-supervisor-control/src/pool_limits.rs` and read lines 20 to 22.

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version` and the chart version]. The text was read
  at tag `v0.1.12` and on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: Kubernetes, Helm chart, more than one gateway replica.

### Logs

None.

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(kubernetes): name the setting behind the per-supervisor limit`

**Branch:** `docs/<issue-id>-per-supervisor-limit/<github-username>`

**Commit message:**

```text
docs(kubernetes): name the setting behind the per-supervisor limit

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The "Monitor Capacity" table referred to a 256 per-supervisor limit. The limit is `supervisor.pool.maxInstancesPerMember`, which the same page documents with a different default. This names the setting in place of the number.

## Related Issue
Closes #NNN

## Changes
- `docs/kubernetes/high-availability.mdx`: in the "Shared supervisors per replica" row, replace "the 256 per-supervisor limit" with the setting name.

## Release Notes

## Testing
- [ ] Checks appropriate to the affected code and behavior pass
- [ ] Unit tests added/updated (if applicable)
- [ ] E2E tests added/updated (if applicable)

Docs wording only. [OWNER: run `mise run docs`, or `fern check` from `fern/`, then tick the first box and say which one you ran.]

## Checklist

- [ ] Follows [Conventional Commits](https://www.conventionalcommits.org/)
- [ ] Commits are signed off (DCO)
- [ ] Architecture docs updated (if applicable)
```

## 3. Change

Unified diff against `main` at `d870761`, zero context lines because the table rows are long.
Line 226 is the same at `v0.1.12`.

```diff
--- a/docs/kubernetes/high-availability.mdx
+++ b/docs/kubernetes/high-availability.mdx
@@ -226 +226 @@
-| Shared supervisors per replica | `openshell_server_supervisor_hosts`, `openshell_server_supervisor_host_instances_max` | Supervisor spread across replicas, and the busiest supervisor's sandbox count against the 256 per-supervisor limit. |
+| Shared supervisors per replica | `openshell_server_supervisor_hosts`, `openshell_server_supervisor_host_instances_max` | Supervisor spread across replicas, and the busiest supervisor's sandbox count against the per-supervisor limit, `supervisor.pool.maxInstancesPerMember`. |
```

## 4. Evidence

| Side | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| Claim | `docs/kubernetes/high-availability.mdx:226` | same | "the busiest supervisor's sandbox count against the 256 per-supervisor limit." |
| Same page | `docs/kubernetes/high-availability.mdx:688` | `:681` | at `v0.1.12`: "\| `supervisor.pool.maxInstancesPerMember` \| `128` \| `1` to `1024` \| Sandboxes one supervisor runs. \|"; on `main` the default cell reads "`128` (`300` with `supervisor_topology: node`)" |
| Chart | `deploy/helm/openshell/values.yaml:88-90` | `:103-104` | at `v0.1.12`: "Must be an integer from 1 to 1024." then `maxInstancesPerMember: 128`; on `main`: "# @default -- 128, or 300 with supervisor_topology = "node"" then `maxInstancesPerMember: null` |
| Code | `crates/openshell-supervisor-control/src/pool_limits.rs:20` and `:22` | same | `pub const DEFAULT_MAX_INSTANCES_PER_MEMBER: usize = 128;` and `pub const MAX_INSTANCES_PER_MEMBER: usize = 1024;` |
| The other 256 | `docs/observability/gateway-metrics.mdx:188` | same | "\| `openshell_server_relay_pending_capacity` \| Gauge \| None \| Pending relay limit per replica, `256`. \|" |
