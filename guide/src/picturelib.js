// The mnemonic picture library: every linking picture, drawn in code in one shared ink style.
//
// STYLE NOTES (read these before adding a thirteenth picture)
//
// Frame     Each entry of PICTURES is the inside of <svg viewBox="0 0 120 120">. Keep everything
//           inside 6..114. The subject sits on a tinted disc, <circle class="pk-disc" cx="60"
//           cy="60" r="46">, and should break out of it in one or two places (a fingertip, a sign,
//           a tail). A ground that runs on (a road, a tiled floor) is clipped to the same circle
//           with clip(name). If nothing breaks out of the disc, use PORT instead of DISC: the
//           disc then keeps a thin ring when etched, so the cropped lines have an edge to meet.
// Weights   Two only. Outline 1.8 on every filled shape and every pk-line. Detail 1.0 with
//           pk-thin (creases, seams, text lines, small parts). pk-bold (3.2) is for things that
//           are themselves a thick line: a cable, a shackle, the tick. Never scale a group:
//           scaling changes the weight. Rotate and translate only; helpers below take a size.
// Colour    No colours and no style attributes here, only pk-* classes (src/pictures.css):
//           pk-fill white, pk-tint pale teal, pk-mid mid teal, pk-solid deep teal, pk-grey,
//           pk-warm mustard, pk-pale pale mustard, pk-hotfill red-orange, pk-ink solid ink.
//           Lines: pk-line ink, pk-hot red-orange, pk-lite white (details on dark fills).
//           Two or three flat colours a picture, plus white. Red-orange is the loud one: use it
//           once, on the thing the eye should land on, or for a dashed path of movement.
// Light     From the upper left, in every picture. The lit face is the lighter fill; the face
//           turned down or right gets hatching. Things that stand or lie on a surface get a
//           small hatched ground shadow, a little to the right.
// Hatching  Never a pattern or a gradient. Call hatch(polygon) to get parallel 45 degree strokes
//           clipped to a shape (class pk-hatch). They share one phase, so two hatched shapes
//           side by side line up.
// Detail    About three levels: silhouette, two to five inner shapes, then a handful of thin
//           marks (a crease, a seam, a screw). If a mark cannot be seen at 120 px, leave it out.
//           Each picture must show the word and the link to its part, and may be a little odd.
// Hands     Use openHand(): a palm, four fingers and a thumb with joint creases. Do not draw
//           a mitten. pointer() is the pointing hand. cuff() ends an arm.
// Props     A thing that appears in two pictures is drawn once: plug(), chipTop(), key(),
//           crate(). Reuse them so that "a plug" always looks like the same plug.
// Etching   The same fragments are drawn in one colour with no fills on the hero plates. Fills
//           hide what is behind them; an etched drawing has no fills, so keep overlaps few, end
//           a line where it goes behind something, and do not let a part run under another
//           (the chip's legs stop at its body). pk-bare shapes, the disc and the hatching are
//           not etched at all, so a difference that matters (a lamp that is lit) needs a line.
//           Look at dev/pictures.html?zoom&etch before calling a picture done.
// Ids       Only clipPath ids, named pk-clip-<picture>, so that a fragment is self-contained.

/* ---------- small geometry kit ---------- */

const n = (v) => String(Math.round(v * 10) / 10);
const P = (x, y) => `${n(x)} ${n(y)}`;
const rad = (deg) => (deg * Math.PI) / 180;
const path = (cls, d, attrs = '') => `<path class="${cls}" d="${d}"${attrs ? ' ' + attrs : ''}/>`;
const line = (pts) => pts.map((p) => P(p[0], p[1])).join('L');
const poly = (pts) => `M${line(pts)}Z`;
const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const oval = (cx, cy, rx, ry = rx, k = 28) =>
  Array.from({ length: k }, (_, i) => [cx + rx * Math.cos((i / k) * 2 * Math.PI), cy + ry * Math.sin((i / k) * 2 * Math.PI)]);
