# 05. Public policy skill says an empty `binaries` list "means any binary"; the docs say it matches none

Owner notes (not part of anything to send)

- Status: prepared, not sent. Checked at `v0.1.12` and on `main` (commit `d870761`, 14 December
  2026). The sentence is still on `main`; it moved from line 495 to line 497.
- Related public history, found by anonymous search for `empty binaries "any binary"`:
  - #3476, closed, "bug: align empty network binary scope semantics". This looks like the change
    that settled the meaning. The skill sentence looks like a leftover from before it.
  - #6212, open, "policy advisor: approving an API proposal merges an inert rule (no binaries /
    any_binary)". It is about the advisor, not the skill, but it confirms that a rule with no
    binaries is inert on `main`.
  No issue was found about the skill sentence itself. Mention #3476 in the issue so a maintainer
  can link them.
- Issue first, pull request after `state:accepted`, same account for both.
- You write the User Story. No AI line in the text (their rule). Read the cited lines first.
- Not run here. The meaning of an empty list is taken from two docs pages and from reading the
  policy rule file, not from a test.
- The mistake is in the safe direction for enforcement (a rule the skill thinks is wide open is
  in fact closed). It is not a security report.

---

## 1. Issue (Bug Report form)

**Title:** `docs(skills): generate-sandbox-policy says an empty binaries list means any binary`

### User Story

[OWNER TO WRITE. For example: that you use the public `generate-sandbox-policy` skill, or read
it, to write network policies for your sandboxes.]

### Problem Statement

The public skill `skills/generate-sandbox-policy/SKILL.md` ends its "Modifying an existing
policy" step with: "An empty `binaries` list means any binary, so leaving it off widens the rule
to every process." The policy reference says the opposite. `docs/how-it-works/policies/schema.mdx`
says of `binaries`: "An empty list matches no binary." `docs/how-it-works/policies/network-rules.mdx`
says: "A rule with an empty `binaries` list matches no binary and allows nothing."

### Impact / Why This Matters

An agent that follows the skill tells the user the wrong thing in both directions. It can warn
that a rule is open to every process when the rule allows nothing. It can also leave `binaries`
off on purpose to let every process through, and produce a rule that never matches, which shows
up later as denied connections that are hard to trace back to the policy. The skill is the text
an agent reads instead of the docs, so the two should agree.

### Acceptance Criteria

- [ ] The sentence in `skills/generate-sandbox-policy/SKILL.md` matches the policy reference: an
      empty `binaries` list matches no binary.
- [ ] No other sentence in the skill states that an empty or missing `binaries` list allows
      every binary.

### Reproduction Steps

1. Open `skills/generate-sandbox-policy/SKILL.md` and read the last sentence of the "Modifying
   an existing policy" bullet under "Apply the change".
2. Open `docs/how-it-works/policies/schema.mdx` and read the `binaries` row of the network
   policy table.
3. Open `docs/how-it-works/policies/network-rules.mdx` and search for "matches no binary".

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

**Title:** `docs(skills): correct the empty binaries statement in generate-sandbox-policy`

**Branch:** `docs/<issue-id>-skill-empty-binaries/<github-username>`

**Commit message:**

```text
docs(skills): correct the empty binaries statement in generate-sandbox-policy

Signed-off-by: <Full Name> <email>
```

**Description:**

```markdown
## Summary
The `generate-sandbox-policy` skill said an empty `binaries` list means any binary. The policy reference says an empty list matches no binary and the rule allows nothing. This changes the one sentence to match.

## Related Issue
Closes #NNN

## Changes
- `skills/generate-sandbox-policy/SKILL.md`: replace the last sentence of the "Modifying an existing policy" bullet.

## Release Notes

## Testing
- [ ] Checks appropriate to the affected code and behavior pass
- [ ] Unit tests added/updated (if applicable)
- [ ] E2E tests added/updated (if applicable)

Skill wording only. [OWNER: say which check you ran, then tick the first box.]

## Checklist

- [ ] Follows [Conventional Commits](https://www.conventionalcommits.org/)
- [ ] Commits are signed off (DCO)
- [ ] Architecture docs updated (if applicable)
```

## 3. Change

Line 497 on `main` at `d870761` (line 495 at `v0.1.12`). The line is about 800 characters long,
so only the changed sentence is shown. Everything before it on the line stays as it is.

Before (end of the line):

```text
An empty `binaries` list means any binary, so leaving it off widens the rule to every process.
```

After (end of the line):

```text
An empty `binaries` list matches no binary, so a rule without one allows nothing.
```

As a command that makes exactly this edit and nothing else:

```shell
perl -0pi -e 's/An empty `binaries` list means any binary, so leaving it off widens the rule to every process\./An empty `binaries` list matches no binary, so a rule without one allows nothing./' skills/generate-sandbox-policy/SKILL.md
git diff --stat
```

`git diff --stat` should report one file, one line added and one removed.

## 4. Evidence

| Side | Where (`v0.1.12`) | On `main` | Exact words |
|---|---|---|---|
| Claim | `skills/generate-sandbox-policy/SKILL.md:495` | `:497` | "An empty `binaries` list means any binary, so leaving it off widens the rule to every process." |
| Reference | `docs/how-it-works/policies/schema.mdx:118` | same | "Executables the rule applies to. An empty list matches no binary." |
| Guide | `docs/how-it-works/policies/network-rules.mdx:74` | same | "A rule with an empty `binaries` list matches no binary and allows nothing." |
| Rule file | `crates/openshell-supervisor-network/data/sandbox-policy.rego:140-172` | not re-read on `main` | the binary check passes only when a `binaries` entry of the policy matches, unless binary identity is not required for the sandbox |

`AGENTS.md:15` says public skills "use installed CLI help plus published documentation as their
sources of truth", which is why the docs side is taken as the correct one here.
