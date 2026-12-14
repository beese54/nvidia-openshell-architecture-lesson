# Concept A: the stack

Files: `index.html`, `a.css`, `a.js` (page), `rules.js` (rule and variant resolution, following
`reading` and `tools/check-situation.mjs`), `ministack.js` (the small stack), `plan.js` (the grid
diagram and its line routing), `marks.js` (source marks). All text and structure is fetched at run
time from the lesson, situation, threats and claims files; nothing is copied into the page.

## How the stack and the diagram relate

They are two drawings of one thing, as an architect would give them: an elevation and a plan.

- The stack is the elevation: the order in which one request meets the eight layers. It has no
  idea where anything stands.
- The grid diagram is the plan: where each part stands (outside your machine, on it, in the room)
  and who talks to whom. It has no idea of order.
- The layer number ties them together. The same slanted number badge sits on each plate label and
  on each box or zone in the plan. Pointing at either one marks the other and opens one reading
  under the picture: what that layer is here, what it stops, what it does not stop.

An answer changes both at once. In the plan, boxes appear, move, are renamed and lines are
re-routed. In the stack, the layers the answer concerns are inked teal; a plate whose part is now
built from something else is hatched ("built differently"); the key plate is drawn as a dashed
empty outline when no live line carries a key ("nothing in it"); the request line stops with a
cross at the guard when the only way on is blocked. A list beside the stack and a line under the
question that was answered say the same in words, and "Why it changed" quotes the fired rule.

Why not merge them: the stack cannot show "outside the room", and the Inspector and Upkeep must be
seen outside it. The plan cannot show order. Each drawing does the half the other cannot.

Narrow screens: under 520px of diagram width the plan becomes nested zones of tiles with no lines
(each destination tile says how it is reached), and the stack becomes a sticky strip above the
questions so the inked layers stay in view while answering.

## Tried and dropped

- Reusing the engine's explorer stack in the situation section: its own selection state fought
  with "changed by your answer". Wrote a small stack that reuses the engine's plate classes.
- Drawing the plan as an isometric floor under the stack: unreadable below 1440 wide.
- One hole per way out on the rulebook plate: nobody could count them at that size.
- Hand-placed line routes: broke on the first variant that moved a box. Lines are now routed
  through empty grid cells, never through a zone that neither end belongs to.
- The technical second line in every box at first depth: it is now behind "Show the detail",
  except for the two boxes whose second line is plain words (You, The agent).
- The engine's tick beside a layer already looked at: removed here. A tick beside a layer of
  protection reads as "taken care of".
- Questions as an accordion: hid the answers the picture depends on.

## My scores (sheet in `guide/docs/01-concepts.md`)

1. Fits my situation: 20 / 25. Every answer redraws the plan, inks plates, and is explained by the
   rule that fired; answers live in the URL. Question 3 changes one line of text and no plate.
2. Hero impact: 15 / 20. The subject is clear at once and the request line and "still gets out"
   note carry the honest point. It is the engine's own figure with two notes, not a new image.
3. Reading comfort: 14 / 20. Running text is 17px or more. Text inside the plan boxes is 12 to
   13px, and at 650 and 580 high the figure with its reading is taller than the window.
4. Honesty you can see: 17 / 20. "Does not stop" has the same weight as "Stops"; ours and
   docs-do-not-say are tags on the line itself; every verdict shows its condition; no ticks.
   The stack still looks orderly and complete at a glance, which flatters the product a little.
5. Finish: 10 / 15. No console errors in any run; four sizes looked at; arrow keys, focus, tap and
   reduced motion work. Chromium only; no screen-reader run; some lines overlap in the busiest case.

Total: 76 / 100.

## Weakest part

The plan diagram on a laptop. With Kubernetes and every destination chosen it holds seventeen
boxes and about twenty lines in roughly 700 by 450 pixels: the box text is small, several lines
share a lane and overlap, and with the detail on a long technical name breaks in the middle of a
word. On a 580-high window the reading under the picture needs a scroll (a tap scrolls to it; a
hover does not). On a phone the lines are gone altogether.

## Hard to carry through sixteen sections

- The stack only earns its place where the data names a layer. Sections about people, cost or
  process have no plate to ink, as question 3 already shows.
- The elevation-and-plan pairing needs a wide screen and one sticky figure per section; sixteen
  sticky figures would fight each other and the phone strip would eat a quarter of every screen.
- Line routing is automatic but not clever; each new variant in the data can produce a crossing
  that needs looking at by eye.
- The plain / detail split depends on fields that do not say which they are (`sub` is plain for
  two boxes and technical for the rest); I decide that in code today.
