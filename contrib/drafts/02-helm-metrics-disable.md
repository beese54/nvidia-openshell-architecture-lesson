# 02. Metrics page says to set `service.metricsPort` to `0`; the chart rejects that value

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The sentence is still on `main` at the same line.
- History found in the public list: issue #5474 and pull request #5478, both closed, "separate
  metrics enablement from the listener port". They added `metrics.enabled`. The sentence below
  looks like a leftover from before that change. No open issue was found for the leftover.
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- Not run here: nothing from the chart was rendered. The chart's behaviour is read from its
  template. If you can, run `helm template` with `--set service.metricsPort=0` once and paste
  the error into the issue's Logs box.

---

## 1. Issue (Bug Report form)

**Title:** `docs: gateway metrics page says to set service.metricsPort to 0, which the chart rejects`

### User Story

[OWNER TO WRITE. For example: that you run or evaluate the gateway with the Helm chart and
followed the metrics page to turn the metrics endpoint off.]

### Problem Statement

The gateway metrics page says, for the Helm chart, "Set it to `0` to disable the endpoint",
where "it" is `service.metricsPort`. The gateway configuration page says the opposite: "Set
`metrics.enabled=false` to disable the dedicated listener" and "The chart rejects legacy
disable values with migration guidance". The chart template fails rendering when
`service.metricsPort` is outside 1 to 65535.

### Impact / Why This Matters

A reader who follows the metrics page gets a failed `helm upgrade` and has to find the
configuration page to learn the current setting. The metrics page is where a reader looks
first for this.

### Acceptance Criteria

- [ ] The gateway metrics page tells Helm users to set `metrics.enabled=false` to disable the
      endpoint.
- [ ] The page no longer says to set `service.metricsPort` to `0` in the Helm chart.

### Reproduction Steps

1. Open `docs/observability/gateway-metrics.mdx` and read lines 28 to 31.
2. Open `docs/how-it-works/gateways/configuration.mdx` and read the paragraph that starts "For
   Helm installations, `metrics.enabled` defaults to `true`" and the one after it.
3. Open `deploy/helm/openshell/templates/_helpers.tpl` and search for
   `service.metricsPort must be an integer between 1 and 65535`.

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version` and the chart version]. The text was read
  at tag `v0.1.12` and on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: Kubernetes, Helm chart.

### Logs

[OWNER, optional: the `helm` error text if you rendered the chart with `service.metricsPort=0`.]

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(observability): use metrics.enabled to disable Helm metrics`

**Branch:** `docs/<issue-id>-helm-metrics-disable/<github-username>`

**Commit message:**

```text
docs(observability): use metrics.enabled to disable Helm metrics

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The gateway metrics page told Helm users to set `service.metricsPort` to `0` to disable the endpoint. The chart rejects that value and the gateway configuration page documents `metrics.enabled=false`. This aligns the metrics page with both.

## Related Issue
Closes #NNN

## Changes
- `docs/observability/gateway-metrics.mdx`: replace the `0` instruction with `metrics.enabled=false` and note that the chart rejects `service.metricsPort: 0`.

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

Unified diff against `main` at `d870761`. The file changed on `main` after `v0.1.12` (line 27
gained a sentence), so the diff is based on `main`. The four lines being changed are the same
at `v0.1.12`, lines 28 to 31.

```diff
--- a/docs/observability/gateway-metrics.mdx
+++ b/docs/observability/gateway-metrics.mdx
@@ -27,8 +27,8 @@
   The listener uses the gateway's bind IP. The standalone gateway binary defaults to `0`, which disables the endpoint.
 - In the Helm chart, set `service.metricsPort`, which defaults to `9090`. The
   chart renders the TOML key, a container port named `metrics`, and a
-  `metrics` port on the gateway Service. Set it to `0` to disable the
-  endpoint.
+  `metrics` port on the gateway Service. Set `metrics.enabled=false` to
+  disable the endpoint. The chart rejects `service.metricsPort: 0`.
 
 A stopping gateway keeps serving metrics until the process exits.
 
```

## 4. Evidence

| Side | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| Claim | `docs/observability/gateway-metrics.mdx:28-31` | same lines | "In the Helm chart, set `service.metricsPort`, which defaults to `9090`. ... Set it to `0` to disable the endpoint." |
| Other page | `docs/how-it-works/gateways/configuration.mdx:613-615` | `:610-612` | "For Helm installations, `metrics.enabled` defaults to `true` and `service.metricsPort` defaults to `9090`. Set `metrics.enabled=false` to disable the dedicated listener" |
| Other page | `docs/how-it-works/gateways/configuration.mdx:619-622` | `:616-619` | "To migrate from `service.metricsPort: 0` or `false`, set `metrics.enabled=false` and restore a valid port such as `9090` in the same upgrade. The chart rejects legacy disable values with migration guidance" |
| Chart | `deploy/helm/openshell/templates/_helpers.tpl:934-935` | `:982-983` | `fail "service.metricsPort must be an integer between 1 and 65535; to disable metrics, set metrics.enabled=false and keep a valid service.metricsPort (default 9090)"` |
