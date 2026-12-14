// Drawn stand-ins for the journey storyboard, and the small icons of its plan strip.
//
// Each stand-in is the inside of <svg viewBox="0 0 400 300">, the 4:3 shape of the generated
// panels it stands in for. It shows the same moment as the panel's prompt, simply: the room, the
// hatch, the guard, the rulebook, the logbook, the desk, and the request as a red-orange envelope.
// Red-orange is used for the envelope and nothing else. There is no text in any drawing.
//
// Colour and weight come from sb-* classes in src/storyboard.css, never from attributes here:
//   sb-fill white   sb-tint pale teal   sb-mid mid teal   sb-solid deep teal   sb-ink solid ink
//   sb-hot  the envelope (red-orange)   sb-line ink line   sb-lite white line   sb-hatch shading
//   modifiers: sb-thin (detail weight), sb-bold (a thick line: arms, poles), sb-dash (movement)
// Light comes from the upper left; things that stand on a floor get a small hatched shadow to the
// right. Clip-path ids are numbered per page, so two drawings never share one.

const n = (v) => String(Math.round(v * 10) / 10);
const pts = (a) => a.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
const poly = (cls, a) => `<polygon class="${cls}" points="${pts(a)}"/>`;
const rect = (cls, x, y, w, hgt, r = 0) => `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(hgt)}"${r ? ` rx="${n(r)}"` : ''}/>`;
const circle = (cls, cx, cy, r) => `<circle class="${cls}" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"/>`;
const ellipse = (cls, cx, cy, rx, ry) => `<ellipse class="${cls}" cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}"/>`;
const line = (cls, x1, y1, x2, y2) => `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"/>`;
const path = (cls, d) => `<path class="${cls}" d="${d}"/>`;

let clipId = 0;
// Parallel "/" strokes clipped to a shape (given as its SVG element and its box).
function hatch(shape, [x, y, w, hgt], gap = 5) {
  const id = `sb-clip-${++clipId}`;
  let d = '';
  for (let c = x - hgt; c < x + w; c += gap) d += `M${n(c)} ${n(y + hgt)}L${n(c + hgt)} ${n(y)}`;
  return `<clipPath id="${id}">${shape}</clipPath><path class="sb-hatch" clip-path="url(#${id})" d="${d}"/>`;
}
const hatchRect = (x, y, w, hgt, gap) => hatch(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(hgt)}"/>`, [x, y, w, hgt], gap);
const shadow = (cx, cy, rx, ry = 4) => hatch(`<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}"/>`, [cx - rx, cy - ry, rx * 2, ry * 2], 3.4);

/* ---------- the cast ---------- */

// The envelope: the one red-orange thing. (cx, cy) is its middle.
export function envelope(cx, cy, w = 30, rot = 0, { stamp = false } = {}) {
  const hgt = w * 0.66;
  const x = cx - w / 2;
  const y = cy - hgt / 2;
  return `<g transform="rotate(${n(rot)} ${n(cx)} ${n(cy)})">${rect('sb-hot', x, y, w, hgt, 1.5)}${path('sb-lite sb-thin', `M${n(x + 2)} ${n(y + 2)}L${n(cx)} ${n(cy + 1)}L${n(x + w - 2)} ${n(y + 2)}`)}${
    stamp ? circle('sb-lite', cx + w * 0.12, cy + hgt * 0.08, hgt * 0.34) + line('sb-lite sb-thin', cx - w * 0.1, cy + hgt * 0.32, cx + w * 0.34, cy - hgt * 0.18) : ''
  }</g>`;
}

