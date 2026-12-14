// Compare: the same jobs on two systems, side by side. A row that is the same on both is drawn
// once, across both columns, so the eye goes to what differs. "Test me" hides the second side's
// answers until each is pressed.

import { esc, h, rich } from '../markup.js';
import { pointerMoved } from '../pointer.js';

export default {
  type: 'compare',
  label: () => 'Compare',
  render(section, { lesson }) {
    const [a, b] = section.sides;
    const head = (s) => `<th scope="col"><b>${esc(s.name)}</b>${s.note ? `<i>${esc(s.note)}</i>` : ''}</th>`;
    const el = h(`<div class="cp">
      <div class="cp-bar">
        <button type="button" class="btn btn-quiet cp-test" aria-pressed="false">Test me on ${esc(b.name)}</button>
        <p class="cp-hint" aria-live="polite">Point at a row to read it on its own.</p>
      </div>
      <table class="cp-table">
        <thead><tr><td></td>${head(a)}${head(b)}</tr></thead>
        <tbody>
          ${section.rows
            .map((row) =>
              row.same
                ? `<tr class="cp-row is-same">
                    <th scope="row">${esc(row.what)}</th>
                    <td colspan="2"><span class="cp-val">${rich(row.same, lesson)}</span><span class="cp-same">the same on both</span></td>
                  </tr>`
                : `<tr class="cp-row">
                    <th scope="row">${esc(row.what)}</th>
                    <td data-side="${esc(a.name)}"><span class="cp-val">${rich(row.cells[0], lesson)}</span></td>
                    <td data-side="${esc(b.name)}" class="cp-b">
                      <span class="cp-val">${rich(row.cells[1], lesson)}</span>
                      <button type="button" class="cp-ask" hidden>On ${esc(b.name)}? Press to check</button>
                    </td>
                  </tr>`,
            )
            .join('')}
        </tbody>
      </table>
      ${section.note ? `<aside class="aside-note cp-note"><p>${rich(section.note, lesson)}</p></aside>` : ''}
    </div>`);

    const rows = [...el.querySelectorAll('.cp-row')];
    const test = el.querySelector('.cp-test');
    const hint = el.querySelector('.cp-hint');
    const asks = [...el.querySelectorAll('.cp-ask')];

    // Reading focus: the row under the pointer or the keyboard is at full strength.
    const read = (row) => {
      el.classList.toggle('has-read', !!row);
      rows.forEach((r) => r.classList.toggle('is-read', r === row));
    };
    el.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'mouse' && pointerMoved(e)) read(e.target.closest('.cp-row'));
    });
    el.addEventListener('pointerleave', () => read(null));
    el.addEventListener('focusin', (e) => read(e.target.closest('.cp-row')));
    el.addEventListener('focusout', (e) => {
      if (!el.contains(e.relatedTarget)) read(null);
    });

    function setTesting(on) {
      el.classList.toggle('is-testing', on);
      test.setAttribute('aria-pressed', String(on));
      test.textContent = on ? 'Show the answers' : `Test me on ${b.name}`;
      hint.textContent = on ? `Say each ${b.name} answer out loud, then press to check.` : 'Point at a row to read it on its own.';
      rows.forEach((r) => r.classList.remove('is-revealed'));
      asks.forEach((k) => (k.hidden = !on));
    }
    test.addEventListener('click', () => setTesting(!el.classList.contains('is-testing')));
    el.addEventListener('click', (e) => {
      const ask = e.target.closest('.cp-ask');
      if (!ask) return;
      ask.closest('.cp-row').classList.add('is-revealed');
      ask.hidden = true;
    });
    return el;
  },
};
