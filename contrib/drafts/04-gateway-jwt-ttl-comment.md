# 04. Example comment says `ttl_secs` "defaults to 900 seconds"; the text below it says omitting it gives non-expiring session credentials

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The comment is still on `main`; the file changed elsewhere, so line numbers differ and
  the diff is based on `main`.
- No existing issue or pull request found (anonymous searches for `ttl_secs 900 seconds` and
  `ttl_secs gateway_jwt docs`; see `contrib/candidates.md` for what the second one returned).
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- This is about how long a sandbox session credential lives, so word it plainly and do not
  speculate about misuse. It is a documentation mismatch: the correct behaviour is already
  documented on the same page and in the code comment.

---

## 1. Issue (Bug Report form)

**Title:** `docs: gateway_jwt ttl_secs example comment says it defaults to 900 seconds`

### User Story

[OWNER TO WRITE. For example: that you configure a gateway from the full example in the
configuration page and rely on its comments to know what happens when a key is left out.]

### Problem Statement

In the full `gateway.toml` example on the gateway configuration page, the comment above
`[openshell.gateway.gateway_jwt] ttl_secs` reads "Optional; defaults to 900 seconds." Further
down, the same page says: "Omit it for non-expiring local sandbox session credentials: both
session tokens carry `exp = 0` ... Typed extension JWTs retain a 900-second default when the
field is omitted." The code comment on the field says the same: omission selects non-expiring
sandbox session credentials. So 900 seconds is the default for typed extension JWTs only, not
for sandbox session credentials.

### Impact / Why This Matters

A reader who copies the example and removes the `ttl_secs` line, trusting the comment, expects
15-minute session credentials and gets credentials that do not expire. The page asks for the
opposite on shared gateways: "Kubernetes and other shared deployments should set a positive
TTL". The workaround is to read the later paragraph, which a reader working from the example
may not reach.

### Acceptance Criteria

- [ ] The comment in the example states what omission does for sandbox session credentials and
      for typed extension JWTs, in line with the paragraph on the same page.

### Reproduction Steps

1. Open `docs/how-it-works/gateways/configuration.mdx` and find `[openshell.gateway.gateway_jwt]`
   in the full example. Read the comment above `ttl_secs`.
2. On the same page, read the paragraph that starts "`[openshell.gateway.gateway_jwt] ttl_secs`
   controls generation-bound".
3. Open `crates/openshell-core/src/config.rs` and read the doc comment on the `ttl_secs` field
   of the gateway JWT configuration ("Token lifetime in seconds. Omission selects
   non-expiring sandbox").

### Suggested UX (if applicable)

Not applicable. This is a wording change.

### Environment

- OpenShell: [OWNER: output of `openshell --version`]. The text was read at tag `v0.1.12` and
  on `main`.
- OS: [OWNER]
- OpenShell deployment mode and runtime: any gateway configured through `gateway.toml`.

### Logs

None.

---

## 2. Pull request (only after the issue has `state:accepted`)

**Title:** `docs(gateway): correct the ttl_secs default in the configuration example`

**Branch:** `docs/<issue-id>-gateway-jwt-ttl-comment/<github-username>`

**Commit message:**

```text
docs(gateway): correct the ttl_secs default in the configuration example

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The comment above `ttl_secs` in the full `gateway.toml` example said the value defaults to 900 seconds. The same page states that omitting it gives non-expiring sandbox session credentials and that 900 seconds applies to typed extension JWTs. This makes the comment say that.

## Related Issue
Closes #NNN

## Changes
- `docs/how-it-works/gateways/configuration.mdx`: reword the comment above `ttl_secs` in the `[openshell.gateway.gateway_jwt]` example.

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

Unified diff against `main` at `d870761`. At `v0.1.12` the same comment is on line 469.

```diff
--- a/docs/how-it-works/gateways/configuration.mdx
+++ b/docs/how-it-works/gateways/configuration.mdx
@@ -463,7 +463,8 @@
 public_key_path  = "/etc/openshell/jwt/public.pem"
 kid_path         = "/etc/openshell/jwt/kid"
 gateway_id       = "openshell"
-# Optional; defaults to 900 seconds.
+# Optional. When omitted, sandbox session credentials do not expire and typed
+# extension JWTs default to 900 seconds. Set a positive value on shared gateways.
 ttl_secs         = 3600
 
 [openshell.gateway.auth]
```

## 4. Evidence

| Side | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| Claim | `docs/how-it-works/gateways/configuration.mdx:469` | `:466` | "# Optional; defaults to 900 seconds." |
| Same page | `docs/how-it-works/gateways/configuration.mdx:635` | `:632` | "Omit it for non-expiring local sandbox session credentials: both session tokens carry `exp = 0`, supervisors skip periodic session-token renewal, and refresh responses omit their expiration timestamps. Typed extension JWTs retain a 900-second default when the field is omitted. Use omission only for local single-player Docker, Podman, or VM gateways. Explicit `0` is invalid. Kubernetes and other shared deployments should set a positive TTL; Helm renders `3600` seconds by default" |
| Code comment | `crates/openshell-core/src/config.rs:1336` | not re-read on `main` | "Token lifetime in seconds. Omission selects non-expiring sandbox" |
| Chart | `deploy/helm/openshell/values.yaml:706-707` | not re-read on `main` | "# -- Token TTL in seconds. Defaults to 3600 (1h)." then `ttlSecs: 3600` |