// The agent: a small white robot on wheels. by is the floor under it. arm: where its right hand is.
function robot(cx, by, { hand = [cx + 26, by - 16], other = [cx - 25, by - 12] } = {}) {
  return [
    shadow(cx + 6, by, 26),
    line('sb-line sb-bold', cx - 17, by - 24, other[0], other[1]),
    circle('sb-fill', other[0], other[1], 3.6),
    circle('sb-ink', cx - 10, by - 5, 5),
    circle('sb-ink', cx + 10, by - 5, 5),
    rect('sb-fill', cx - 19, by - 44, 38, 35, 7),
    hatchRect(cx + 9, by - 42, 8, 31, 3.4),
    rect('sb-tint', cx - 13, by - 38, 26, 16, 3.5),
    circle('sb-ink', cx - 5, by - 30, 2),
    circle('sb-ink', cx + 5, by - 30, 2),
    line('sb-line sb-thin', cx, by - 44, cx, by - 51),
    circle('sb-fill', cx, by - 53, 2.6),
    line('sb-line sb-bold', cx + 17, by - 24, hand[0], hand[1]),
    circle('sb-fill', hand[0], hand[1], 3.6),
  ].join('');
}

// The guard: tall, deep teal uniform, peaked cap. Hands are given as points.
function guard(cx, by, { left = [cx - 22, by - 44], right = [cx + 22, by - 44], look = 0 } = {}) {
  return [
    shadow(cx + 8, by, 26),
    rect('sb-solid', cx - 11, by - 34, 9, 34),
    rect('sb-solid', cx + 2, by - 34, 9, 34),
    line('sb-line sb-bold', cx - 13, by - 68, left[0], left[1]),
    circle('sb-fill', left[0], left[1], 4),
    poly('sb-solid', [[cx - 15, by - 34], [cx + 15, by - 34], [cx + 13, by - 72], [cx - 13, by - 72]]),
    line('sb-lite sb-thin', cx, by - 70, cx, by - 36),
    circle('sb-fill', cx + look, by - 84, 11),
    circle('sb-ink', cx - 4 + look * 1.4, by - 84, 1.6),
    circle('sb-ink', cx + 4 + look * 1.4, by - 84, 1.6),
    rect('sb-solid', cx - 11 + look * 0.5, by - 101, 22, 10, 2),
    line('sb-line sb-bold', cx - 13 + look, by - 92, cx + 16 + look * 1.6, by - 92),
    line('sb-line sb-bold', cx + 13, by - 68, right[0], right[1]),
    circle('sb-fill', right[0], right[1], 4),
  ].join('');
}

// The person at the front desk, seen from the waist up behind the counter.
function person(cx, top, { hand = [cx + 40, top + 52] } = {}) {
  return [
    path('sb-mid', `M${n(cx - 30)} ${n(top + 96)}C${n(cx - 30)} ${n(top + 50)} ${n(cx - 22)} ${n(top + 38)} ${n(cx)} ${n(top + 38)}C${n(cx + 22)} ${n(top + 38)} ${n(cx + 30)} ${n(top + 50)} ${n(cx + 30)} ${n(top + 96)}Z`),
    path('sb-line sb-thin', `M${n(cx - 9)} ${n(top + 40)}Q${n(cx)} ${n(top + 50)} ${n(cx + 9)} ${n(top + 40)}`),
    circle('sb-fill', cx, top + 22, 15),
    path('sb-ink', `M${n(cx - 15)} ${n(top + 20)}C${n(cx - 15)} ${n(top + 2)} ${n(cx + 15)} ${n(top + 2)} ${n(cx + 15)} ${n(top + 20)}C${n(cx + 8)} ${n(top + 12)} ${n(cx - 8)} ${n(top + 12)} ${n(cx - 15)} ${n(top + 20)}Z`),
    circle('sb-ink', cx - 5, top + 24, 1.6),
    circle('sb-ink', cx + 5, top + 24, 1.6),
    line('sb-line sb-bold', cx + 22, top + 56, hand[0], hand[1]),
    circle('sb-fill', hand[0], hand[1], 4.2),
  ].join('');
}

