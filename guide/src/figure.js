// Shared pieces of the "numbered figure" look: crop marks at the corners and a tag at the top.

import { esc } from './markup.js';

export function figureChrome(number, note) {
  return `<span class="crop a" aria-hidden="true"></span><span class="crop b" aria-hidden="true"></span>
    <span class="crop c" aria-hidden="true"></span><span class="crop d" aria-hidden="true"></span>
    <p class="figtag">Fig. ${number}${note ? `<i>${esc(note)}</i>` : ''}</p>`;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export const numberWord = (n) => WORDS[n] || String(n);

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
