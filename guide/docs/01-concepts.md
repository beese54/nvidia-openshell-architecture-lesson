# Concepts: the scoring sheet, the scores, the pick

**Written 2026-12-14, before any concept page existed.** A sheet written after the pictures is a justification, not a test.

## Who the page is for

Someone deciding whether, and how, to let an AI agent work for them. They are not technical. They may never have used a terminal. They want to know what protects them, what does not, and what to do in their own situation.

## The sheet (100 points)

| # | Row | Points | What full marks looks like | What loses marks |
|---|---|---|---|---|
| 1 | **Fits my situation** | 25 | I answer by tapping. The picture changes as I answer, and I can see what changed and why. The plan below is about my setup, in my words. I can find the questions within one scroll of the top. | A form followed by a wall of text. A diagram that changes without showing what changed. Advice that reads the same for every answer. |
| 2 | **Hero impact** | 20 | In three seconds I know the subject: an agent, kept in a room, by layers. The figure is the system itself, drawn from the lesson's data, not decoration. I want to scroll. | A stock picture. A figure that would fit any security product. A title doing all the work. |
| 3 | **Reading comfort** | 20 | A non-technical reader can read every first-depth sentence aloud without stopping. Body text is 17px or more with calm line length. One idea per screen. Technical names are small labels after the plain words. Nothing is cut off at 1366x650 or 390x844. | Jargon in headings. Small grey text. Two ideas fighting on one screen. A diagram that needs a legend to read. Commands on the first depth. |
| 4 | **Honesty you can see** | 20 | "What it does not stop" is as easy to find as "what it stops", and looks as designed. A verdict shows its condition. Our own reasoning is visibly marked as ours. Every claim has a small source mark that opens the evidence. No picture suggests the room is sealed completely. | Limits in a footnote. Green ticks and shields. A fortress with no gaps. Source marks so loud they bury the sentence, or so quiet they are missed. |
| 5 | **Finish** | 15 | Type, spacing and line weights agree across the page. Hover, focus, tap and arrow keys all work. Motion explains something and stops for reduced-motion. No console errors. | Misaligned labels. Overlapping text at any tested size. A control that works by mouse only. |

## Rules for scoring

- I score every row for every concept from the screenshots and by using the page, at 1440x900, 1366x650 and 390x844.
- The builders' own scores are recorded beside mine and are not used for the pick.
- A concept that hides a limit, or shows a fully sealed room, scores 0 on row 4 whatever else it does.
- Ties go to the higher score on rows 1 and 3 together, because those are what the reader came for.
- The author makes the final pick and can overrule mine. The losing concepts stay in `guide/concepts/`.

## The concepts

Three directions, each a real page showing the same lesson text and the same data:

| Id | Direction | The hero figure |
|---|---|---|
| A | **The stack** | The eight layers drawn apart, one request passing through. The engine's own figure. |
| B | **The floor plan** | The room seen from above, as on an architect's sheet: the wall, the one hatch, the guard at it, the keys kept outside, the desk, the logbook. |
| C | **The room under pressure** | The room in the middle, the ten risks arriving from around it. Pick a risk and the layers that answer it show, with what gets through. |

Each page shows: the hero, the mnemonic, and the situation section (questions beside the live diagram, with the plan beneath).

## Scores

Scored 2026-12-14 from the screenshots at 1440x900, 1280x580 and 390x844, the default and the busiest setup (cluster, team, strangers' content, all four destinations, local model, record kept, detail on), and a console-error run of each in both setups (none in any). The builders' own scores are beside mine and were not used for the pick.

| Row | Points | A stack | B floor plan | C under pressure |
|---|---|---|---|---|
| Fits my situation | 25 | **20** | **22** | **16** |
| Hero impact | 20 | **15** | **11** | **17** |
| Reading comfort | 20 | **15** | **14** | **11** |
| Honesty you can see | 20 | **16** | **17** | **18** |
| Finish | 15 | **11** | **11** | **11** |
| **Total** | 100 | **77** | **75** | **73** |
| Builder's own total | | 76 | 73 | 75 |

**A, the stack.** The calmest hero of the three: a stranger knows the subject at once, and two handwritten notes ("the agent asks for something", "what the rules allow still gets out") carry the honest point without alarm. In the situation section the small stack inks the layers an answer concerns, and the rule that fired is quoted right under the picture: the clearest "why did it change" of the three. It loses marks on the plan diagram: box text is 12 to 13px, and in the busiest setup the plan is taller than the window. The stack still looks orderly and complete at a glance.

**B, the floor plan.** The best situation section: one question at a time, all six answers as chips beneath, and a list of what is new, moved or now reads differently. On a phone the plan sticks to the top while the question scrolls beneath it, so the reader sees the change as it happens; the other two lose the picture on a phone. "What the wall does not stop" sits on the hero itself. But the hero is a wiring diagram: a non-technical reader meets eleven labelled boxes and a dozen lines before a single plain sentence, and the eight layers are not visible as a set.

**C, the room under pressure.** The strongest hero and the most honest figure: the ten risks around the room, and the line from the chosen risk always reaches the agent, thinner where a layer answers it. It starts from the reader's real question, "what can go wrong?". It loses on reading comfort: answer chips in a monospaced face, layer names at 9 to 12px, unaffected boxes in pale grey text that is hard to read. On a phone the picture is far below the questions and a toast says "see the picture". In the situation section the ring is ten bare numbers that barely move, because the rules give a verdict to only three risks (a data problem, below).

## The pick, what it gives up, and what is borrowed

**My pick: A, the stack**, by two points over B. The deciding rows are hero impact and reading comfort: the reader this page is for meets a calm, recognisable figure first, not a wiring diagram or a ring of threat names.

**What it gives up.** B's one-question-at-a-time flow and its phone layout, which are better than A's; C's immediate answer to "what can go wrong?".

**Borrow list.**
- From B: the list of what is new, moved or now reads differently after each answer (into A's "why it changed"); the plan that sticks to the top of a phone screen while the question scrolls beneath; "What the wall does not stop" as a line on the hero.
- From C: the ring of ten risks, with the line that always reaches the agent, as the figure of the threat-map section (section 07), where it answers "what can go wrong?" without frightening the reader on the first screen; dimming the parts an answer does not touch, at a contrast that still reads.
- From all three: plan-box text at 14px or more; nothing technical inside a box at first depth.

**Data fix found while scoring.** The rules give a situation-specific verdict to only three of the ten risks (ASI03, ASI05, ASI10), always "limits". So "which risks press hardest for my setup" barely moves in any concept. The situation data needs, for every risk the answers really change, a sourced note on how and why, before the threat map and the plan are built.

**To overrule the pick.** The author chooses. The losing pages stay in `guide/concepts/b/` and `guide/concepts/c/`, each with its notes, and open at `/guide/concepts/<letter>/` under `npm run serve`.
