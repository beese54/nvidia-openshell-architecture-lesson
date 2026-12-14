# 03. Setup page says the gateway image defaults to `:latest`; the chart uses its `appVersion`

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The cited lines are the same in both.
- No existing issue or pull request found (anonymous searches for `"gateway.image.tag"` and for
  `appVersion gateway image tag latest docs`; the one hit, #5807, is a release pipeline change).
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- Not run here: the chart was not rendered. The default is read from the template.

---

## 1. Issue (Bug Report form)

**Title:** `docs: Kubernetes setup page says the gateway image defaults to :latest, but the chart defaults to appVersion`

### User Story

[OWNER TO WRITE. For example: that you install or evaluate OpenShell on Kubernetes and read the
values table to learn which gateway version a chart installs.]

### Problem Statement

The values table on the Kubernetes setup page says the gateway image "Defaults to
`quay.io/ai-openshell/gateway:latest`." The chart's `values.yaml` says the tag "Defaults to the
chart appVersion when empty", `Chart.yaml` says "appVersion doubles as the default image tag",
and the image helper in the templates falls back to `.Chart.AppVersion`.

### Impact / Why This Matters

A reader who wants to know or pin the gateway version is told the chart follows a moving tag.
In fact a released chart installs the matching gateway version. The page currently gives the
less reproducible picture of the two, and a reader may add a tag override that is not needed.

### Acceptance Criteria

- [ ] The setup page states that the gateway image tag defaults to the chart `appVersion`.
- [ ] The page no longer says the default is `:latest`.

### Reproduction Steps

1. Open `docs/kubernetes/setup.mdx` and read line 301.
2. Open `deploy/helm/openshell/values.yaml` and read lines 38 to 39.
3. Open `deploy/helm/openshell/Chart.yaml` and read lines 9 to 11.
4. Open `deploy/helm/openshell/templates/_helpers.tpl` and read the `openshell.image` helper.

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version` and the chart version]. The text was read
  at tag `v0.1.12` and on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: Kubernetes, Helm chart.

### Logs

None.

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(kubernetes): state the chart appVersion as the default gateway image tag`

**Branch:** `docs/<issue-id>-gateway-image-default/<github-username>`

**Commit message:**

```text
docs(kubernetes): state the chart appVersion as the default gateway image tag

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The Kubernetes setup page said the gateway image defaults to `quay.io/ai-openshell/gateway:latest`. The chart defaults the tag to its `appVersion`. This corrects the table cell.

## Related Issue
Closes #NNN

## Changes
- `docs/kubernetes/setup.mdx`: change the default in the `gateway.image.*` row from `:latest` to the chart `appVersion`.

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
Line 301 is the same at `v0.1.12`.

```diff
--- a/docs/kubernetes/setup.mdx
+++ b/docs/kubernetes/setup.mdx
@@ -301 +301 @@
-| `gateway.image.registry` / `gateway.image.repository` / `gateway.image.tag` / `gateway.image.digest` | Gateway container image. Defaults to `quay.io/ai-openshell/gateway:latest`. |
+| `gateway.image.registry` / `gateway.image.repository` / `gateway.image.tag` / `gateway.image.digest` | Gateway container image. Defaults to `quay.io/ai-openshell/gateway` at the chart `appVersion`. |
```

## 4. Evidence (file and line at `v0.1.12`, same on `main` unless noted)

| Side | Where | Exact words |
|---|---|---|
| Claim | `docs/kubernetes/setup.mdx:301` | "Gateway container image. Defaults to `quay.io/ai-openshell/gateway:latest`." |
| Chart values | `deploy/helm/openshell/values.yaml:38-39` | "# -- Gateway image tag. Defaults to the chart appVersion when empty." then `tag: ""` |
| Chart metadata | `deploy/helm/openshell/Chart.yaml:10-11` | "# appVersion doubles as the default image tag (image.tag defaults to appVersion when empty), so a released chart automatically pulls matching gateway, sandbox, and supervisor images." |
| Template | `deploy/helm/openshell/templates/_helpers.tpl:178` | `{{- printf "%s:%s" $repository ($image.tag \| default $global.tag \| default .Chart.AppVersion) -}}` |

The registry part of the sentence is right: `values.yaml:13` sets `registry: quay.io` and
`values.yaml:35` sets `repository: ai-openshell/gateway`.
