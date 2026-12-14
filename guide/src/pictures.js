// Mnemonic pictures.
//
// Every mnemonic word names a picture. The drawings live in src/picturelib.js as small SVGs in
// one shared style. A lesson can also point a word at a generated image file with "image"; the
// image then covers the drawing. In a lesson with a picture list (src/media.js) the file is asked
// for only when the list has it; otherwise, if the file is missing, the drawing shows through.
// A word whose picture has not been drawn yet gets a letter tile, so a new lesson never breaks.

import { esc } from './markup.js';
import { PICTURES } from './picturelib.js';
import { mayShow } from './media.js';

// A drawing clips itself with a clipPath named by an id. The same drawing can be on the page
// more than once, and a browser uses the first element with that id: if that copy is hidden, the
// clip is lost and lines spill out of every other copy. So each copy gets ids of its own.
let copies = 0;

export function pictureHtml(word, lesson) {
  const own = PICTURES[word.picture];
  const draw = own && own.replaceAll('pk-clip-', `pk-clip-c${++copies}-`);
  const drawn = draw
    ? `<svg class="pic-svg" viewBox="0 0 120 120" role="img" aria-label="${esc(word.scene)}">${draw}</svg>`
    : `<svg class="pic-svg pic-letter" viewBox="0 0 120 120" role="img" aria-label="${esc(word.scene)}">
        <circle class="pic-tint" cx="60" cy="60" r="44"/>
        <text x="60" y="60" text-anchor="middle" dominant-baseline="central">${esc(word.word[0])}</text>
      </svg>`;
  // A lesson with a picture list (src/media.js) shows the file only when the list has it, so a
  // picture not made yet is never asked for.
  const image = word.image && /^media\/[\w./-]+\.(png|webp|jpe?g|avif)$/i.test(word.image) && mayShow(word.image)
    ?`<img class="pic-img" src="${esc(word.image)}" alt="${esc(word.scene)}" loading="lazy" decoding="async" onerror="this.remove()">`
    : '';
  return `<span class="pic" data-picture="${esc(word.picture)}" title="${esc(word.scene)}">${drawn}${image}</span>`;
}

export const hasPicture = (name) => Object.hasOwn(PICTURES, name);
