# Concept B: the floor plan

Files: `index.html`, `b.css`, `app.js` (page), `plan.js` (rules, state, router, drawing).
All lesson text and all geometry come from the four JSON files at run time. Nothing is copied in.

## How the plan is derived from the topology data

- **Rules and variants** follow `situation.json`'s `reading` and `tools/check-situation.mjs`: a rule fires when
  any `when` alternative matches and no `unless` does; variants apply in rule order (show, hide, rename, move, edge).
- **Zone becomes a walled space.** A zone that spans all twelve columns is open ground and gets no wall. The
  machine zone gets a double wall, the room a thick one. Rows that never hold a box are drawn at 0.6 height.
- **Box becomes a place inside, chip a place beyond.** Layer numbers come from the lesson's parts.
- **Edge becomes a walked path**, routed by a shortest-path search on a quarter-cell lattice round every box.
  A path may cross a wall only if exactly one of its ends is inside that wall.
- **Openings are not drawn by hand. A wall is opened only where a routed path crosses it.** A crossing of the
  building wall is a door (with a key on the path when the edge has `key`). A request crossing the room wall is
  the hatch. A blocked edge gets no opening and ends in a bar. So "each place to reach adds a door with its key"
  and "no outside door" both fall out of the data, for all 1,024 combinations.
- **What changed** is a diff of the previous and next state: new, moved, renamed, gone, path relabelled.
- **Why this way:** the same component draws the hero, the mnemonic figure and the live plan, so the picture
  cannot drift from the data, and a new node or edge in the JSON appears without touching the page.

Presentation glue that is not in the data, stated plainly:
- The room's wall is drawn dashed when a variant renames the fence node (Kubernetes), and the room gets its own
  hatched floor when a variant renames the room zone (microVM). The data has no explicit flag for either.
- The Inspector's walk round the room is keyed on the node id `inspector`. It is not an edge in the data.

## Tried and dropped

- Doors and hatch placed by hand per answer: dropped for the wall-crossing rule above.
- The six answers as a tab row above the question: it wrapped differently per answer and pushed the question
  about. Moved beneath the panel.
- A plan below the questions on a phone: the redraw happened off screen. The plan now sticks to the top of the
  screen on upright phones and the question scrolls beneath it.
- Layer names as labels for places beyond the building: gave two "Desk" and two "Witness". Dropped.
- Row ids in the source popover: removed, the popover shows badge, status and claim only.

## Found while testing

- All 1,024 combinations were drawn in the page at two plan sizes: no exception, every edge got a path. At the
  smaller size (640 by 380) the registry and internal-service places always fall back to a drawing with no name.
- The site's reduced-motion rule puts a 0.01ms transition on every element. Label fitting measures straight after
  a class change and read stale sizes, so reduced-motion users got different labels. Fixed in `b.css`.

## My score for each row of the sheet

| Row | Score | Reason |
|---|---|---|
| Fits my situation (25) | 19 | Every answer redraws from data, changes are marked and listed, URL carries the setup. Docker to Podman shows nothing at first depth, and only three risks ever vary. |
| Hero impact (20) | 13 | Room, wall, hatch and request read at once. It still looks more like a routed diagram than an architect's sheet. |
| Reading comfort (20) | 14 | Body text is 17px. Plan labels are 10 to 13px, and the checklist ran to 28 lines for the fullest setup I tried. |
| Honesty you can see (20) | 17 | "Does not stop" sits in the hero and beside every "stops"; dashed wall, "?" gap flags, "ours" and "our reading" in handwriting, verdict with its condition, no ticks. Claim text in the popovers is technical. |
| Finish (15) | 10 | Four sizes checked, no console errors. Dense setups tangle, and phone chips lose their names. |
| Total | 73 | |

## Weakest part

The plan when it is full. With Kubernetes, a team and four places to reach, eight or nine paths share the
corridor at the top left and cross each other. It is correct and hard to follow. On a phone the places beyond
the building shrink to a drawing with no name (three identical house glyphs), so the reader must tap each one.

Not tested: a real touch device, a screen reader, any browser but the one `tools/shot.mjs` drives. Arrow keys
were checked on the eight words and the answer chips only; the copy-link button was not exercised.

## Hard to draw, or odd, in the data

- `e-propose` (agent to Upkeep) crosses the room wall where the story says there is one hatch. Drawn as a slot.
- `fence` is a box inside the room, though it is the wall. "No door to the outside" ends up as a labelled box.
- `sub` is a technical name for most nodes and plain words for the person and the agent. The `meets` answer
  changes only the agent's `sub`.
- Sign-on and the record copy share layers 7 and 8 with the desk and the witness, so two places carry each number.
- Edge labels carry technical words at first depth ("vsock", "private socket file").
- The lesson calls layer 6's place "the pen outside"; the topology calls it "The real keys".
- Only three risks get a verdict from the rules, and it is always "limits". Glyphs are picked by layer or node id.

## Hard to carry through sixteen sections

- One picture suits sections about places. Sections about time (an upgrade, a request's steps in order) or about
  text (the policy language) need another figure, and the continuity that is this direction's strength breaks.
- `plan.js` is about 840 lines, most of it routing and label fitting. Every new node shape or zone is a risk.
- Highlighting one layer per section is cheap (`active`). Sixteen live plans on one page is not: each routes on
  draw, so off-screen plans would need to be drawn lazily.
- The plan needs about 50px a column to carry names; beside text on a narrow screen it falls to one-word labels.
