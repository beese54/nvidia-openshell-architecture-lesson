# The starter kit

These are the starter rules and the checklist from the guide's plan section ("Your plan, for
these answers"), as files you can keep. They hold the same words the page shows. A check
(`tools/check-kit.mjs`) compares them with the page for every one of the 2,048 ways to answer
the six questions, so the files and the page cannot drift apart.

## What is here

- `policies/` holds the starter policies: one OpenShell policy file for each different set of
  starter rules the answers can give (28 in all). Each file opens with comments that say what it
  is, which answers it is for, and the rows of the guide's record of the OpenShell docs that each
  part and each setting comes from.
- `checklist/` holds the checklist items: one small file per item (46 in all). Many ways of
  answering give a checklist of their own (864 different lists), so the items are kept once each
  and `index.json` says which items make up your list, in order. The order is the plan's: the
  checks for the risks your answers make higher first, then those your answers added, then the
  rest. The plan shows the first five and folds the others under "Show all".
- `index.json` lists every way of answering, with the policy file and the checklist for it.

## Starting points, not a guarantee

They were written for OpenShell 0.1.12. They are a place to start from: read every line before
you use them. Some lines are examples (a host name, a program path) that you replace with your
own; each policy file names them under "Yours to replace". A finished checklist does not mean
nothing can go wrong. It means the limits you rely on are ones you chose.

**Not run.** None of these policies has been checked with OpenShell's own lint or prover:
OpenShell 0.1.12 is not installed on the machine they were built on. Every policy file says so in
its header.

## How to pick yours

1. Open the guide, answer the six questions, and go to "Your plan". Under "The starter rules for
   these answers", "Download this policy" gives you the matching file from `policies/`.
2. Or use `index.json`. Under `combinations`, find your answers, written the way the page writes
   them in its address bar, for example
   `where=docker&who=me&meets=own&reach=model-api,registry&model=hosted&audit=no`
   (for the question with several answers, the choices are joined with commas in the order the
   page lists them). `policy` is your policy file. `checklist` is a number: find that list under
   `checklist.lists`; its numbers point into `checklist.items`, and each item is the file
   `checklist/<item>.md`. Put the item files together in that order to get your checklist.
3. With this repository checked out, one command does step 2 for the checklist:

   ```
   node tools/build-kit.mjs --checklist "where=docker&who=me&meets=own&reach=model-api&model=hosted&audit=no"
   ```

## How to check a policy once OpenShell 0.1.12 is installed

OpenShell's docs give this command to check a policy file before you apply it
(`docs/how-it-works/policies/manage-policies.mdx`, line 18; row PL145 in
`tasks/audit_v12/PL.md`):

```
openshell policy lint policy.yaml
```

Put the name of your file in place of `policy.yaml`. It checks the file on your own machine,
needs no gateway or sandbox, and ends with an error for a policy that is not valid (PL145).
Passing it does not check providers you attach, and does not show that the sandbox will start
(PL146).

To check that a policy allows nothing beyond a limit you set, the docs give the prover's
boundary check (`docs/how-it-works/policies/prover.mdx`, line 85; row PL187), where the boundary
is a policy you write yourself:

```
openshell-prover check candidate.yaml --boundary boundary.yaml
```

## How these files are made

`node tools/build-kit.mjs` writes everything here except this README, from
`guide/lessons/parts/situation.json`, with the same code the page uses to turn answers into a
plan. `node tools/build-kit.mjs --check` fails if the files are out of step with the data, and
`node tools/check-kit.mjs` fails if any file differs from what the page shows. Do not edit the
files by hand; change the data and run the build.

The parts in each file are the page's text exactly, with nothing changed. A policy file may name
each top-level key only once (PL2), so the page shows `network_policies:` once, as a part of its
own, and every network rule after it as a part written under it.
