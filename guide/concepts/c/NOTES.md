# Concept C: the room under pressure

Page: `index.html` with `c.css`, `js/main.js` (page), `js/ring.js` (hero figure), `js/diagram.js`
(live diagram), `js/lib.js` (data, rules, source marks). All content is fetched at run time from
the lesson, situation, threats and claims files; nothing is copied into the page.

## How the ring and the room relate, and why

- The room is drawn end-on: the agent in the middle, one band per layer around it, layer 1 nearest.
  The bands are true offsets of each other, so it reads as walls built around walls.
- The ten risks stand on a ring outside the room, five each side, with OWASP's titles beside them.
  Top and bottom stay free for the layer names and for two short lines that follow the ring: a
  count ("5 of 8 layers answer it") and a handwritten note ("part of it still gets through").
- A thin dotted line runs from every risk to the agent at all times, over the bands. The risk
  being read is an orange ribbon that thins only inside the bands that answer it and always reaches
  the agent. `limits` ends as a thin line; `not-its-job` arrives almost full width. Nothing is ever
  drawn as stopped, because no verdict in the data is `contains`.
- Three conventions hold on every screen: teal = a layer that answers; orange = what is under way
  (the risk picked, the part an answer changed); handwriting = this project's own reading.
- In the situation section the ring becomes a dashed frame around the live diagram with the same
  ten numbers on it. A filled number is a risk a fired rule speaks to (`set.verdict`); an orange dot
  is a risk whose answering layers the last answer changed. Picking a number inks the parts that
  answer it in this setup. The reason (`say`) is in the plan beneath, under the answer that caused it.

## Tried and dropped

- The block diagram as the hero: read as a flowchart, not as a room.
- Circles with curved names: looked like a target. Constant corner ratio: inner names bent.
- Ribbon width ranked by number of layers: implied a ranking the data does not hold.
- Auto-cycling the risks; hover that commits (crossing a label changed the pick). Now hover
  previews, click, focus and arrow keys commit.
- Pressure lines drawn over the situation diagram: unreadable next to the routed lines.
- Zone titles inside zones (lines hit them): names now sit on the zone border.
- Straight or one-bend lines (crossed boxes): replaced by a small lattice router.
- Line labels always shown: clutter. They open on hover, focus or tap.
- Technical names shown on changed boxes: boxes grew and the picture no longer fitted.
- The house picture library has no drawings for this lesson's mnemonic, so each word carries a
  small still of the room with its band inked.

## Self-score against `guide/docs/01-concepts.md`

| Row | Score | Reason |
|---|---|---|
| Fits my situation (25) | 18 | Chips beside a redrawn, outlined diagram, a strip that names the change, answers in the URL. But the data names the same three risks for every setup, so "which press hardest" moves little. |
| Hero impact (20) | 15 | Title plus figure say the subject at once and the figure is drawn from the data. The nested room is abstract and could read as a target; on a phone the ring carries numbers only, with names listed under it. |
| Reading comfort (20) | 14 | Body text 17px or more, plain words first, detail behind one switch. The plan is long (17 to 24 checklist items), band names are 9 to 12.5px and diagram boxes 12 to 12.5px. |
| Honesty you can see (20) | 17 | The ribbon never ends, every verdict carries its condition, "our reading" is handwritten, gaps are hatched and labelled, OWASP titles are exact and credited. Source marks are small numbers and easy to pass over. |
| Finish (15) | 11 | No console errors, four sizes checked, keyboard, touch and reduced motion work. Some lines hug box edges, and many marks get a dot after a big change. |
| Total | 75 | |

## Weakest part

The ring in the situation section. Around the diagram it is ten bare numbers on a dashed frame, and
because only ASI03, ASI05 and ASI10 ever receive a rule verdict (always `limits`), the filled marks
never change. What does change is the orange dots and the text in the plan. The hero's promise of
pressure is stronger than what section 3 can show with this data.

## Known limits

- At 1280x580 the diagram and the first line of the strip fit beside the questions; the rest of the
  strip and the caption are below the fold until the reader scrolls.
- With "show the detail" on in a short window the diagram is taller than the window and is left to
  scroll instead of staying pinned.
- On a phone the diagram stacks by place and draws no lines; a part's lines are listed when tapped.
- A zone's new name after an answer is shown in full in the strip and the tip, not on the border.

## Hard to carry through sixteen sections

- The ring only earns its place where the subject is a risk. Sections on installing, upgrading or
  policy syntax would need another figure, or the ring becomes decoration.
- Every figure must show what gets through. That is easy for threats and hard for neutral topics.
- The diagram's text comes from data written for a 12-column grid; long names need three lines in
  a two-column box, which sets the minimum size of every diagram.
- One readout plus one full account per pick doubles the text per section; sixteen of those is long.
- Rule text (`say`) is a paragraph per rule; plans for busy setups run to several screens.