// A cutaway room: pale teal back wall, thick side walls, a floor. Returns the drawing; the inside
// runs from x + 14 to x + w - 14.
function room(x, y, w, hgt, { hatchAt = null, chute = false } = {}) {
  const floor = y + hgt - 16;
  const out = [
    rect('sb-tint', x, y, w, hgt),
    rect('sb-fill', x, floor, w, 16),
    rect('sb-mid', x, y, 14, hgt),
    hatchRect(x, y, 14, hgt, 4.2),
    rect('sb-mid', x + w - 14, y, 14, hgt),
    hatchRect(x + w - 14, y, 14, hgt, 4.2),
    rect('sb-mid', x, y, w, 10),
    line('sb-line sb-thin', x + 14, floor, x + w - 14, floor),
  ];
  if (hatchAt) {
    const [hx, hy, hw = 34, hh = 26] = hatchAt;
    out.push(rect('sb-solid', hx - 4, hy - 4, hw + 8, hh + 8, 2), rect('sb-ink', hx, hy, hw, hh, 1));
    if (chute) out.push(path('sb-line sb-thin', `M${n(hx + hw)} ${n(hy + 4)}L${n(x + w)} ${n(hy + 4)}M${n(hx + hw)} ${n(hy + hh - 4)}L${n(x + w)} ${n(hy + hh - 4)}`));
  }
  return out.join('');
}

// A thick wall, cut through.
const wall = (x, y, w, hgt) => rect('sb-mid', x, y, w, hgt) + hatchRect(x, y, w, hgt, 4.2);

// The chute through a wall, from (x1, y1) to (x2, y2): a tube drawn as two lines and a dark mouth.
function chute(x1, y1, x2, y2, r = 12) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const ox = -Math.sin(a) * r;
  const oy = Math.cos(a) * r;
  return poly('sb-fill', [[x1 + ox, y1 + oy], [x2 + ox, y2 + oy], [x2 - ox, y2 - oy], [x1 - ox, y1 - oy]]) + ellipse('sb-ink', x2, y2, 4, r);
}

// A booth for the guard: a back panel, a roof and a counter.
function booth(x, by, w = 120, hgt = 150) {
  return [rect('sb-tint', x, by - hgt, w, hgt), poly('sb-solid', [[x - 10, by - hgt], [x + w + 10, by - hgt], [x + w, by - hgt - 18], [x, by - hgt - 18]]), line('sb-line', x, by, x + w, by)].join('');
}

// An open book: two pages, ruled lines, a deep teal cover just showing. lit: the index of the line
// under a finger or being written, drawn heavier.
function book(cx, cy, w, { lines = 6, lit = -1, cover = 'sb-solid', icon = -1 } = {}) {
  const hgt = w * 0.42;
  const half = w / 2;
  const out = [
    poly(cover, [[cx - half - 6, cy - hgt / 2 + 6], [cx, cy - hgt / 2 + 12], [cx + half + 6, cy - hgt / 2 + 6], [cx + half + 6, cy + hgt / 2 + 6], [cx, cy + hgt / 2 + 12], [cx - half - 6, cy + hgt / 2 + 6]]),
    poly('sb-fill', [[cx - half, cy - hgt / 2], [cx, cy - hgt / 2 + 6], [cx, cy + hgt / 2 + 6], [cx - half, cy + hgt / 2]]),
    poly('sb-fill', [[cx, cy - hgt / 2 + 6], [cx + half, cy - hgt / 2], [cx + half, cy + hgt / 2], [cx, cy + hgt / 2 + 6]]),
  ];
  const gap = (hgt - 14) / lines;
  const rows = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < lines; i++) {
      const t = 7 + gap * (i + 0.5);
      const x1 = side ? cx + 7 : cx - half + 7;
      const x2 = side ? cx + half - 7 : cx - 7;
      const tilt = side ? -6 : 6;
      const y1 = cy - hgt / 2 + t + (side ? 6 : 0);
      const k = side * lines + i;
      rows.push([x1, y1, x2, y1 + (side ? tilt : tilt) * ((x2 - x1) / half), k]);
    }
  }
  for (const [x1, y1, x2, y2, k] of rows) {
    if (k === icon) out.push(envelope(x1 + 8, y1 + (y2 - y1) * 0.08, 16, Math.atan2(y2 - y1, x2 - x1) * 57.3), line(k === lit ? 'sb-line' : 'sb-line sb-thin', x1 + 19, y1 + (y2 - y1) * 0.18, x2, y2));
    else out.push(line(k === lit ? 'sb-line sb-bold' : 'sb-line sb-thin', x1, y1, x2, y2));
  }
  return { svg: out.join(''), rows };
}

