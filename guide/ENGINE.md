# Where this lesson engine came from

The pages in `guide/` are drawn by a small lesson engine that was copied from another
repository. This file records the copy, so that a fix made in one place can be carried to the
other.

- Source repository: https://github.com/beese54/visual-landing-page-for-educational-materials
- Source commit: `9fc7ab00df3d9894bd67f2bf8b97ba8af5f1a2f3`
- Date of the copy: 2026-12-14

The engine needs no build. `guide/index.html` loads the modules in `guide/src/`, which draw the
lesson in `guide/lessons/<id>.json` named by `?lesson=<id>`. With no `?lesson=`, the page lists
the lessons named in `guide/lessons/index.json`. Every path inside `guide/` is relative, so the
folder works wherever it is served from.

## Files copied (37)

Source path on the left, path in this repository on the right.

| Source | Here |
| --- | --- |
| `index.html` | `guide/index.html` |
| `src/` (all 27 files, listed below) | `guide/src/` |
| `lessons/index.json` | `guide/lessons/index.json` |
| `lessons/osi-model.json` | `guide/lessons/osi-model.json` |
| `media/house-style.json` | `guide/media/house-style.json` |
| `tools/serve.mjs` | `tools/serve.mjs` |
| `tools/shot.mjs` | `tools/shot.mjs` |
| `tools/validate-lesson.mjs` | `tools/validate-lesson.mjs` |
| `tools/selftest.mjs` | `tools/selftest.mjs` |
| `tools/link-media.mjs` | `tools/link-media.mjs` |
| `tools/media-prompts.mjs` | `tools/media-prompts.mjs` |

The 27 files of `src/`:
`compare.css`, `figure.js`, `library.js`, `main.js`, `markup.js`, `notes.js`, `pictograms.js`,
`picturelib.js`, `pictures.css`, `pictures.js`, `plates.css`, `plates.js`, `pointer.js`,
`scene.css`, `scene.js`, `styles.css`, `twoplaces.css`, and in `sections/`: `bigpicture.js`,
`compare.js`, `decoder.js`, `explorer.js`, `hero.js`, `journey.js`, `mnemonic.js`, `recall.js`,
`recap.js`, `twoplaces.js`.

`guide/lessons/osi-model.json` is a lesson that is known to work. It is kept only to prove the
copy; it is not part of this repository's subject.

## Files that are the same as the source, byte for byte (32)

`guide/index.html`, all 27 files in `guide/src/`, `guide/lessons/osi-model.json`,
`guide/media/house-style.json`, `tools/serve.mjs`, `tools/shot.mjs`.

`tools/serve.mjs` needed no change: it serves the folder above `tools/`, which here is the
repository root, so `/` is the existing root page and `/guide/` is the guide.

## Changes made to copied files (5 files)

Only paths were changed. No code was restyled, renamed or reordered.

**`guide/lessons/index.json`**
- The list is now `["osi-model"]`. Why: the other two lessons in the source list were not copied,
  and the library page loads every lesson in the list.

**`tools/selftest.mjs`** (lines 6, 16, 71, 596, 601)
- The address it opens ends in `/guide/` in place of `/`. Why: the server serves the repository
  root and the guide is one folder down.
- It reads `guide/lessons/<id>.json` and `guide/lessons/index.json` in place of `lessons/...`
  (three places). Why: that is where the lesson files are here.
- The comment at the top names `guide/lessons/index.json`. Why: to match.
- Every check is kept. Run on `osi-model`, the copy and the source both report 58 checks with
  the same names in the same order.

**`tools/validate-lesson.mjs`** (lines 4, 157, 191, 381)
- The two "is the picture file there" checks look in `guide/` (`join(ROOT, 'guide', ...)`). Why:
  a lesson names its pictures as `media/...`, relative to the page, and the page is in `guide/`.
- The usage line and the comment at the top say `guide/lessons/...`. Why: to match.

**`tools/link-media.mjs`** (lines 4, 6, 16, 24, 41, 43)
- It looks for saved pictures in `guide/media/<lesson-id>/`. Why: that is where the media folder
  is here.
- The usage line, the comment at the top and the two printed messages say `guide/lessons/...`
  and `guide/media/...`. Why: they tell a person where to put a file.
- The value it writes into a lesson is still `media/<lesson-id>/<file>`. Why: that path is read
  by the page, relative to `guide/`.

**`tools/media-prompts.mjs`** (lines 5, 6, 8, 19, 31, 47, 50, 56, 59)
- It reads the house style from `guide/media/house-style.json`. Why: that is where the file is
  here.
- The usage line, the comment at the top and the printed "save as" paths say
  `guide/lessons/...` and `guide/media/...`. Why: they tell a person where to put a file.

