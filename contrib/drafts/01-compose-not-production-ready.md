# 01. Compose setup is called "production-ready", and its files say sign-in is off

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The cited lines are the same in both.
- Their rules: file the issue first; open the pull request only after a maintainer adds
  `state:accepted`; the pull request must come from the account that filed the issue
  (`contrib/README.md`). No existing issue or pull request was found for this (anonymous search
  for `"production-ready" compose`, 0 results).
- You write the User Story. Their rule: "attest that you personally use OpenShell".
- Their agent rules say not to mention AI tools in issues, commits or PR descriptions, so the
  text below has no such line. Read the cited lines yourself before sending.

---

## 1. Issue (Bug Report form)

**Title:** `docs: Compose setup is described as production-ready but turns user authentication off`

### User Story

[OWNER TO WRITE. One to three sentences in your own words: what you use OpenShell for, and that
you read the container deployment page to decide how to run the gateway with Docker Compose.]

### Problem Statement

The "Docker Compose" section of the container deployment page introduces the files in
`deploy/docker/` as "a production-ready Compose setup". The shipped files describe a local
development setup instead:

- `deploy/docker/gateway.toml` sets `allow_unauthenticated_users = true`.
- `deploy/docker/docker-compose.yml` runs the gateway as `user: "0"` with the comment "This is
  appropriate for local development. Production deployments should use a dedicated non-root UID
  with explicit docker-group membership."

### Impact / Why This Matters

A reader who stops at the first sentence can take the Compose files as a production baseline.
The files themselves describe a local development setup. The workaround today is to read the
comments in both files before using them. Changing one phrase removes the mismatch.

### Acceptance Criteria

- [ ] The "Docker Compose" section no longer calls the `deploy/docker/` setup production-ready.
- [ ] The section's description matches the comments in `deploy/docker/docker-compose.yml` and
      `deploy/docker/gateway.toml`.

### Reproduction Steps

1. Open `docs/how-it-works/gateways/container-deployment.mdx` and read line 155.
2. Open `deploy/docker/gateway.toml` and read line 35.
3. Open `deploy/docker/docker-compose.yml` and read lines 70 to 76.

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version`]. The text was read at tag `v0.1.12` and
  on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: gateway container with the Docker compute driver.

### Logs

None.

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(gateway): describe the Compose setup as local development`

**Branch:** `docs/<issue-id>-compose-local-development/<github-username>`

**Commit message:**

```text
docs(gateway): describe the Compose setup as local development

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The container deployment page called the `deploy/docker/` Compose setup production-ready. The shipped files turn user authentication off and say the setup is for local development. This changes the one phrase.

## Related Issue
Closes #NNN

## Changes
- `docs/how-it-works/gateways/container-deployment.mdx`: replace "production-ready Compose setup" with "Compose setup for local development".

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

Unified diff against `main` at `d870761`. The file is identical at `v0.1.12`.

```diff
--- a/docs/how-it-works/gateways/container-deployment.mdx
+++ b/docs/how-it-works/gateways/container-deployment.mdx
@@ -152,7 +152,7 @@
 ## Docker Compose
 
 The [`deploy/docker/`](https://github.com/ai-openshell/openshell/tree/main/deploy/docker) directory in
-the repository contains a production-ready Compose setup with full inline documentation:
+the repository contains a Compose setup for local development with full inline documentation:
 
 | File | Purpose |
 |---|---|
```

## 4. Evidence (file and line at `v0.1.12`, same on `main`)

| Side | Where | Exact words |
|---|---|---|
| Claim | `docs/how-it-works/gateways/container-deployment.mdx:155` | "the repository contains a production-ready Compose setup with full inline documentation:" |
| Shipped file | `deploy/docker/gateway.toml:35` | `allow_unauthenticated_users = true` |
| Shipped file | `deploy/docker/docker-compose.yml:74-75` | "This is appropriate for local development.  Production deployments should use a dedicated non-root UID with explicit docker-group membership." |

A maintainer may prefer a different fix, for example adding a production variant of the files.
The issue leaves that open; the pull request is the smallest change.
