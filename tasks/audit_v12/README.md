# Audit rows for OpenShell 0.1.12

These files hold the claims the guide, the Inspector and Upkeep are allowed to make about
OpenShell **0.1.12**. The older `tasks/doc_audit.md` (100 rows, OpenShell 0.1.2) is unchanged.

- Source: `github.com/NVIDIA/OpenShell` at tag `v0.1.12`, commit
  `2b9b535669d7348d109ca3193a8114eb30d53435`, cloned to `.cache/openshell-v0.1.12/` (ignored by
  git; clone it again with `git clone --depth 1 --branch v0.1.12`).
- One file per topic. The file name is the id prefix.

| File | Prefix | Topic |
|---|---|---|
| `RT.md` | RT | Where a sandbox runs: drivers, boundaries, host support, architecture |
| `GW.md` | GW | The gateway: install, sign-in, workspaces, roles, settings |
| `CR.md` | CR | Credentials: providers, placeholders, injection, inference, middleware |
| `PL.md` | PL | Policy: schema, network rules, defaults, live changes, proposals, prover |
| `LG.md` | LG | Logs, export, traces, metrics, telemetry |
| `UP.md` | UP | Stated gaps and hardening; how each part is updated, verified and rolled back |
| `OW.md` | OW | OWASP documents and dated incidents |
| `VS.md` | VS | Where each component publishes vulnerabilities; current versions |
| `WP.md` | WP | The weak-point register (its own columns, see the file) |

## Row format

```
| ID | Claim | Evidence | Status |
|---|---|---|---|
| RT1 | One plain sentence that states one fact. | SRC12 `docs/about/support-matrix.mdx:42` "the exact words from that line, at most 25 words" | VERIFIED |
```

## Rules

1. **One fact per row.** If a sentence has "and", it is probably two rows.
2. **Plain words** in the claim. Name the thing the way the docs name it, in backticks where it
   is a command, a key or a value.
3. **Evidence is a file, a line and a quote.**
   - `SRC12` plus a path relative to the clone, a line number, and a quote copied exactly from
     that line (or from that line and the next two). A script will look for the quote at that
     place, so do not tidy it, translate it or join distant lines.
   - Prefer the docs. Add a second citation from `crates/`, `proto/`, `deploy/` or `providers/`
     when the docs describe behaviour that the code can confirm.
   - `WEB` plus a full URL, the date read, and a quote, for facts that are not in the clone.
     Use only pages you fetched and read in full.
   - `DOC` plus a document name, section or page, and a quote, for OWASP documents.
   - `OBS` plus the command and its output, for something seen on a real machine.
4. **Status** is one of:
   - `VERIFIED`: the quote says what the claim says.
   - `INF`: reasoning. Name the rows it rests on. Use sparingly.
   - `UNVERIFIED`: you looked and could not confirm it. Say where you looked. These rows are
     useful: they stop a later reader from assuming.
5. **Never write from memory.** If the clone does not say it, the row is `UNVERIFIED` or absent.
6. **Say what is marked experimental, optional or off by default**, in the claim itself.
7. **Note a change from 0.1.2** at the end of the claim when you know of one, as
   "(changed since 0.1.2: ...)". The 0.1.2 facts are in `tasks/doc_audit.md`.
8. **Read only.** Do not run anything from the clone. Do not write anywhere except your own
   file. Do not open `local/`.
9. Number rows from 1 with no gaps. Group them under short `##` headings. Start the file with a
   one-paragraph summary and end it with a "Could not confirm" list.
