# 06. Profile example comment lists five refresh strategies; the table on the same page lists seven

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The page is identical in both.
- No existing issue or pull request found for the comment (anonymous search for
  `aws_sts_assume_role github_app_installation accepted values`; the one hit, #3975, open, is a
  feature that adds further strategies and may touch the same lines, so check it before sending).
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- This is the smallest item in the set. If you want to send fewer issues, fold it into another
  provider-docs issue or drop it.

---

## 1. Issue (Bug Report form)

**Title:** `docs: provider profile example comment omits two accepted refresh strategies`

### User Story

[OWNER TO WRITE. For example: that you write provider profiles from the annotated example on
the profiles page.]

### Problem Statement

The annotated profile example on the provider profiles page has this comment above
`refresh.strategy`: "Accepted values: static, external, oauth2_refresh_token,
oauth2_client_credentials, google_service_account_jwt." The strategy table further down the same
page lists seven values. It also has `aws_sts_assume_role` and `github_app_installation`, and
the profile parser accepts both.

### Impact / Why This Matters

A reader who works from the example concludes that the two newer strategies are not accepted
values. The correct list is on the same page, so the cost is small, but the comment says
"Accepted values" and is incomplete.

### Acceptance Criteria

- [ ] The comment above `refresh.strategy` in the example lists the same strategies as the
      table on the same page.

### Reproduction Steps

1. Open `docs/how-it-works/providers/profiles.mdx` and read lines 433 to 436.
2. On the same page, read the strategy table at lines 577 to 583.
3. Open `crates/openshell-providers/src/profiles.rs` and search for `"aws_sts_assume_role" =>`.

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version`]. The text was read at tag `v0.1.12` and
  on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: not specific to one.

### Logs

None.

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(providers): list all refresh strategies in the profile example`

**Branch:** `docs/<issue-id>-refresh-strategy-comment/<github-username>`

**Commit message:**

```text
docs(providers): list all refresh strategies in the profile example

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The comment above `refresh.strategy` in the annotated profile example listed five accepted values. The table on the same page lists seven. This adds the two missing values to the comment.

## Related Issue
Closes #NNN

## Changes
- `docs/how-it-works/providers/profiles.mdx`: add `aws_sts_assume_role` and `github_app_installation` to the "Accepted values" comment.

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
--- a/docs/how-it-works/providers/profiles.mdx
+++ b/docs/how-it-works/providers/profiles.mdx
@@ -433,7 +433,8 @@
     refresh:
       # Accepted values:
       # static, external, oauth2_refresh_token,
-      # oauth2_client_credentials, google_service_account_jwt.
+      # oauth2_client_credentials, google_service_account_jwt,
+      # aws_sts_assume_role, github_app_installation.
       strategy: oauth2_client_credentials
       token_url: https://login.example.com/oauth2/token
       scopes: [api.read, api.write]
```

## 4. Evidence (file and line at `v0.1.12`, same on `main`)

| Side | Where | Exact words |
|---|---|---|
| Claim | `docs/how-it-works/providers/profiles.mdx:434-436` | "# Accepted values: / # static, external, oauth2_refresh_token, / # oauth2_client_credentials, google_service_account_jwt." |
| Same page | `docs/how-it-works/providers/profiles.mdx:582` | table row beginning "\| `aws_sts_assume_role` \|" |
| Same page | `docs/how-it-works/providers/profiles.mdx:583` | table row beginning "\| `github_app_installation` \|" |
| Code | `crates/openshell-providers/src/profiles.rs:1423-1424` | `"aws_sts_assume_role" => Some(ProviderCredentialRefreshStrategy::AwsStsAssumeRole),` and `"github_app_installation" => Some(ProviderCredentialRefreshStrategy::GithubAppInstallation),` |