// A pen writing at (x, y), leaning right.
const pen = (x, y) => poly('sb-solid', [[x, y], [x + 4, y - 9], [x + 40, y - 58], [x + 47, y - 53], [x + 10, y - 5]]) + poly('sb-fill', [[x, y], [x + 4, y - 9], [x + 10, y - 5]]);

// The large real key.
function key(cx, cy, rot = 0) {
  return `<g transform="rotate(${n(rot)} ${n(cx)} ${n(cy)})">${circle('sb-fill', cx - 14, cy, 9)}${circle('sb-tint', cx - 14, cy, 3.5)}${rect('sb-fill', cx - 5, cy - 3, 28, 6, 1)}${rect('sb-fill', cx + 14, cy + 3, 4, 7)}${rect('sb-fill', cx + 20, cy + 3, 3, 5)}</g>`;
}

// A blank card, held or lying flat.
const card = (x, y, w = 30, hgt = 20) => rect('sb-fill', x, y, w, hgt, 1.5);

// The helper that catches an attempt: a small round drone with a clipboard.
function drone(cx, cy, r = 20, hand = [cx - r - 8, cy + 4]) {
  const k = r / 13;
  return [
    line('sb-line sb-thin', cx, cy - r, cx, cy - r - 8),
    ellipse('sb-fill', cx, cy - r - 9, 24 * k, 4),
    line('sb-line sb-bold', cx - r * 0.8, cy + r * 0.3, hand[0], hand[1]),
    circle('sb-fill', hand[0], hand[1], 3.6),
    circle('sb-fill', cx, cy, r),
    hatch(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"/>`, [cx + r * 0.2, cy - r, r, r * 2], 3.4),
    rect('sb-tint', cx - 9 * k, cy - 6 * k, 18 * k, 10 * k, 2.5),
    circle('sb-ink', cx - 3.5 * k, cy - 1 * k, 1.8),
    circle('sb-ink', cx + 3.5 * k, cy - 1 * k, 1.8),
    rect('sb-fill', cx + r * 0.4, cy + r * 0.5, 22, 28, 1.5),
    rect('sb-solid', cx + r * 0.4 + 7, cy + r * 0.5 - 3, 8, 5, 1),
    line('sb-line sb-thin', cx + r * 0.4 + 4, cy + r * 0.5 + 10, cx + r * 0.4 + 18, cy + r * 0.5 + 10),
    line('sb-line sb-thin', cx + r * 0.4 + 4, cy + r * 0.5 + 16, cx + r * 0.4 + 18, cy + r * 0.5 + 16),
    line('sb-line sb-thin', cx + r * 0.4 + 4, cy + r * 0.5 + 22, cx + r * 0.4 + 12, cy + r * 0.5 + 22),
  ].join('');
}

// A desk with a computer.
function computer(x, by) {
  return [
    rect('sb-fill', x, by - 52, 96, 8),
    line('sb-line', x + 8, by - 44, x + 8, by),
    line('sb-line', x + 88, by - 44, x + 88, by),
    rect('sb-fill', x + 26, by - 92, 50, 34, 3),
    rect('sb-tint', x + 31, by - 87, 40, 24, 1.5),
    line('sb-line sb-bold', x + 51, by - 58, x + 51, by - 52),
  ].join('');
}

// A gate in the outer wall: posts and bars, shut or swung open.
function gate(x, by, open) {
  const top = by - 86;
  const out = [rect('sb-solid', x - 6, top - 6, 12, 92), rect('sb-solid', x + 52, top - 6, 12, 92)];
  if (open) out.push(poly('sb-fill', [[x + 6, top + 4], [x + 22, top + 16], [x + 22, by - 2], [x + 6, by - 10]]), line('sb-line sb-thin', x + 14, top + 10, x + 14, by - 6));
  else for (let i = 0; i < 6; i++) out.push(line('sb-line sb-bold', x + 12 + i * 8, top + 4, x + 12 + i * 8, by - 4));
  if (!open) out.push(line('sb-line', x + 6, top + 24, x + 52, top + 24), line('sb-line', x + 6, by - 24, x + 52, by - 24));
  return out.join('');
}

// Small curved marks either side of a head: a shake of the head.
const shake = (cx, cy) => path('sb-line sb-thin', `M${n(cx - 20)} ${n(cy - 8)}Q${n(cx - 26)} ${n(cy)} ${n(cx - 20)} ${n(cy + 8)}M${n(cx + 20)} ${n(cy - 8)}Q${n(cx + 26)} ${n(cy)} ${n(cx + 20)} ${n(cy + 8)}M${n(cx - 27)} ${n(cy - 12)}Q${n(cx - 35)} ${n(cy)} ${n(cx - 27)} ${n(cy + 12)}M${n(cx + 27)} ${n(cy - 12)}Q${n(cx + 35)} ${n(cy)} ${n(cx + 27)} ${n(cy + 12)}`);

const ground = (y) => line('sb-line', 0, y, 400, y);

/* ---------- the ten panels ---------- */

const SCENES = {
  // 1: the robot holds up the envelope that came out of its computer.
  wants: () =>
    room(24, 26, 352, 250, { hatchAt: [300, 96] }) +
    computer(62, 260) +
    path('sb-line sb-thin', 'M128 160l-5-10M140 158l3-11M150 164l9-7') +
    robot(226, 260, { hand: [252, 168], other: [202, 246] }) +
    envelope(258, 158, 34, -12) +
    path('sb-line sb-thin sb-dash', 'M282 150Q300 128 296 112'),

  // 2: solid walls everywhere; the only opening is the hatch in the back wall.
  'no-road': () =>
    room(24, 26, 352, 250, { hatchAt: [262, 92, 40, 30], chute: true }) +
    robot(96, 260, { hand: [62, 150], other: [118, 232] }) +
    envelope(56, 142, 30, -78) +
    path('sb-line sb-thin', 'M44 112l-6-6M44 176l-6 6M30 142h-6') +
    `<circle class="sb-line sb-thin sb-dash" cx="282" cy="107" r="34"/>`,

  // 3: at the hatch, the helper catches the envelope and clips on a tag.
  caught: () =>
    room(24, 26, 352, 250, { hatchAt: [270, 70, 76, 58] }) +
    robot(118, 260, { hand: [170, 178], other: [94, 238] }) +
    path('sb-line sb-thin sb-dash', 'M150 196Q176 196 194 184') +
    envelope(214, 164, 36, -8) +
    line('sb-line sb-thin', 226, 172, 236, 190) +
    rect('sb-fill', 230, 190, 18, 12, 1.5) +
    drone(282, 168, 22, [236, 158]),

  // 4: through the wall, down the chute, to the guard at the booth outside.
  asked: () =>
    room(14, 26, 176, 250, { hatchAt: [134, 92, 34, 28] }) +
    wall(190, 26, 34, 250) +
    booth(262, 260, 124, 160) +
    chute(168, 108, 250, 180) +
    envelope(262, 190, 30, 38) +
    guard(330, 260, { left: [284, 196], right: [350, 214], look: -3 }) +
    ground(260),

  // 5: the guard holds the envelope and runs a finger down the open rulebook.
  rulebook: () => {
    const b = book(262, 176, 196, { lines: 6, lit: 8 });
    const [x1, y1, x2, y2] = b.rows.find((r) => r[4] === 8);
    const fx = x1 + (x2 - x1) * 0.38;
    const fy = y1 + (y2 - y1) * 0.38;
    return booth(34, 262, 340, 214) + rect('sb-fill', 34, 214, 340, 48) + hatchRect(34, 248, 340, 14, 4.2) + guard(96, 262, { left: [70, 128], right: [fx, fy + 2], look: 4 }) + envelope(66, 118, 30, -16) + b.svg;
  },

  // 6: refused. The envelope goes back down the chute, stamped; the gate behind stays shut.
  refused: () =>
    room(14, 26, 160, 250, { hatchAt: [118, 92, 34, 28] }) +
    wall(174, 26, 34, 250) +
    booth(240, 260, 96, 160) +
    chute(152, 108, 236, 176) +
    envelope(196, 144, 32, 40, { stamp: true }) +
    path('sb-line sb-thin sb-dash', 'M232 186Q214 176 210 160') +
    robot(78, 260, { hand: [104, 222], other: [54, 222] }) +
    guard(292, 260, { left: [262, 214], right: [318, 214] }) +
    shake(292, 176) +
    gate(348, 260, false) +
    ground(260),

  // 7: the refusal is written down in the logbook, away from the room.
  logged: () => {
    const b = book(214, 186, 250, { lines: 6, icon: 11, lit: 11 });
    const [, , x2, y2] = b.rows.find((r) => r[4] === 11);
    return rect('sb-tint', 22, 52, 66, 86) + poly('sb-solid', [[16, 52], [94, 52], [88, 40], [22, 40]]) + rect('sb-fill', 0, 230, 400, 70) + hatchRect(0, 284, 400, 16, 4.2) + line('sb-line', 0, 230, 400, 230) + b.svg + pen(x2 - 6, y2 + 2);
  },

  // 8: a person at the front desk, stamp raised over a drafted rule; the envelope waits.
  person: () =>
    rect('sb-tint', 0, 0, 400, 300) +
    person(150, 70, { hand: [226, 140] }) +
    rect('sb-fill', 40, 176, 330, 22) +
    rect('sb-mid', 48, 198, 314, 80) +
    hatchRect(48, 198, 314, 80, 6) +
    card(210, 182, 50, 12) +
    rect('sb-solid', 214, 124, 22, 12, 2) +
    rect('sb-fill', 220, 112, 10, 12, 4) +
    envelope(312, 184, 34, -6),

  // 9: allowed. The gate is open, the envelope goes up the road with the real key; inside, a blank card.
  allowed: () =>
    room(14, 26, 120, 250, { hatchAt: [86, 92, 30, 26] }) +
    robot(64, 260, { hand: [88, 212], other: [40, 228] }) +
    card(82, 196, 22, 15) +
    wall(134, 26, 28, 250) +
    guard(202, 260, { left: [180, 214], right: [236, 166], look: 4 }) +
    gate(252, 260, true) +
    poly('sb-tint', [[264, 260], [310, 260], [372, 112], [362, 112]]) +
    line('sb-line sb-thin', 264, 260, 362, 112) +
    line('sb-line sb-thin', 310, 260, 372, 112) +
    rect('sb-fill', 346, 70, 44, 42) +
    poly('sb-solid', [[340, 70], [396, 70], [368, 50]]) +
    rect('sb-ink', 362, 92, 10, 20) +
    path('sb-line sb-thin sb-dash', 'M268 236Q284 222 296 206') +
    envelope(312, 190, 30, -30) +
    line('sb-line sb-thin', 322, 180, 330, 168) +
    key(340, 160, -30) +
    ground(260),

  // 10: allowed is written down too; a ribbon ties the new line to the rule that allowed it.
  'allowed-logged': () => {
    const lb = book(148, 192, 220, { lines: 6, icon: 11, lit: 11 });
    const rb = book(320, 200, 112, { lines: 4, lit: 5 });
    const [, , x2, y2] = lb.rows.find((r) => r[4] === 11);
    const [rx1, ry1] = rb.rows.find((r) => r[4] === 5);
    return (
      rect('sb-fill', 0, 236, 400, 64) +
      hatchRect(0, 284, 400, 16, 4.2) +
      line('sb-line', 0, 236, 400, 236) +
      lb.svg +
      rb.svg +
      path('sb-ribbon', `M${n(x2 - 2)} ${n(y2)}C${n(x2 + 20)} ${n(y2 + 40)} ${n(rx1 - 40)} ${n(ry1 + 40)} ${n(rx1 + 4)} ${n(ry1)}`) +
      pen(x2 - 40, y2 + 6)
    );
  },
};

// A picture name ends in the moment it shows: journey-05-rulebook draws "rulebook". A name with no
// drawing of its own gets the plan icon of where the envelope is, large, with the envelope on it.
export function standIn(picture, at) {
  const key = String(picture || '').replace(/^[a-z]+-\d{2}-/, '');
  const inside = SCENES[key] ? SCENES[key]() : `<g transform="translate(104 70) scale(4)">${placeIcon(at)}</g>${envelope(200, 70, 40)}`;
  return `<svg class="sb-svg" viewBox="0 0 400 300" aria-hidden="true" focusable="false">${inside}</svg>`;
}

/* ---------- the plan strip ---------- */

// Each place on the plan as a small icon, inside <svg viewBox="0 0 48 32">.
const ICONS = {
  room: () => rect('sb-tint', 6, 4, 34, 25) + rect('sb-line', 6, 4, 34, 25) + rect('sb-ink', 36, 12, 6, 8, 1) + circle('sb-fill', 19, 20, 5),
  hatch: () => rect('sb-mid', 18, 2, 12, 29) + rect('sb-solid', 4, 10, 20, 14, 1.5) + rect('sb-ink', 7, 13, 14, 8, 1) + line('sb-line sb-thin', 30, 13, 44, 13) + line('sb-line sb-thin', 30, 21, 44, 21),
  guard: () => rect('sb-solid', 18, 5, 12, 4, 1) + line('sb-line', 16, 9, 33, 9) + circle('sb-fill', 24, 13, 4.5) + poly('sb-solid', [[17, 30], [31, 30], [30, 18], [18, 18]]),
  outside: () => poly('sb-tint', [[8, 30], [24, 30], [34, 9], [31, 9]]) + line('sb-line sb-thin', 8, 30, 31, 9) + line('sb-line sb-thin', 24, 30, 34, 9) + rect('sb-fill', 33, 4, 11, 9) + poly('sb-solid', [[32, 4], [45, 4], [38.5, 0.5]]),
  logbook: () => poly('sb-fill', [[5, 7], [24, 10], [24, 28], [5, 25]]) + poly('sb-fill', [[24, 10], [43, 7], [43, 25], [24, 28]]) + line('sb-line sb-thin', 9, 13, 20, 15) + line('sb-line sb-thin', 9, 18, 20, 20) + line('sb-line sb-thin', 28, 15, 39, 13) + line('sb-line sb-thin', 28, 20, 39, 18),
  desk: () => circle('sb-fill', 24, 9, 5) + path('sb-mid', 'M15 21C15 15 19 14 24 14C29 14 33 15 33 21Z') + rect('sb-fill', 4, 20, 40, 5) + rect('sb-mid', 7, 25, 34, 6),
};

export function placeIcon(id) {
  return (ICONS[id] || (() => rect('sb-tint', 8, 6, 32, 22, 2) + rect('sb-line', 8, 6, 32, 22, 2)))();
}

// The envelope as a marker over the plan, inside <svg viewBox="0 0 26 18">.
export const envelopeMark = () => `<svg class="sb-env" viewBox="0 0 26 18" aria-hidden="true" focusable="false">${envelope(13, 9, 22)}</svg>`;
