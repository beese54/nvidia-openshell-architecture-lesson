// Decoder: each command taken apart into labelled pieces, with one sentence saying why you would
// type it. The meaning of every piece is always on screen, so nothing is typed blind.
//
// With "inFile" as well, it is a line that sits in that file (one you may have written there).
// An item marked "reads": true is a line the machine shows you, not one you type: it is taken
// apart the same way, without the prompt sign or the Copy button.

import { esc, h, pad2, rich } from '../markup.js';

export const commandOf = (tokens) => tokens.map((t) => t.t).join(' ');

// One command as a row of labelled pieces. Shared with the two-places section.
export function tokensHtml(tokens, { reads = false } = {}) {
  const command = commandOf(tokens);
  return `<div class="dc-cmd${reads ? ' is-read' : ''}" role="group" aria-label="${esc((reads ? 'Line: ' : 'Command: ') + command)}">
    ${tokens
      .map(
        (tok) => `<div class="dc-tok${tok.pipe ? ' is-pipe' : ''}" tabindex="0">
          <code>${esc(tok.t)}</code>
          <span>${esc(tok.means)}</span>
        </div>`,
      )
      .join('')}
  </div>`;
}

// Any button.dc-copy[data-cmd] inside el copies its command.
export function wireCopy(el) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('.dc-copy');
    if (!b) return;
    try {
      await navigator.clipboard.writeText(b.dataset.cmd);
      b.textContent = 'Copied';
    } catch {
      b.textContent = 'Select and copy';
    }
    setTimeout(() => (b.textContent = 'Copy'), 1600);
  });
}

export default {
  type: 'decoder',
  label: () => 'Commands',
  render(section, { lesson, partById }) {
    const el = h(`<ol class="dc">
      ${section.items
        .map((item) => {
          const part = item.part ? partById.get(item.part) : null;
          const t = part && lesson.parts.length > 1 ? ((part.n - 1) / (lesson.parts.length - 1)).toFixed(3) : 0;
          return `<li class="dc-item" style="--t:${t}">
            <div class="dc-head">
              ${part ? `<span class="dc-part"><span class="dc-n">${pad2(part.n)}</span>${esc(part.name)}</span>` : '<span></span>'}
              ${item.reads ? `<span class="dc-reads">${item.inFile ? 'In ' + esc(item.inFile) : 'On your screen'}</span>` : `<button type="button" class="btn btn-quiet dc-copy" data-cmd="${esc(commandOf(item.tokens))}">Copy</button>`}
            </div>
            ${tokensHtml(item.tokens, { reads: item.reads })}
            <p class="dc-why"><b>${item.reads ? (item.inFile ? 'What the line says.' : 'What it tells you.') : 'Why you would type it.'}</b> ${rich(item.why, lesson)}</p>
          </li>`;
        })
        .join('')}
    </ol>`);
    wireCopy(el);
    return el;
  },
};
