// Further: what OpenShell does not do, by its own docs and source, beside what this project built
// for it. A calm two-column comparison, one row per job, the lead row first.
//
//   left    OpenShell 0.1.12, as its own docs and source say: every sentence carries its source
//           mark, or, where it says something was looked for and not found, a mark for the rows
//           that record what the docs leave unsaid
//   right   what this project adds: its own design, marked "ours", and how far it has been tried
//           (the label for each state is in "states": run on a real machine, or only tested)
//
// Nothing here says OpenShell is flawed. Each row says what it does not do and what was put
// beside it.
//
//   { "type": "further", "title": "...", "body": "...", "heads": ["...", "..."],
//     "rows": [{ "what": "...", "openshell": [{ "text": "... {{UP93}}" }, { "text": "...", "gap": ["UP124"] }],
//                "added": [{ "text": "..." }], "state": "built" | "tested" | "part", "detail"? }],
//     "states": { "built": "...", "tested": "...", "part": "..." }, "getIt"?: { "text", "link", "url" },
//     "forMe": "..." }
//
// getIt: one plain line under the rows on where the Inspector comes from (as in the report section).

import { esc, h } from '../markup.js';
import { dress } from '../cite.js';
import { proseHtml } from '../ours.js';
import { getItHtml } from './report.js';

export default {
  type: 'further',
  label: () => 'Further',
  render(section, { lesson }) {
    const [left, right] = section.heads;
    const rows = section.rows
      .map(
        (r, i) => `<li class="fu-row${i === 0 ? ' fu-row--lead' : ''}" data-state="${esc(r.state)}">
          <h3 class="fu-what">${i === 0 ? '<span class="fu-first">The most important</span>' : ''}${esc(r.what)}</h3>
          <div class="fu-cell fu-os"><p class="fu-h" aria-hidden="true">${esc(left)}</p><p>${proseHtml(r.openshell, lesson)}</p></div>
          <div class="fu-cell fu-add"><p class="fu-h" aria-hidden="true">${esc(right)}</p><p>${proseHtml(r.added, lesson)}</p><p class="fu-state fu-state--${esc(r.state)}">${esc(section.states[r.state])}</p></div>
          ${r.detail ? `<p class="fu-d d2"><span class="fu-lab">The detail</span>${proseHtml(r.detail, lesson)}</p>` : ''}
        </li>`,
      )
      .join('');
    const el = h(`<div class="fu">
      <div class="fu-heads" aria-hidden="true"><p>${esc(left)}</p><p>${esc(right)}</p></div>
      <ol class="fu-rows" aria-label="${esc(left)}, beside ${esc(right)}">${rows}</ol>
      ${getItHtml(section.getIt, lesson)}
    </div>`);
    dress(el);
    return el;
  },
};