## Additions for the safe-room lesson (2026-12-14, not yet sent to the source)

These are new features, not path changes. They are generic: a lesson without source marks, details
or a situation file looks and behaves as before (the `osi-model` self-test is unchanged).

- New modules: `src/cite.js` (source marks: `{{ID,ID}}` in any text opens the rows of
  `data/claims.json`; a missing or withdrawn row is a console error), `src/state.js` (the
  "Show the detail" switch and the situation answers, both in the address), `src/rules.js`,
  `src/planmap.js` (from concept A; an optional `tour` draws "Start here" on its first stop, and
  `plan.tour(k)` lights one stop at a time for the setup's "Take the tour", its step number in a
  plain circle, the rest dimmed; no line is drawn across the plan), `src/setup.js` (answers shared by the two new sections), `src/sections/situation.js`,
  `src/sections/plan.js`, `src/setup.css`, `src/castpics.js` (drawn stand-ins for the setup's
  pictures and the loop's room, swapped for the generated file when `mediaFor` lists it). The
  small layer stack of concept A (`ministack.js`) is no longer used by the guide; each setup
  question shows a picture and the layers it concerns as one quiet line of words.
- The situation section leads the eye one step at a time, one screen each: (1) the start picture,
  `situation.start.say` and one button, "Start the six questions"; (2) one question on a centred
  card: "Question n of 6" over a thin progress line, its picture with the layers it concerns
  under it, the choices, the note on the choice in hand, one line from the change list ("Your plan
  now: ..."), Back and the next step; (3) "your system": the six answers as small buttons (each
  opens its question again), then the plan with the reading beside it, "Start here", "Take the
  tour" and its legend, and "Copy a link" and "Start again" under it. The plan section follows.
  One filled button is on screen at each step. Each new step takes the focus at its heading and is
  scrolled to the top of the window (smoothly, unless reduced motion is asked for). A link that
  carries answers opens at step 3. The pinned picture strip and the row of answer tabs of the
  earlier version are gone.
- `src/markup.js`: `rich()` draws the marks; `plain()` strips them; `looksTechnical()` is the
  first-depth test the validator also uses.
- `src/main.js`: the header switch; a section's `detail` (shown only with the switch on) and
  `forMe` line; a module may `load` data files before it is drawn; the reveal of a section taller
  than the window no longer waits for 18% of it to be in view.
- `src/sections/hero.js`: counts the questions of recall sections not marked `warmup`; an optional
  `limit` line (what one part does not stop). `explorer.js`: "Stops" and "Does not stop" side by
  side, the part's `forMe` and `detail`. `journey.js`, `recall.js`: an item's `detail`.
  `mnemonic.js`, `scene.js`, `notes.js`: marks in the card line, the caption and glossary notes.
- `src/storyboard.js`, `src/storyboard-art.js`, `src/storyboard.css` (new): a `journey` section with
  a `fork` is drawn as a storyboard: one picture panel per step (the generated picture when
  `src/media.js` lists it, else a drawn stand-in), a plan strip under it with the request's place
  (`plan`, each step's `at`), and a fork with two endings (`fork.endings`, each step's `ending`).
  `journey.js` hands such a section over; a journey without a fork is drawn as before. The
  validator checks the picture names, the written descriptions (`alt`), the plan and the fork;
  `testStoryboard` in the self-test walks it at the four sizes.
- `tools/validate-lesson.mjs`: the two new types, `detail`, `forMe`, `warmup`, `limit`; every cited
  row must exist and not be withdrawn; no command-looking text at the first depth.
- `tools/selftest.mjs`: marks, the two depths, `forMe`, and the situation and plan at 1440 x 900,
  1366 x 650, 1280 x 580 and 390 x 844: the three steps walked by clicks, keys and taps with
  three sets of answers compared with `src/rules.js`, one filled button per step and heavier
  than any other control in the window (`PROMINENCE`: fill and border area times contrast),
  a shared link opening at step 3, an answer changed from step 3 and back. `SELFTEST_PARTS`
  (e.g. `setup,hover,kit,pictures`) runs only some groups of checks.
  `tools/check-rules-agree.mjs` (new): `src/rules.js` and `tools/check-situation.mjs` resolve
  every combination the same way.
- After a fresh-reader test (2026-12-15): a question may carry a `hint` (one plain line under its
  choices: what to pick if unsure, or how another answer changes this one); a choice of the multi
  question may be marked `others` (a place that brings in what others wrote, so the plan counts it
  as content from strangers whatever the third answer says; the checker fails a combination with
  such a place where goal hijack reads lower); a checklist item may say what it `advises` for a
  question, and the checker fails a plan with two different recommendations for one question.
  The plan shows the checklist most important first (`rankChecklist` in `src/rules.js`: items
  named by more of the risks rated higher, then items an answer brought, then rule order; a
  stable sort), the first `FIRST_CHECKS` (5) in full and the rest under "Show all N checks"; the
  starter kit keeps that order, and `check-rules-agree` compares the checker's own ranking for
  every combination. On a wide screen the tour brings the setup's screen into the window when the
  lit box is outside it. The report and further sections may carry `getIt` (where the Inspector
  comes from, with a link); the report's first button is the made-up example. On a phone the
  threat map lists the risks' short names under the ring (`tm-keys`). A zone's name that would
  sit on a box of the zone above moves into its own free first row (`planmap.js`, `is-in`).

To see every change exactly, compare a file here with the same file at the source commit:

```
git -C <source checkout> show 9fc7ab00:tools/selftest.mjs | diff - tools/selftest.mjs
```

## Files written new for this repository

- `package.json` and `package-lock.json` at the repository root. Private, no runtime
  dependencies, one development dependency: `playwright-core` 1.63.0, the version the source
  pins. The scripts `serve`, `shot`, `validate` and `test` are the source's, with `validate`
  pointed at `guide/lessons/*.json`. The source also lists `three`; it is not used by anything
  copied and was left out.
- `guide/ENGINE.md` (this file).

## Not copied

- Folders: `concepts/`, `docs/`, `effects/`, `dev/`, `vendor/`, `tasks/`, `.shots/`, `.claude/`,
  `node_modules/`.
- Media: `media/linux-boot-chain/`, `media/linux-lvm/`, `media/reference/`.
- Lessons: `lessons/linux-boot-chain.json`, `lessons/linux-lvm.json`.
- Tools: `tools/cut-parts.mjs`, `tools/watch-source.mjs`, `tools/webgl-check.html`.
- The source's own project files: `README.md`, `specification.json`, `definition_of_done.md`,
  `progress_tracking.json`, `init.sh`, `.gitignore`, `.gitattributes`, `.nojekyll`,
  `package.json`, `package-lock.json`.

## Known loose ends that came with the copy

These are in the engine as copied. They were left alone on purpose.

- The library page's footer links to `concepts/` and `effects/`. Those folders were not copied,
  so both links give "not found" under `guide/`.
- The library page's "Add a topic" card names a `lesson-from-material` skill. It lives in the
  source repository and is not here.

## How to use the tools

Run these from the repository root, after `npm install`.

```
node tools/serve.mjs                                    # http://127.0.0.1:5173/ and /guide/
node tools/validate-lesson.mjs guide/lessons/osi-model.json
node tools/selftest.mjs osi-model                       # starts its own server on port 5179
node tools/shot.mjs "http://127.0.0.1:5173/guide/?lesson=osi-model" .cache/shots/hero.png
```

The screenshot and self-test tools drive the Chrome that is installed on the machine.

## Carrying a fix from one repository to the other

The rule: fix the engine in one repository, carry the same change to the other, and keep the
path changes listed above as the only difference between the two.

**From the source to here**

1. In a checkout of the source, write the change as a patch, from the commit recorded above to
   the commit that has the fix:

   ```
   git diff 9fc7ab00 <new commit> -- index.html src media/house-style.json > page.patch
   git diff 9fc7ab00 <new commit> -- tools/serve.mjs tools/shot.mjs tools/validate-lesson.mjs tools/selftest.mjs tools/link-media.mjs tools/media-prompts.mjs > tools.patch
   ```

2. In this repository, apply the page patch one folder down, and the tools patch as it is:

   ```
   git apply --directory=guide page.patch
   git apply tools.patch
   ```

   If the tools patch touches one of the lines listed under "Changes made to copied files", it
   will not apply cleanly. Make that change by hand and keep the `guide/` path.
3. Do not take the source's `lessons/index.json`; this repository keeps its own list.
4. Run `node tools/validate-lesson.mjs "guide/lessons/*.json"` and `node tools/selftest.mjs`.
5. Put the new source commit and the date at the top of this file.

**From here to the source**

1. In this repository, write the change as a patch:

   ```
   git diff <before> <after> -- guide/index.html guide/src > page.patch
   git diff <before> <after> -- tools/serve.mjs tools/shot.mjs tools/validate-lesson.mjs tools/selftest.mjs tools/link-media.mjs tools/media-prompts.mjs > tools.patch
   ```

2. In a checkout of the source, apply the page patch with the `guide/` folder taken off, and
   the tools patch as it is:

   ```
   git apply -p2 page.patch
   git apply tools.patch
   ```

   The tools patch must not carry a `guide/` path across. If it touches one of the lines listed
   above, make the change by hand there.
3. Run the source's own `node tools/selftest.mjs`.
4. Once the fix is committed in the source, put that commit and the date at the top of this
   file, so the next comparison starts from the right place.
