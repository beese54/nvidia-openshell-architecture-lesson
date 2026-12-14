// Drawn stand-ins for the generated pictures of the setup section and the loop, in the house
// style of src/picturelib.js (pk-* classes, src/pictures.css): ink outlines of one weight, flat
// fills, pale and deep teal, one red-orange accent, a few hatch strokes. The cast is the one in
// guide/media/prompts-openshell-safe-room.md: the little robot, the room drawn as a cutaway, the
// guard's booth, the rulebook, the person in the plain sweater, the logbook.
//
// slotHtml(name, alt) shows the generated picture media/<lesson>/<name>.<ext> when src/media.js
// lists it, and this drawing until then, so the page never shows a gap and never asks for a file
// that is not there. Every drawing keeps its subject in the middle half of its height, because a
// phone shows a wide crop of it (preserveAspectRatio "slice").
//
//   slotHtml('setup-01-where', 'Four building plots, ...')
//   hasDrawing('setup-01-where')   true when a stand-in is drawn for that name

import { esc } from './markup.js';
import { mediaFor } from './media.js';

const n = (v) => String(Math.round(v * 10) / 10);
const P = (x, y) => `${n(x)} ${n(y)}`;
const path = (cls, d) => `<path class="${cls}" d="${d}"/>`;
const poly = (cls, pts) => path(cls, `M${pts.map(([x, y]) => P(x, y)).join('L')}Z`);
const rect = (cls, x, y, w, h, r = 0) => `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${r ? ` rx="${r}"` : ''}/>`;
const circ = (cls, x, y, r) => `<circle class="${cls}" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
const ln = (cls, x1, y1, x2, y2) => path(cls, `M${P(x1, y1)}L${P(x2, y2)}`);

// Shading: parallel 45 degree strokes clipped to a convex polygon (the same rule as picturelib).
function hatch(pts, gap = 2.6) {
  const dx = Math.SQRT1_2;
  const dy = -Math.SQRT1_2;
  const nx = -dy;
  const ny = dx;
  const across = pts.map(([x, y]) => x * nx + y * ny);
  const lo = Math.min(...across);
  const hi = Math.max(...across);
  let d = '';
  for (let c = Math.ceil(lo / gap) * gap; c < hi; c += gap) {
    const hits = [];
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const a1 = across[i] - c;
      const a2 = across[j] - c;
      if (a1 < 0 !== a2 < 0) {
        const t = a1 / (a1 - a2);
        hits.push((pts[i][0] + (pts[j][0] - pts[i][0]) * t) * dx + (pts[i][1] + (pts[j][1] - pts[i][1]) * t) * dy);
      }
    }
    hits.sort((u, v) => u - v);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      if (hits[k + 1] - hits[k] < 0.8) continue;
      d += `M${P(nx * c + dx * hits[k], ny * c + dy * hits[k])}L${P(nx * c + dx * hits[k + 1], ny * c + dy * hits[k + 1])}`;
    }
  }
  return d ? path('pk-hatch', d) : '';
}
const shadow = (x, y, w) => hatch([[x, y - 1.6], [x + w, y - 1.6], [x + w + 2, y + 1.6], [x + 2, y + 1.6]], 2.2);

/* ---------- the cast ---------- */

// The agent: a small white robot with a pale teal screen for a face, on two wheels. x is its
// middle, y the ground under its wheels.
function robot(x, y, s = 1) {
  const w = 18 * s;
  const h = 17 * s;
  const top = y - 4 * s - h;
  return [
    shadow(x - w / 2, y + 0.5, w),
    ln('pk-line', x - w / 2, top + h * 0.55, x - w / 2 - 4 * s, top + h * 0.85),
    ln('pk-line', x + w / 2, top + h * 0.55, x + w / 2 + 4 * s, top + h * 0.3),
    rect('pk-fill', x - w / 2, top, w, h, 3 * s),
    rect('pk-tint', x - w / 2 + 3 * s, top + 3 * s, w - 6 * s, h * 0.42, 1.5 * s),
    circ('pk-ink', x - 3 * s, top + 3 * s + h * 0.21, 1.2 * s),
    circ('pk-ink', x + 3 * s, top + 3 * s + h * 0.21, 1.2 * s),
    circ('pk-fill', x - 5 * s, y - 2.6 * s, 2.6 * s),
    circ('pk-fill', x + 5 * s, y - 2.6 * s, 2.6 * s),
  ].join('');
}

// A person: a round head, a sweater (pk-tint) or a uniform (pk-solid), two legs. The guard wears a cap.
function person(x, y, s = 1, { coat = 'pk-tint', cap = false } = {}) {
  const head = y - 34 * s;
  return [
    shadow(x - 7 * s, y + 0.5, 14 * s),
    ln('pk-line', x - 3 * s, y - 12 * s, x - 3.5 * s, y),
    ln('pk-line', x + 3 * s, y - 12 * s, x + 3.5 * s, y),
    poly(coat, [[x - 6.5 * s, y - 27.5 * s], [x + 6.5 * s, y - 27.5 * s], [x + 8 * s, y - 11 * s], [x - 8 * s, y - 11 * s]]),
    circ('pk-fill', x, head, 5.2 * s),
    cap ? poly('pk-solid', [[x - 6 * s, head - 3 * s], [x + 6 * s, head - 3 * s], [x + 4.5 * s, head - 7.5 * s], [x - 4.5 * s, head - 7.5 * s]]) : '',
  ].join('');
}

// The room, drawn as a cutaway with the front wall taken off: back wall, left wall, floor. x, y is
// the top left of the left wall; w and h the back wall; a narrow hatch in the back wall, no door.
function room(x, y, w, h, { hatchAt = 0.78 } = {}) {
  const d = Math.min(12, w * 0.18);
  const bx = x + d;
  const hx = bx + w * hatchAt - 5;
  return [
    rect('pk-tint', bx, y, w, h),
    poly('pk-tint', [[x, y + d], [bx, y], [bx, y + h], [x, y + h + d]]),
    hatch([[x, y + d], [bx, y], [bx, y + h], [x, y + h + d]], 2.4),
    poly('pk-fill', [[x, y + h + d], [bx, y + h], [bx + w, y + h], [bx + w - d, y + h + d]]),
    rect('pk-fill', hx, y + h * 0.18, 10, Math.min(14, h * 0.34)),
    ln('pk-line pk-thin', hx + 2, y + h * 0.18 + 4, hx + 8, y + h * 0.18 + 4),
  ].join('');
}

// The guard's booth: a small hut with a deep teal roof and a window. x is its middle, y the ground.
function booth(x, y, s = 1) {
  return [
    shadow(x - 9 * s, y + 0.5, 18 * s),
    rect('pk-fill', x - 8 * s, y - 20 * s, 16 * s, 20 * s),
    poly('pk-solid', [[x - 11 * s, y - 20 * s], [x + 11 * s, y - 20 * s], [x, y - 29 * s]]),
    rect('pk-tint', x - 4.5 * s, y - 15 * s, 9 * s, 6 * s),
  ].join('');
}

// An open book (the rulebook, the logbook): two pages with ruled lines.
function openBook(x, y, w, h) {
  const m = x + w / 2;
  const lines = [];
  for (let k = 1; k <= 3; k++) {
    const yy = y + (h * k) / 4.2;
    lines.push(ln('pk-line pk-thin', x + 4, yy, m - 3, yy + 1), ln('pk-line pk-thin', m + 3, yy + 1, x + w - 4, yy));
  }
  return [poly('pk-fill', [[x, y], [m, y + 2], [m, y + h + 2], [x, y + h]]), poly('pk-fill', [[m, y + 2], [x + w, y], [x + w, y + h], [m, y + h + 2]]), ...lines].join('');
}

// A red-orange marker pin, its tip at x, y.
const pin = (x, y) => [path('pk-hotfill', `M${P(x, y)}C${P(x - 2, y - 6)} ${P(x - 7, y - 9)} ${P(x - 7, y - 14)}A7 7 0 1 1 ${P(x + 7, y - 14)}C${P(x + 7, y - 9)} ${P(x + 2, y - 6)} ${P(x, y)}Z`), circ('pk-fill', x, y - 14, 2.6)].join('');

const ground = (y, x1 = 8, x2 = 152) => ln('pk-line pk-thin', x1, y, x2, y);

/* ---------- the pictures ---------- */

const DRAWINGS = {
  // C0 Start here: the person at the start of a dotted path to the room, a pin at their feet.
  'setup-00-start': {
    size: [160, 120],
    svg: [
      ground(88),
      room(94, 42, 44, 32),
      robot(122, 86, 0.82),
      booth(80, 88, 0.7),
      path('pk-line pk-dash', 'M40 93C58 98 70 95 96 92'),
      person(28, 88, 1.15),
      rect('pk-fill', 34, 56, 11, 8, 1),
      ln('pk-line pk-thin', 36, 59, 43, 59),
      pin(44, 94),
    ].join(''),
  },
  // C1 Where: four plots, a different kind of room on each.
  'setup-01-where': {
    size: [160, 120],
    svg: [
      ...[8, 46, 84, 122].map((x0) => poly('pk-fill', [[x0, 88], [x0 + 30, 88], [x0 + 34, 81], [x0 + 4, 81]])),
      // a shipping container
      rect('pk-tint', 13, 61, 22, 20),
      ...[18, 23, 28].map((x) => ln('pk-line pk-thin', x, 64, x, 78)),
      // a smaller one, with no master key in its lock
      rect('pk-tint', 55, 67, 16, 14),
      ...[60, 66].map((x) => ln('pk-line pk-thin', x, 70, x, 78)),
      // a tiny cabin of its own, with thick walls
      rect('pk-fill', 90, 63, 20, 18),
      rect('pk-tint', 93, 66, 14, 15),
      poly('pk-solid', [[87, 63], [113, 63], [100, 52]]),
      // a row of the same containers on one shared platform
      rect('pk-grey', 124, 77, 30, 4),
      ...[126, 135, 144].map((x) => rect('pk-tint', x, 66, 8, 11)),
      pin(80, 50),
    ].join(''),
  },
  // C2 Who: one person alone beside the room, or four people sharing it.
  'setup-02-who': {
    size: [160, 120],
    svg: [
      ln('pk-line pk-thin pk-dash', 80, 30, 80, 94),
      room(36, 50, 26, 22),
      robot(52, 81, 0.5),
      person(22, 90, 0.95),
      room(112, 40, 26, 22),
      robot(128, 71, 0.5),
      path('pk-fill', 'M98 86a22 6 0 1 0 44 0a22 6 0 1 0 -44 0Z'),
      ...[[100, 80], [140, 80], [110, 94], [130, 94]].map(([x, y]) => `${path('pk-tint', `M${P(x - 6, y + 4)}Q${P(x, y - 6)} ${P(x + 6, y + 4)}Z`)}${circ('pk-fill', x, y - 7, 3.6)}`),
      circ('pk-hotfill', 80, 44, 3.6),
    ].join(''),
  },
  // C3 What it reads: the robot between its owner's folders and a parcel from a stranger.
  'setup-03-reads': {
    size: [160, 120],
    svg: [
      room(14, 28, 124, 54, { hatchAt: 0.86 }),
      rect('pk-fill', 64, 70, 36, 4),
      ln('pk-line', 68, 74, 68, 86),
      ln('pk-line', 96, 74, 96, 86),
      rect('pk-fill', 74, 58, 16, 12, 1.5),
      rect('pk-tint', 77, 61, 10, 6),
      robot(82, 92, 1),
      // the owner's own folders
      rect('pk-tint', 34, 80, 20, 8, 1),
      rect('pk-tint', 35, 73, 20, 7, 1),
      rect('pk-tint', 33, 66, 20, 7, 1),
      // a torn parcel from someone unknown
      rect('pk-hotfill', 110, 74, 20, 15, 1),
      ln('pk-lite', 120, 74, 120, 89),
      path('pk-line pk-thin', 'M110 79l3 -2l3 2l3 -2'),
    ].join(''),
  },
  // C4 What it must reach: from the booth, four roads to four places, each behind a gate.
  'setup-04-reach': {
    size: [160, 120],
    svg: [
      ln('pk-line pk-thin', 88, 66, 26, 52),
      ln('pk-line pk-thin', 88, 66, 136, 52),
      ln('pk-line pk-thin', 88, 66, 30, 84),
      ln('pk-line pk-thin', 88, 66, 132, 84),
      // a tower with a lit window: a model service
      rect('pk-tint', 16, 26, 14, 28),
      rect('pk-warm', 20, 31, 6, 5),
      // a library: a code host
      rect('pk-fill', 128, 38, 22, 15),
      poly('pk-solid', [[126, 38], [152, 38], [139, 30]]),
      ...[133, 139, 145].map((x) => ln('pk-line pk-thin', x, 41, x, 52)),
      // a market stall: a package shop
      rect('pk-fill', 16, 80, 22, 10),
      poly('pk-tint', [[14, 80], [40, 80], [37, 74], [17, 74]]),
      rect('pk-pale', 20, 83, 6, 5),
      rect('pk-pale', 28, 83, 6, 5),
      // an office behind a wall: a service inside your organisation
      rect('pk-fill', 126, 72, 22, 18),
      ...[130, 137, 143].map((x) => rect('pk-tint', x - 1.5, 76, 3.5, 3.5)),
      rect('pk-grey', 122, 86, 30, 5),
      // a gate on each road; one is the one to look at
      ...[[57, 59], [112, 59], [59, 75], [110, 75]].map(([x, y], k) => rect(k === 1 ? 'pk-hotfill' : 'pk-fill', x - 2.5, y - 5, 5, 9, 1)),
      room(56, 54, 18, 14),
      booth(90, 76, 0.75),
    ].join(''),
  },
  // C5 Where the model runs: a far tower down a long road, or a lit box on a desk at home.
  'setup-05-model': {
    size: [160, 120],
    svg: [
      ground(88, 8, 104),
      rect('pk-tint', 12, 30, 16, 58),
      rect('pk-warm', 16, 36, 8, 6),
      ln('pk-line pk-thin', 16, 50, 24, 50),
      ln('pk-line pk-thin', 16, 58, 24, 58),
      path('pk-line pk-dash', 'M30 92C42 95 50 94 60 92'),
      booth(46, 88, 0.6),
      room(58, 52, 30, 24),
      robot(77, 86, 0.6),
      path('pk-line pk-dash pk-thin', 'M108 88V52L128 38L148 52V88Z'),
      rect('pk-fill', 114, 74, 30, 4),
      ln('pk-line', 118, 78, 118, 88),
      ln('pk-line', 140, 78, 140, 88),
      rect('pk-warm', 122, 61, 14, 13, 1.5),
      ln('pk-line pk-thin', 125, 66, 133, 66),
      circ('pk-hotfill', 98, 38, 3.6),
    ].join(''),
  },
  // C6 A record to show later: a reviewer reads the logbook with a magnifying glass.
  'setup-06-record': {
    size: [160, 120],
    svg: [
      ln('pk-line', 34, 42, 126, 42),
      ...[38, 45, 52, 59, 66, 73].map((x, k) => rect(k % 2 ? 'pk-tint' : 'pk-solid', x, 30, 6, 12)),
      rect('pk-fill', 40, 72, 80, 6),
      ln('pk-line', 46, 78, 46, 92),
      ln('pk-line', 114, 78, 114, 92),
      openBook(56, 60, 48, 11),
      person(26, 92, 1.05, { coat: 'pk-solid' }),
      ln('pk-line pk-bold', 40, 70, 52, 62),
      circ('pk-fill', 57, 58, 7),
      `<circle class="pk-hot pk-bold" cx="57" cy="58" r="7"/>`,
      person(134, 92, 1.05),
    ].join(''),
  },
  // The room from the cast, for the loop: the cutaway room with the little robot at its desk.
  'cast-room': {
    size: [120, 90],
    svg: [
      room(10, 14, 92, 50),
      rect('pk-fill', 46, 58, 34, 4),
      ln('pk-line', 50, 62, 50, 74),
      ln('pk-line', 76, 62, 76, 74),
      rect('pk-fill', 55, 46, 16, 12, 1.5),
      rect('pk-tint', 58, 49, 10, 6),
      robot(40, 78, 1.15),
    ].join(''),
  },
};

export const hasDrawing = (name) => Object.hasOwn(DRAWINGS, name);

// One picture slot. The drawing is always drawn, so the slot has its size before any file loads;
// a generated picture, when it is on the list, covers it and the drawing is hidden from readers.
export function slotHtml(name, alt, { cls = '' } = {}) {
  const src = mediaFor(name);
  const draw = DRAWINGS[name];
  const [vw, vh] = draw ? draw.size : [160, 120];
  const label = src ? 'aria-hidden="true"' : `role="img" aria-label="${esc(alt)}"`;
  const svg = `<svg class="pic-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid slice" focusable="false" ${label}>${draw ? draw.svg : `<rect class="pk-tint pk-bare" width="${vw}" height="${vh}"/>`}</svg>`;
  const img = src ? `<img class="pic-img" src="${esc(src)}" alt="${esc(alt)}" decoding="async">` : '';
  return `<span class="pic slot${cls ? ' ' + cls : ''}" data-picture="${esc(name)}" data-stand-in="${src ? 'no' : 'yes'}">${svg}${img}</span>`;
}