const arc = (cx, cy, r, a0, a1, k = 10) =>
  Array.from({ length: k + 1 }, (_, i) => {
    const a = rad(a0 + ((a1 - a0) * i) / k);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

const DISC = '<circle class="pk-disc" cx="60" cy="60" r="46"/>';
const PORT = '<circle class="pk-disc pk-port" cx="60" cy="60" r="46"/>';
const clip = (name) => `<clipPath id="pk-clip-${name}"><circle cx="60" cy="60" r="46"/></clipPath>`;

// Shading: parallel strokes clipped to a polygon. deg is the stroke direction (-45 is "/").
function hatch(pts, gap = 2.6, deg = -45) {
  const a = rad(deg);
  const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
  const across = pts.map(([x, y]) => x * nx + y * ny);
  const lo = Math.min(...across), hi = Math.max(...across);
  let d = '';
  for (let c = Math.ceil(lo / gap) * gap; c < hi; c += gap) {
    const hits = [];
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const a1 = across[i] - c, a2 = across[j] - c;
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
const ground = (cx, cy, rx, ry = 2.6) => hatch(oval(cx, cy, rx, ry), 2.2);

// Points along a chain of cubic curves: [p0, c1, c2, p1, c1, c2, p2, ...].
function sample(pts, k = 12) {
  const out = [];
  for (let i = 0; i + 3 < pts.length; i += 3) {
    const [a, b, c, e] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
    for (let j = i ? 1 : 0; j <= k; j++) {
      const t = j / k, m = 1 - t;
      out.push([
        m * m * m * a[0] + 3 * m * m * t * b[0] + 3 * m * t * t * c[0] + t * t * t * e[0],
        m * m * m * a[1] + 3 * m * m * t * b[1] + 3 * m * t * t * c[1] + t * t * t * e[1],
      ]);
    }
  }
  return out;
}
// A band of changing width along a centre line. L is the left side of travel (on screen).
function ribbon(c, width) {
  const L = [], R = [];
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    const w = width(i / (c.length - 1)) / 2;
    L.push([p[0] - (dy / m) * w, p[1] + (dx / m) * w]);
    R.push([p[0] + (dy / m) * w, p[1] - (dx / m) * w]);
  });
  return { L, R };
}

/* ---------- shared parts ---------- */

// An open hand seen flat, fingers up, wrist at y = 36 * s, thumb on the left (flip: on the right).
// spread fans the fingers; thumb is the thumb's angle from upright.
function openHand({ s = 1, spread = 1, thumb = -55, flip = false, palm = true } = {}) {
  const k = flip ? -1 : 1, sw = flip ? 1 : 0;
  const pt = (x, y) => P(x * s * k, y * s);
  const R = (v) => n(v * s);
  // little, ring, middle, index: base x, base y, angle, length, width
  const digits = [[13.9, 2.6, 9, 22, 7.4], [5.2, -0.6, 3.5, 29, 8.4], [-4.2, -1.6, -1.5, 32, 8.8], [-13.7, 0.4, -6.5, 28, 8.6]];
  let d = `M${pt(10.5, 36)}C${pt(14, 30)} ${pt(20.5, 18)} `;
  let creases = '';
  let prev = null;
  for (const [bx, by, a0, len, w] of digits) {
    const a = rad(a0 * spread);
    const dx = Math.sin(a), dy = -Math.cos(a), nx = Math.cos(a), ny = Math.sin(a);
    const rt = w * 0.42;
    const tx = bx + dx * (len - rt), ty = by + dy * (len - rt);
    const Rb = [bx + (nx * w) / 2, by + (ny * w) / 2], Lb = [bx - (nx * w) / 2, by - (ny * w) / 2];
    d += prev ? `Q${pt((prev[0] + Rb[0]) / 2, (prev[1] + Rb[1]) / 2 + 2)} ${pt(Rb[0], Rb[1])}` : pt(Rb[0], Rb[1]);
    d += `L${pt(tx + nx * rt, ty + ny * rt)}A${R(rt)} ${R(rt)} 0 0 ${sw} ${pt(tx - nx * rt, ty - ny * rt)}L${pt(Lb[0], Lb[1])}`;
    prev = Lb;
    for (const t of [0.33, 0.63]) {
      const mx = bx + dx * len * t, my = by + dy * len * t;
      creases += `M${pt(mx - nx * w * 0.3, my - ny * w * 0.3)}L${pt(mx + nx * w * 0.3, my + ny * w * 0.3)}`;
    }
  }
  const a = rad(thumb), dx = Math.sin(a), dy = -Math.cos(a), nx = Math.cos(a), ny = Math.sin(a);
  const B = [-13, 26], len = 26, w = 10.4, rt = 4.5;
  const T = [B[0] + dx * (len - rt), B[1] + dy * (len - rt)];
  const U = [B[0] + (nx * w) / 2, B[1] + (ny * w) / 2], LB = [B[0] - (nx * w) / 2, B[1] - (ny * w) / 2];
  const TU = [T[0] + nx * rt, T[1] + ny * rt], TL = [T[0] - nx * rt, T[1] - ny * rt];
  const W = lerp(U, TU, 0.34), W2 = lerp(U, TU, 0.6), V = lerp(LB, TL, 0.4);
  d += `L${pt(-18.4, 9)}Q${pt(W[0], W[1])} ${pt(W2[0], W2[1])}L${pt(TU[0], TU[1])}A${R(rt)} ${R(rt)} 0 0 ${sw} ${pt(TL[0], TL[1])}`;
  d += `L${pt(V[0], V[1])}C${pt(LB[0] + 1.5, LB[1] + 2)} ${pt(-12.5, 31)} ${pt(-11.5, 36)}`;
  const mx = B[0] + dx * len * 0.6, my = B[1] + dy * len * 0.6;
  creases += `M${pt(mx - nx * 3, my - ny * 3)}L${pt(mx + nx * 3, my + ny * 3)}`;
  // the lines of the palm
  if (palm) {
    creases += `M${pt(-15.5, 16.5)}C${pt(-7.5, 15.5)} ${pt(-3.5, 24)} ${pt(-6, 34)}`;
    creases += `M${pt(17, 11)}C${pt(10, 7.2)} ${pt(1, 7)} ${pt(-7.5, 4)}`;
    creases += `M${pt(-14.5, 12.5)}C${pt(-6, 11.5)} ${pt(4, 14.5)} ${pt(11.5, 20.5)}`;
  }
  return path('pk-fill', d) + path('pk-line pk-thin', creases);
}
// A shirt cuff and a sleeve end below an openHand of the same size.
function cuff(s, len = 14) {
  const q = (v) => n(v * s);
  return (
    path('pk-solid', `M${q(-15.5)} ${q(42)}H${q(15.5)}L${q(17)} ${q(42 + len)}H${q(-17)}Z`) +
    `<rect class="pk-fill" x="${q(-14)}" y="${q(34)}" width="${q(28)}" height="${q(9)}" rx="1.5"/>` +
    `<circle class="pk-ink" cx="${q(8.5)}" cy="${q(38.5)}" r="1.1"/>`
  );
}

// Resize hand-written path data (M L C H V Z only, no arcs) without touching the line weight.
const sized = (d, s) => d.replace(/-?\d*\.?\d+/g, (v) => n(parseFloat(v) * s));

// A pointing hand, index tip at 0,0 pointing left, cuff to the right.
function pointer(s = 1) {
  const p = (cls, d) => path(cls, sized(d, s));
  return (
    p('pk-solid', 'M52 -12.5L64 -14V25L52 23Z') +
    p('pk-fill', 'M45 -12H52V21.5H45Z') +
    p('pk-fill', 'M46 -9C40 -10 34 -9.5 29 -8C24 -6.5 18 -5 12 -4.6L4 -4C0.5 -3.8 -1.5 -2 -1.5 0C-1.5 2.4 0.5 3.8 4 3.8L16 4.4C13.4 5.4 13.4 10.2 16.6 10.8C14.6 11.8 14.8 16.2 18 16.8C16.4 17.8 17 21.8 20.6 22.2C28 23.2 38 21.5 46 18') +
    p('pk-fill', 'M37 -1.5C31 -2.5 25 -0.5 20.5 2.6C17.6 4.6 18.8 9.2 22.6 8.6C27 7.9 31 6.5 35 7') +
    p('pk-line pk-thin', 'M16.6 10.8L23.5 10.3M18 16.8L25 16.3M11 -4.4L11.6 -1.2M0.4 -2.4C1.6 -3.2 3.2 -3.2 4.4 -2.6')
  );
}

// A key, bow at 0,0, shaft and teeth pointing up; len is from the middle of the bow to the tip.
function key(len) {
  return (
    path('pk-warm', `M-1.9 -5.5V${n(-len)}H8.4V${n(-len + 4.4)}H1.9V${n(-len + 8.2)}H6.4V${n(-len + 12.4)}H1.9V-5.5Z`) +
    path('pk-warm', 'M0 -6.8A6.8 6.8 0 1 0 0.1 -6.8ZM0 -2.9A2.9 2.9 0 1 1 -0.1 -2.9Z', 'fill-rule="evenodd"')
  );
}

// A two-pin plug, pins up, centred on the body. Used wherever "a plug" appears.
function plug(s = 1) {
  const q = (v) => n(v * s);
  const pin = (x) => `<rect class="pk-fill" x="${q(x)}" y="${q(-20)}" width="${q(3.8)}" height="${q(13)}" rx="1"/>`;
  return (
    pin(-7.2) + pin(3.4) +
    path('pk-warm', `M${q(-9)} ${q(-8)}H${q(9)}Q${q(11.5)} ${q(-8)} ${q(11.5)} ${q(-5.5)}V${q(3)}Q${q(11.5)} ${q(10.5)} ${q(4.5)} ${q(12.5)}H${q(-4.5)}Q${q(-11.5)} ${q(10.5)} ${q(-11.5)} ${q(3)}V${q(-5.5)}Q${q(-11.5)} ${q(-8)} ${q(-9)} ${q(-8)}Z`) +
    hatch([[5.5, -7], [10.6, -6], [10.6, 3], [8.6, 8.6], [4.4, 11.6], [3, 11.6]].map(([x, y]) => [x * s, y * s]), 2.2) +
    path('pk-line pk-thin', `M${q(-5.5)} ${q(-1)}H${q(3)}M${q(-5.5)} ${q(2.4)}H${q(3)}M${q(-5.5)} ${q(5.8)}H${q(2)}`) +
    `<rect class="pk-solid" x="${q(-3.6)}" y="${q(12.5)}" width="${q(7.2)}" height="${q(5.5)}" rx="1.2"/>`
  );
}

// A square chip seen from above: dark body, mustard legs on four sides.
function chipTop(s = 1) {
  const q = (v) => n(v * s);
  let legs = '';
  for (const t of [-5, 0, 5]) {
    for (const side of [-12.6, 8.8]) {
      legs += `<rect class="pk-warm pk-thin" x="${q(t - 1.3)}" y="${q(side)}" width="${q(2.6)}" height="${q(3.8)}" rx=".6"/>`;
      legs += `<rect class="pk-warm pk-thin" x="${q(side)}" y="${q(t - 1.3)}" width="${q(3.8)}" height="${q(2.6)}" rx=".6"/>`;
    }
  }
  return (
    legs +
    `<rect class="pk-solid" x="${q(-9)}" y="${q(-9)}" width="${q(18)}" height="${q(18)}" rx="1.6"/>` +
    `<rect class="pk-lite pk-thin" x="${q(-5)}" y="${q(-5)}" width="${q(10)}" height="${q(10)}" rx=".8"/>` +
    `<circle class="pk-fill pk-bare" cx="${q(-6.6)}" cy="${q(-6.6)}" r="1"/>`
  );
}

// A cardboard box seen from a corner, edge e, with a numeral inked on its lit face.
function crate(e, digit, thin = false) {
  const a = e * 0.866, hh = e / 2;
  const A = [0, -e], B = [a, -hh], C = [0, 0], D = [-a, -hh], C2 = [0, e], B2 = [a, hh], D2 = [-a, hh];
  const left = (u, v) => [D[0] + u * a, D[1] + u * hh + v * e];
  const top = (u, v) => [D[0] + (u + v) * a, D[1] + (u - v) * hh];
  const right = (v, w) => [v * a, -v * hh + w * e];
  const g = (u, v) => P(...left(u, v));
  const glyph = digit === 2
    ? `M${g(0.28, 0.38)}C${g(0.3, 0.16)} ${g(0.72, 0.16)} ${g(0.72, 0.38)}C${g(0.72, 0.56)} ${g(0.34, 0.62)} ${g(0.28, 0.82)}L${g(0.76, 0.82)}`
    : `M${g(0.34, 0.4)}L${g(0.54, 0.22)}L${g(0.54, 0.82)}M${g(0.34, 0.82)}L${g(0.74, 0.82)}`;
  return (
    path('pk-pale', poly([A, B, C, D])) +
    path('pk-warm', poly([D, C, C2, D2])) +
    path('pk-warm', poly([C, B, B2, C2])) +
    hatch([C, B, B2, C2], 2.6) +
    path('pk-fill pk-thin', poly([top(0, 0.38), top(1, 0.38), right(0.38, 0.34), right(0.62, 0.34), top(1, 0.62), top(0, 0.62)])) +
    path('pk-line pk-thin', `M${P(...top(1, 0.38))}L${P(...top(1, 0.62))}`) +
    path(thin ? 'pk-line pk-thin' : 'pk-line', glyph)
  );
}

/* ---------- OSI model ---------- */

// Please: a plug held out on an open palm.
const plugOnPalm =
  DISC +
  '<g transform="translate(67 49) rotate(42)">' + cuff(1.3) + openHand({ s: 1.3, palm: false }) +
  path('pk-line pk-thin', 'M29.5 18.5C25.5 15 21.5 13 18 12.5M-27 25.5C-23 26 -20 28.5 -18.5 32') + '</g>' +
  hatch(oval(55, 72, 15, 12), 2.4) +
  path('pk-line pk-bold', 'M45.5 84.5C42 95 53 104 63 100C71 96.8 67 87.5 60.5 90.5C54 93.5 59 106 73 106.5C82 106.8 90 103 95 97') +
  '<g transform="translate(51 66) rotate(16)">' + plug(1.08) + '</g>';

// Do: a chain link with a tick stamped on it.
const tickedLink = (() => {
  // a link seen flat: a ring w long, h tall, with bars b thick
  const flat = (x, y, w, h, b) => {
    const r = h / 2, q = r - b;
    return path('pk-fill',
      `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z` +
      `M${n(x + r)} ${n(y + b)}H${n(x + w - r)}A${n(q)} ${n(q)} 0 0 1 ${n(x + w - r)} ${n(y + h - b)}H${n(x + r)}A${n(q)} ${n(q)} 0 0 1 ${n(x + r)} ${n(y + b)}Z`,
      'fill-rule="evenodd"');
  };
  // the shaded lower right of a flat link
  const shade = (x, y, w, h, b) => {
    const r = h / 2, cx = x + w - r, cy = y + r;
    return hatch([...arc(cx, cy, r - 0.6, -35, 90, 10), [x + r, y + h - 0.6], [x + r, y + h - b + 0.6], ...arc(cx, cy, r - b + 0.6, 90, -35, 8)], 2.3, -25);
  };
  // a link seen on edge: it threads the two flat links beside it
  const edge = (x) =>
    `<rect class="pk-tint" x="${x}" y="59.5" width="27" height="9" rx="4.5"/>` +
    path('pk-line pk-thin', `M${x + 5} 64H${x + 22}`);
  const links =
    flat(3, 53, 25, 22, 6.5) + shade(3, 53, 25, 22, 6.5) +
    flat(92, 53, 25, 22, 6.5) + shade(92, 53, 25, 22, 6.5) +
    flat(33, 45, 54, 38, 10.5) + shade(33, 45, 54, 38, 10.5) +
    edge(17.5) + edge(75.5);
  return (
    DISC +
    `<g transform="rotate(-20 60 64)">${links}</g>` +
    '<g transform="rotate(-10 55 38)">' +
    '<circle class="pk-hotfill" cx="55" cy="38" r="14"/>' +
    '<circle class="pk-lite pk-thin pk-dash" cx="55" cy="38" r="10.7"/>' +
    path('pk-lite pk-bold', 'M48.3 38.5L53.5 44L62.3 32.5') +
    '</g>' +
    path('pk-hot', 'M32 24.5l4.5 4M36.5 16.5l2.5 5.5M72.5 19l-2.5 5.5')
  );
})();

// Not: a no-entry sign at a road junction, with one open road signposted.
const junctionSign =
  clip('junction-sign') + DISC +
  '<g clip-path="url(#pk-clip-junction-sign)">' +
  path('pk-solid', 'M43 116L52 76C50 64 32 55 0 50V33C34 38 52 47 60 59C68 47 86 38 120 33V50C88 55 70 64 68 76L77 116Z') +
  path('pk-lite pk-thin pk-dash', 'M60 108V82M55.5 70C47 58 29 48 4 42.5M64.5 70C73 58 91 48 116 42.5') +
  '</g>' +
  // the barrier across the closed road
  path('pk-line', 'M37 64V72.5M55 69V77.5') +
  path('pk-fill', 'M33.5 57.5L58.5 64.5V71L33.5 64Z') +
  path('pk-hotfill pk-bare', 'M38 58.8L42.5 60L38.5 65.4L34.3 64.2ZM47 61.3L51.5 62.5L47.5 68L43.3 66.8ZM56 63.8L58.5 64.5V68.5L56.5 70.5L52.3 69.3Z') +
  path('pk-line', 'M33.5 57.5L58.5 64.5V71L33.5 64Z') +
  // no entry
  '<rect class="pk-fill" x="22.3" y="46" width="3.4" height="46" rx="1"/>' +
  hatch(oval(30, 92.5, 8, 2), 2.2) +
  '<circle class="pk-hotfill" cx="24" cy="34" r="15"/>' +
  '<rect class="pk-fill pk-thin" x="14.5" y="30.8" width="19" height="6.4" rx="1.2"/>' +
  // the open road
  '<rect class="pk-fill" x="92.3" y="40" width="3.4" height="48" rx="1"/>' +
  hatch(oval(100, 88.5, 8, 2), 2.2) +
  path('pk-warm', 'M76 24H101L111.5 33.5L101 43H76Z') +
  path('pk-line', 'M82 33.5H102M97 28.5L102 33.5L97 38.5');

// Throw: a numbered box thrown in an arc and caught by a waiting hand.
const thrownBox =
  DISC +
  path('pk-hot pk-dash', 'M11 98C12.1 66.6 24.2 40.9 39.7 31.7') +
  '<g transform="translate(87 62) rotate(-15)">' + cuff(0.95, 9) + openHand({ s: 0.95, spread: 2.3, thumb: -72 }) + '</g>' +
  '<g transform="translate(17 84) rotate(12)">' + crate(10.5, 2, true) + '</g>' +
  '<g transform="translate(40 34) rotate(-16)">' + crate(17, 1) + '</g>' +
  path('pk-line pk-thin', 'M16 50l-7 6M21 58l-6 5M14 42l-6 4');

// Sausage: a string of sausages stretched between two tin cans like a phone line.
const sausageLine = (() => {
  const x0 = 32, x1 = 88, top = 45, low = 79;
  const curve = (t) => {
    const x = x0 + (x1 - x0) * t;
    const u = (x - 60) / ((x1 - x0) / 2);
    return [x, low - (low - top) * u * u];
  };
  // walk the curve by length
  const pts = Array.from({ length: 241 }, (_, i) => curve(i / 240));
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[len.length - 1];
  const at = (s) => {
    let i = 1;
    while (i < len.length - 1 && len[i] < s) i++;
    return lerp(pts[i - 1], pts[i], (s - len[i - 1]) / (len[i] - len[i - 1] || 1));
  };
  const count = 3, gap = 5.6, W = 11.2;
  const L = (total - gap * (count + 1)) / count;
  const fat = (t) => W * Math.pow(1 - Math.pow(Math.abs(2 * t - 1), 2.7), 1 / 2.4) + 0.01;
  let twists = '', links = '', knots = '';
  // the string from each can to the first knot
  twists += path('pk-line pk-thin', `M29.3 40.6L${P(...at(gap / 2))}M90.7 40.6L${P(...at(total - gap / 2))}`);
  for (let i = 0; i <= count; i++) {
    // where two links meet the skin is twisted to a point and tied
    const s = gap / 2 + i * (L + gap);
    const p = at(s), a = at(Math.max(0, s - 0.5)), b = at(Math.min(total, s + 0.5));
    const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    const ux = dx / m, uy = dy / m, nx = -uy, ny = ux;
    const fan = (dir) => path('pk-pale pk-thin', poly([p, [p[0] + ux * dir * 4.6 + nx * 3, p[1] + uy * dir * 4.6 + ny * 3], [p[0] + ux * dir * 4.6 - nx * 3, p[1] + uy * dir * 4.6 - ny * 3]]));
    if (i > 0) twists += fan(-1);
    if (i < count) twists += fan(1);
    knots += `<circle class="pk-ink" cx="${n(p[0])}" cy="${n(p[1])}" r="1.4"/>`;
  }
  for (let i = 0; i < count; i++) {
    const s0 = gap + i * (L + gap);
    const c = Array.from({ length: 25 }, (_, j) => at(s0 + (L * j) / 24));
    const body = ribbon(c, fat);
    links += path('pk-hotfill', poly([...body.L, ...body.R.slice().reverse()]));
    // light on the upper side, hatching on the lower
    const inner = ribbon(c, (t) => fat(t) * 0.3);
    links += hatch([...body.L.slice(4, 21), ...inner.L.slice(4, 21).reverse()], 2.2);
    const shine = ribbon(c, (t) => fat(t) * 0.52);
    links += path('pk-lite pk-thin', `M${line(shine.R.slice(4, 13))}`);
  }
  const out = twists + links + knots;
  // a tin can lying on its side, closed end at +x; the string leaves from the middle of that end
  const can = (deg) =>
    path('pk-fill', 'M10 -10.5H-11A3.6 10.5 0 0 0 -11 10.5H10') +
    hatch([[-12, 4.5], [10, 4.5], [10, 10], [-11, 10], [-13.4, 7]], 2.2, deg) +
    path('pk-solid', 'M4 -10.5A3.6 10.5 0 0 0 4 10.5H-6.5A3.6 10.5 0 0 1 -6.5 -10.5Z') +
    path('pk-lite pk-thin', 'M-1.2 -10A3.6 10.5 0 0 0 -1.2 10') +
    path('pk-line pk-thin', 'M7 -10.5A3.6 10.5 0 0 0 7 10.5M-9.5 -10.5A3.6 10.5 0 0 0 -9.5 10.5') +
    '<ellipse class="pk-tint" cx="10" cy="0" rx="3.6" ry="10.5"/>' +
    '<ellipse class="pk-line pk-thin" cx="10" cy="0" rx="2.2" ry="6.8"/>' +
    '<circle class="pk-ink" cx="10" cy="0" r="1.2"/>';
  const talk = path('pk-hot', 'M-16.5 -4A6 6 0 0 0 -16.5 4M-19.5 -7A10.5 10.5 0 0 0 -19.5 7');
  return (
    DISC + ground(60, 96, 28, 2.6) +
    out +
    `<g transform="translate(21 35) rotate(34)">${can(-79)}${talk}</g>` +
    `<g transform="translate(99 35) scale(-1 1) rotate(34)">${can(11)}${talk}</g>`
  );
})();

// Pizza: a pizza cut into perfectly even slices, one slice locked with a padlock.
const lockedPizza = (() => {
  const cx = 55, cy = 66, R = 40, r = 33.5;
  const at = (deg, rr, o = 0) => [cx + o * 0.7071 + rr * Math.cos(rad(deg)), cy - o * 0.7071 + rr * Math.sin(rad(deg))];
  const wedge = (a0, a1, rr, o, big) => `M${P(...at(0, 0, o))}L${P(...at(a0, rr, o))}A${rr} ${rr} 0 ${big} 1 ${P(...at(a1, rr, o))}Z`;
  const slice = (b, o, locked) => {
    let s = '';
    if (!locked) {
      const p = at(b - 3, 22.5, o);
      s += `<circle class="pk-hotfill" cx="${n(p[0])}" cy="${n(p[1])}" r="4.6"/>`;
      s += `<circle class="pk-ink" cx="${n(p[0] - 1.3)}" cy="${n(p[1] - 0.8)}" r=".7"/><circle class="pk-ink" cx="${n(p[0] + 1.2)}" cy="${n(p[1] + 1.2)}" r=".7"/>`;
    }
    const q = at(b + 9, 12, o);
    s += `<circle class="pk-solid pk-thin" cx="${n(q[0])}" cy="${n(q[1])}" r="2"/>`;
    const f = at(b + 13, 28, o), g = at(b - 14, 29.5, o);
    s += path('pk-line pk-thin', `M${P(f[0] - 1, f[1] - 1)}l2 1.6M${P(g[0] - 1, g[1] + 0.6)}l2.2 -1`);
    return s;
  };
  const out = 8;
  let s = DISC + hatch(oval(cx + 4.5, cy + 5, R, R, 40), 2.6);
  s += path('pk-warm', wedge(-22.5, -67.5, R, 0, 1));
  s += path('pk-pale pk-thin', wedge(-22.5, -67.5, r, 0, 1));
  let cuts = '';
  for (let k = 0; k < 6; k++) cuts += `M${P(cx, cy)}L${P(...at(22.5 + k * 45, R))}`;
  s += path('pk-line pk-thin', cuts);
  s += path('pk-line', wedge(-22.5, -67.5, R, 0, 1));
  for (let k = 0; k < 7; k++) s += slice(k * 45, 0, false);
  // the slice that is pulled out and locked
  s += path('pk-warm', wedge(-67.5, -22.5, R, out, 0));
  s += path('pk-pale pk-thin', wedge(-67.5, -22.5, r, out, 0));
  s += path('pk-line', wedge(-67.5, -22.5, R, out, 0));
  s += slice(-45, out, true);
  const l = at(-45, 21.5, out);
  s += `<g transform="translate(${P(l[0], l[1])}) rotate(10)">` +
    path('pk-line pk-bold', 'M-5 -4V-9.5A5 5 0 0 1 5 -9.5V-4') +
    '<rect class="pk-solid" x="-9.5" y="-5" width="19" height="14.5" rx="2.6"/>' +
    '<circle class="pk-fill pk-bare" cx="0" cy="1" r="2.1"/>' +
    path('pk-lite', 'M0 2V5.3') +
    '</g>';
  s += path('pk-hot', `M${P(l[0] + 15, l[1] - 12)}l4 -3.5M${P(l[0] + 17.5, l[1] - 4)}l5.5 -1`);
  return s;
})();

// Away: a paper plane flying away out of an app window.
const planeWindow =
  DISC +
  '<g transform="rotate(-5 43 72)">' +
  hatch([[15, 50], [81, 50], [81, 104], [15, 104]], 2.6) +
  '<rect class="pk-fill" x="10" y="45" width="66" height="54" rx="4"/>' +
  path('pk-solid', 'M10 57V49Q10 45 14 45H72Q76 45 76 49V57Z') +
  '<circle class="pk-fill pk-bare" cx="16.5" cy="51" r="1.7"/><circle class="pk-fill pk-bare" cx="22.5" cy="51" r="1.7"/><circle class="pk-fill pk-bare" cx="28.5" cy="51" r="1.7"/>' +
  path('pk-line pk-thin', 'M17 66H43M17 73H43M17 80H35') +
  '<rect class="pk-tint pk-thin" x="50" y="63" width="19" height="17" rx="1.5"/>' +
  path('pk-line pk-thin', 'M52 77L57.5 70.5L61 74.5L63.5 72L67 77') +
  '<rect class="pk-warm pk-thin" x="46" y="86" width="23" height="8.5" rx="4.2"/>' +
  path('pk-line pk-thin', 'M53 90.2H61.5M59 87.9L61.5 90.2L59 92.5') +
  '</g>' +
  path('pk-hot pk-dash', 'M71 86C90 89 106 80 99 67C93.5 57 80 60 82 69C84 77.5 98 71 90.5 44') +
  path('pk-fill', 'M110 12L69 27L86.5 33.5Z') +
  path('pk-mid', 'M110 12L86.5 33.5L89.5 43Z') +
  path('pk-tint', 'M110 12L89.5 43L96 51.5Z') +
  hatch([[110, 12], [89.5, 43], [96, 51.5]], 2.4) +
  path('pk-line pk-thin', 'M72 40l-6 4.5M78 46.5l-5 4M66 33.5l-5.5 3');

/* ---------- Linux boot chain ---------- */

// Under: a chip tucked under a lifted floor tile.
const chipUnderTile = (() => {
  const iso = (u, v, h = 0) => [60 + (u - v) * 0.866, 56 + (u + v) * 0.5 - h];
  const t = 40, dep = 10;
  const C = iso(0, 0), Rr = iso(t, 0), B = iso(t, t), Ll = iso(0, t);
  const Cd = iso(0, 0, -dep), X1 = iso(t - dep, 0, -dep), X2 = iso(0, t - dep, -dep);
  let joints = '';
  for (const k of [-t, 0, t, 2 * t]) {
    joints += `M${P(...iso(k, -3 * t))}L${P(...iso(k, 4 * t))}M${P(...iso(-3 * t, k))}L${P(...iso(4 * t, k))}`;
  }
  // the lid: the tile, swung up about its back right edge; we look at its underside
  const lift = rad(62), fv = t * Math.cos(lift), fh = t * Math.sin(lift);
  const L1 = iso(0, fv, fh), B1 = iso(t, fv, fh);
  const o = [2.3, -2.7];
  const add = (p) => [p[0] + o[0], p[1] + o[1]];
  // the chip on the floor of the hole
  const m = 15, hs = 9, z0 = -dep, z1 = -dep + 3.6;
  const top = [iso(m - hs, m - hs, z1), iso(m + hs, m - hs, z1), iso(m + hs, m + hs, z1), iso(m - hs, m + hs, z1)];
  const inner = [iso(m - 5, m - 5, z1), iso(m + 5, m - 5, z1), iso(m + 5, m + 5, z1), iso(m - 5, m + 5, z1)];
  let pins = '';
  for (const k of [-6, -2, 2, 6]) {
    pins += path('pk-warm pk-thin', poly([iso(m + k - 1.2, m + hs, z0 + 2.2), iso(m + k + 1.2, m + hs, z0 + 2.2), iso(m + k + 1.2, m + hs + 4, z0), iso(m + k - 1.2, m + hs + 4, z0)]));
    pins += path('pk-warm pk-thin', poly([iso(m + hs, m + k - 1.2, z0 + 2.2), iso(m + hs, m + k + 1.2, z0 + 2.2), iso(m + hs + 4, m + k + 1.2, z0), iso(m + hs + 4, m + k - 1.2, z0)]));
  }
  const dot = iso(m - 6.4, m - 6.4, z1);
  return (
    clip('chip-under-tile') + PORT +
    `<g clip-path="url(#pk-clip-chip-under-tile)">${path('pk-line pk-thin', joints)}</g>` +
    // the hole: two far walls and the floor
    path('pk-mid', poly([C, Rr, X1, Cd])) +
    path('pk-mid', poly([C, Ll, X2, Cd])) +
    hatch([C, Ll, X2, Cd], 2.4) +
    path('pk-solid', poly([Cd, X1, B, X2])) +
    path('pk-line', poly([C, Rr, B, Ll])) +
    // the chip
    pins +
    path('pk-tint', poly([top[3], top[2], iso(m + hs, m + hs, z0), iso(m - hs, m + hs, z0)])) +
    path('pk-mid', poly([top[1], top[2], iso(m + hs, m + hs, z0), iso(m + hs, m - hs, z0)])) +
    path('pk-fill', poly(top)) +
    path('pk-line pk-thin', poly(inner)) +
    `<circle class="pk-hotfill pk-bare" cx="${n(dot[0])}" cy="${n(dot[1] + 0.3)}" r="1.5"/>` +
    path('pk-hot', 'M60 65.5V61M54 67l-2.6 -3.4M66 67l2.6 -3.4') +
    // the lifted tile
    path('pk-fill', poly([L1, B1, add(B1), add(L1)])) +
    path('pk-tint', poly([Rr, B1, add(B1), add(Rr)])) +
    path('pk-fill', poly([C, Rr, B1, L1])) +
    hatch([C, Rr, B1, L1], 2.6)
  );
})();

// Grey: a grey menu board with three lines, and a hand choosing the first.
const menuBoard =
  DISC +
  ground(46, 106, 34, 2.6) +
  path('pk-fill', 'M20 74L13 106H17.5L25 74ZM62 74L69.5 106H74L66 74Z') +
  path('pk-line', 'M43 76V101') +
  hatch([[17, 29], [81, 29], [81, 81], [17, 81]], 2.6) +
  '<rect class="pk-grey" x="12" y="24" width="64" height="52" rx="3"/>' +
  '<rect class="pk-lite pk-thin" x="15.5" y="27.5" width="57" height="45" rx="1.5"/>' +
  '<rect class="pk-warm pk-thin" x="19" y="33.5" width="50" height="10" rx="1.5"/>' +
  path('pk-ink', 'M22.5 36L26 38.5L22.5 41Z') +
  path('pk-line', 'M29.5 38.5H52') +
  path('pk-lite', 'M22.5 52.5H56M22.5 63H47') +
  // the countdown
  path('pk-line', 'M16 9.5V13M13.5 9.5H18.5') +
  '<circle class="pk-fill" cx="16" cy="22.5" r="9.5"/>' +
  path('pk-hotfill pk-bare', 'M16 22.5V15.5A7 7 0 0 1 22 26Z') +
  path('pk-line pk-thin', 'M16 22.5V15.5M16 22.5L22 26') +
  '<circle class="pk-ink" cx="16" cy="22.5" r="1.2"/>' +
  '<g transform="translate(64 39.5) rotate(-8)">' + pointer(0.8) + '</g>';

// Kites: a kite whose strings run down to a chip, a disk and a plug.
const kiteStrings =
  DISC +
  path('pk-fill pk-thin', 'M77 32C72.5 32 71.5 26 76 25C76 19.5 84 18 86.5 22.5C90 19 96.5 21.5 95.5 26C100 26.5 100 32 95.5 32Z') +
  ground(24, 104, 13, 2.2) + ground(59, 106, 13, 2.2) + ground(95, 104, 12, 2.2) +
  path('pk-line', 'M35 57Q27 65 23.5 76M35 57Q49 64 57.5 78M35 57Q66 58.5 92 71') +
  // the tail
  path('pk-line pk-thin', 'M35 57C29 64 21 57 14 62C10 65 9 69 10.5 72') +
  path('pk-hotfill pk-thin', 'M27.5 61L23 57L22.5 64ZM27.5 61L31 65.5L32.5 58.5ZM15.5 61.5L12 57.5L10.5 64ZM15.5 61.5L18.5 66L20.5 59.5Z') +
  '<g transform="translate(42 31) rotate(15)">' +
  path('pk-fill', 'M0 -23L-16 -4L0 -4Z') +
  path('pk-warm', 'M0 -23L16 -4L0 -4Z') +
  path('pk-warm', 'M-16 -4L0 27L0 -4Z') +
  path('pk-solid', 'M16 -4L0 27L0 -4Z') +
  hatch([[16, -4], [0, 27], [0, -4]], 2.6, -60) +
  '</g>' +
  '<g transform="translate(23 88) rotate(-9)">' + chipTop(0.92) + '</g>' +
  '<g transform="translate(58.5 91) rotate(5)">' +
  '<rect class="pk-fill" x="-11" y="-13.5" width="22" height="27" rx="2.5"/>' +
  '<circle class="pk-tint" cx="0" cy="-3" r="8"/>' +
  '<circle class="pk-fill pk-thin" cx="0" cy="-3" r="2.4"/>' +
  path('pk-line', 'M6.5 9L1.5 1') +
  '<circle class="pk-solid pk-thin" cx="6.5" cy="9" r="2.2"/>' +
  path('pk-line pk-thin', 'M-8 9.5H-1') +
  '</g>' +
  '<g transform="translate(94 90) rotate(11)">' + plug(0.82) + '</g>';

// Iguanas: an iguana carrying a small toolkit and a key.
const iguanaKit = (() => {
  // the tail: long, banded, and curled round the key
  const tailC = sample([[35, 64], [25, 72], [11, 76], [9, 62], [7.8, 51], [13.5, 42], [21.5, 41.5], [27.5, 41.2], [30, 47], [26, 49]], 14);
  const tail = ribbon(tailC, (t) => 12.5 * Math.pow(1 - t, 0.8) + 1.8);
  const back = [[77.5, 33], [75, 38], [74, 43], [70, 47], [64, 51.5], [56, 50], [50, 52], [44, 54], [38, 55], tail.L[0]];
  const c = (i) => `C${P(...back[i])} ${P(...back[i + 1])} ${P(...back[i + 2])}`;
  const body =
    'M107 37C107 33 103 29.5 97 28C94 25 88 24 84 26.5C81 28 79 30 77.5 33' +
    c(1) + c(4) + c(7) +
    `L${line(tail.L.slice(1))}L${line(tail.R.slice().reverse())}` +
    'C41 72.5 43.5 75.5 47.5 77C55 79.5 66 78.5 72 72.5C75 69.5 77 64.5 79 58.5C80 54.5 81 51.5 83 49.5C88 48 95 47 101 45C105 43.6 107.5 40.8 107 37Z';
  // the crest: spines along the neck, the back and the root of the tail
  const spine = [...sample(back, 10), ...tail.L.slice(1, 14)];
  let crest = '';
  let run = 0, next = 3, k = 0;
  for (let i = 1; i < spine.length; i++) {
    const a = spine[i - 1], b = spine[i];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= run + seg) {
      const p = lerp(a, b, (next - run) / seg);
      const dx = (b[0] - a[0]) / seg, dy = (b[1] - a[1]) / seg;
      const h = k < 2 ? 6.5 + k * 2.5 : Math.max(2.6, 11 - (k - 2) * 0.8);
      const w = 2.6;
      // the base sits just inside the back; the point leans towards the tail
      crest += path('pk-solid pk-thin', `M${P(p[0] - dx * w + dy, p[1] - dy * w - dx)}L${P(p[0] + dx * h * 0.45 - dy * h, p[1] + dy * h * 0.45 + dx * h)}L${P(p[0] + dx * w + dy, p[1] + dy * w - dx)}Z`);
      next += 5.4;
      k++;
    }
    run += seg;
  }
  let bands = '';
  for (const i of [5, 9, 13, 17, 21, 25, 29, 33, 37]) {
    bands += path('pk-solid pk-bare', poly([tail.L[i], tail.L[i + 2], tail.R[i + 2], tail.R[i]]));
  }
  const toes = (x, y) => `M${P(x - 1.5, y)}l-4.5 3.5M${P(x + 0.5, y + 0.5)}l1 4.5M${P(x + 2.5, y + 0.5)}l6 3.6M${P(x + 3.5, y - 0.5)}l9.5 1.6`;
  return (
    DISC + ground(60, 96.5, 38, 2.8) +
    // the key, held up by the tip of the tail
    `<g transform="translate(19.8 54.5) rotate(12)">${key(42)}</g>` +
    // the far legs; the far front one carries the toolbox
    path('pk-mid', 'M37 68C33 74 31 82 31.5 90.5L37 90.5C37 84 39 79 42 75Z') +
    path('pk-line', toes(34, 90.5)) +
    path('pk-mid', 'M75 61C83 63 92 65.5 99.5 67L100 73.5C91.5 72 83 70 75 69Z') +
    path('pk-line pk-bold', 'M95.5 79C95.5 65.5 107.5 65.5 107.5 79') +
    '<rect class="pk-hotfill" x="89.5" y="77.5" width="24" height="13.5" rx="2"/>' +
    hatch([[106, 83.5], [112.6, 83.5], [112.6, 90], [106, 90]], 2.2) +
    path('pk-line pk-thin', 'M89.5 82.5H113.5') +
    '<rect class="pk-warm pk-thin" x="99" y="80" width="5" height="5.2" rx="1"/>' +
    '<circle class="pk-mid" cx="101.5" cy="70.3" r="3.7"/>' +
    // dewlap, crest, body
    path('pk-warm', 'M100 45.5C101 54 96.5 64 89.5 64.5C84 64.8 79.5 60.5 79 55.5L82 50Z') +
    path('pk-line pk-thin', 'M96.5 47.5L94.5 58.5M92 48L89.5 62M87.5 49L84.5 60') +
    crest +
    path('pk-mid', body) +
    path('pk-tint pk-bare', 'M48 77C55.5 79.3 66 78.3 72 72.5C75 69.5 77 64.5 79 58.5C80 54.5 81 51.5 83 49.5C78 52 75 57 71 62C66 68 58 74 48 77Z') +
    bands +
    path('pk-line', body) +
    // the near legs
    path('pk-mid', 'M67 56.5C71 56 74 59 73.5 63.5C73 67.5 70.5 70 69.5 73C71.5 78 75 84 77.5 90.5L72 90.5C69.5 85 66.5 80 64 75.5C62.5 72.5 62.5 69 63.5 65.5C64 61 64 57.2 67 56.5Z') +
    path('pk-line', toes(74.5, 90.5)) +
    path('pk-mid', 'M42 63C48 62 54 66 56.5 72C58 76.5 56 80.5 52.5 82C50.5 84.5 49 87.5 48.5 90.5L43 90.5C43 87.5 43.8 85 45 82.5C40.5 80.5 37 75 37.5 69.5C37.8 66 39.5 63.5 42 63Z') +
    path('pk-line', toes(44, 90.5)) +
    // the face
    '<circle class="pk-tint pk-thin" cx="86.5" cy="45" r="3.2"/>' +
    '<circle class="pk-line pk-thin" cx="83.5" cy="38" r="1.5"/>' +
    path('pk-line pk-thin', 'M107 39.8C100 42.2 93.5 43.2 89 42.2') +
    '<circle class="pk-fill pk-thin" cx="94.5" cy="33" r="3.3"/>' +
    '<circle class="pk-ink" cx="95.3" cy="33.2" r="1.6"/>' +
    path('pk-line pk-thin', 'M90.2 29.6C92.5 27.9 96.5 28.1 98.6 30.2') +
    '<circle class="pk-ink" cx="104.3" cy="34.6" r=".750"/>' +
    path('pk-line pk-thin', 'M51 60.5c1.5 -1.2 3 -1.2 4.5 0M58.5 58c1.5 -1.2 3 -1.2 4.5 0M55 66c1.5 -1.2 3 -1.2 4.5 0M62.5 64.5c1.5 -1.2 3 -1.2 4.5 0')
  );
})();

// Sunbathe: a sun switching on a row of lamps, one after another.
const sunLamps = (() => {
  const sx = 32, sy = 31;
  let rays = '';
  for (const deg of [-172, -142, -112, -82, -52, -22, 8, 132, 160]) {
    const a = rad(deg), ca = Math.cos(a), sa = Math.sin(a);
    rays += path('pk-warm', poly([[sx + ca * 18 - sa * 3, sy + sa * 18 + ca * 3], [sx + ca * 26, sy + sa * 26], [sx + ca * 18 + sa * 3, sy + sa * 18 - ca * 3]]));
  }
  const xs = [22, 41, 60, 79, 98];
  let beams = '', lamps = '';
  xs.forEach((x, i) => {
    const gy = 67;
    const dx = x - sx, dy = gy - sy, m = Math.hypot(dx, dy);
    const from = [sx + (dx / m) * 19, sy + (dy / m) * 19], to = [x - (dx / m) * 10.5, gy - (dy / m) * 10.5];
    if (i < 3) beams += path('pk-hot', `M${P(...from)}L${P(...to)}`);
    if (i === 3) beams += path('pk-hot pk-dash', `M${P(...from)}L${P(...lerp(from, to, 0.82))}`);
    const lit = i < 3;
    if (lit) lamps += `<circle class="pk-pale pk-bare" cx="${x}" cy="${gy}" r="${i === 2 ? 10 : 11.5}"/>`;
    lamps +=
      `<rect class="pk-solid" x="${x - 1.7}" y="74" width="3.4" height="26" rx=".8"/>` +
      `<rect class="pk-solid" x="${x - 4.5}" y="98" width="9" height="4" rx="1"/>` +
      `<circle class="${lit ? 'pk-warm' : 'pk-grey'}" cx="${x}" cy="${gy}" r="6.8"/>` +
      `<rect class="pk-fill pk-thin" x="${x - 3.6}" y="72.5" width="7.2" height="3" rx="1"/>` +
      `<rect class="pk-solid pk-thin" x="${x - 2.2}" y="58.3" width="4.4" height="2.6" rx=".8"/>`;
    if (lit) lamps += path('pk-lite pk-thin', `M${n(x - 3.6)} ${gy - 1}A4 4 0 0 1 ${n(x - 0.6)} ${gy - 4}`) +
      path('pk-line pk-thin', `M${x - 6.4} ${gy - 8}l-1.8 -2.6M${x + 6.4} ${gy - 8}l1.8 -2.6`);
    else lamps += hatch(arc(x, gy, 6, -40, 130, 10), 2.2);
  });
  return (
    DISC + ground(62, 103.5, 48, 2.4) +
    path('pk-line', 'M10 102H110') +
    beams + rays +
    `<circle class="pk-warm" cx="${sx}" cy="${sy}" r="15"/>` +
    // sunglasses and a smile
    path('pk-line pk-thin', 'M17.5 27.5L22 28.5M42 28.5L46.5 27.5M30 28.5H34') +
    '<rect class="pk-ink" x="21.5" y="26" width="9" height="6.4" rx="2.4"/>' +
    '<rect class="pk-ink" x="33.5" y="26" width="9" height="6.4" rx="2.4"/>' +
    path('pk-line', 'M26.5 37C29.5 41 34.5 41 37.5 37') +
    lamps
  );
})();

/* ---------- what the page imports ---------- */

// Shared <defs>. Nothing is needed today: each fragment carries its own clip path. The page still
// injects this once, inside a zero-size <svg>, so that a later picture can add a shared def.
export const PICTURE_DEFS = '';

export const PICTURES = {
  'plug-on-palm': plugOnPalm,
  'ticked-link': tickedLink,
  'junction-sign': junctionSign,
  'thrown-box': thrownBox,
  'sausage-line': sausageLine,
  'locked-pizza': lockedPizza,
  'plane-window': planeWindow,
  'chip-under-tile': chipUnderTile,
  'menu-board': menuBoard,
  'kite-strings': kiteStrings,
  'iguana-kit': iguanaKit,
  'sun-lamps': sunLamps,
};
