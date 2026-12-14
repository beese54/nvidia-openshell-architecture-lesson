// The mnemonic scene: one picture for the whole phrase, with each word living in its own part of it.
//
// A lesson gives a still background picture and loose parts cut out of a second picture (see
// tools/cut-parts.mjs). This file places the parts over the background and moves them: a kite
// sways on strings drawn live, a creature breathes, a sun turns, lamps come on in order. It also
// does the reading focus: when one word is being read its part of the scene is at full strength
// and the rest is washed back to paper.
//
// lesson.mnemonic.scene, all positions in pixels of the background picture:
//   size        [width, height]
//   view        [x, y, width, height]  optional: the part of the picture to show, when the
//               picture came back with a lot of empty paper around the scene
//   background  path of the still picture
//   alt         one or two sentences that say what the scene shows
//   groups      one per mnemonic word, in order:
//     tag     [x, y]            where the word's label sits (its centre)
//     hit     [[x, y, w, h]..]  the areas that count as pointing at this word
//     spot    [cx, cy, rx, ry]  a part of the background that belongs to this word
//     pulse   [cx, cy, rx, ry]  rings that spread from a point
//     peg     [x, y]            a small peg drawn in the ground
//     lamps   { at: [[x, y]..], r, lit }   lights that come on one after another; "lit" is how
//                               many are on when the scene is still
//     items   loose parts: { src, box: [x, y, w, h], move, pivot: [x, y], glint: [x, y],
//               strings: { from: [x, y], to: [[x, y]..] } }
//             move is one of: sway, bob, rock, breathe, turn

import { esc, h, rich } from './markup.js';
import { pointerMoved } from './pointer.js';

const MEDIA = /^media\/[\w./-]+\.(png|webp|jpe?g|avif)$/i;
const NS = 'http://www.w3.org/2000/svg';
let serial = 0;
const n1 = (v) => Math.round(v * 10) / 10;

export function hasScene(lesson) {
  const sc = lesson.mnemonic && lesson.mnemonic.scene;
  return !!(sc && MEDIA.test(sc.background || '') && Array.isArray(sc.groups) && sc.groups.length === lesson.mnemonic.words.length);
}

// above: an element that sits on top of the scene and has to stay in view with it (the phrase).
export function createScene(lesson, partById, { onRead, above } = {}) {
  const mn = lesson.mnemonic;
  const sc = mn.scene;
  const [W, H] = sc.size;
  const [vx, vy, vw, vh] = sc.view || [0, 0, W, H];
  const id = `sc${++serial}`;
  const bg = esc(sc.background);

  const groupSvg = (g, i) => {
    const spot = g.spot
      ? `<mask id="${id}-m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
           <ellipse cx="${g.spot[0]}" cy="${g.spot[1]}" rx="${g.spot[2]}" ry="${g.spot[3]}" fill="url(#${id}-soft)"/>
         </mask>
         <image class="sc-spot" href="${bg}" width="${W}" height="${H}" mask="url(#${id}-m${i})"/>`
      : '';
    const pulse = g.pulse ? [0, 1].map((k) => `<ellipse class="sc-pulse" data-k="${k}" cx="${g.pulse[0]}" cy="${g.pulse[1]}" rx="${g.pulse[2]}" ry="${g.pulse[3]}"/>`).join('') : '';
    const peg = g.peg ? `<path class="sc-peg" d="M${g.peg[0] - 9} ${g.peg[1] - 16} L${g.peg[0] + 4} ${g.peg[1] + 8}"/>` : '';
    const lamps = g.lamps
      ? g.lamps.at.map(([x, y], k) => `<g class="sc-lamp" data-k="${k}"><circle class="sc-halo" cx="${x}" cy="${y}" r="${g.lamps.r * 2.6}" fill="url(#${id}-glow)"/><ellipse class="sc-glass" cx="${x}" cy="${y}" rx="${g.lamps.r * 0.62}" ry="${g.lamps.r * 0.8}"/></g>`).join('')
      : '';
    const items = (g.items || [])
      .filter((it) => MEDIA.test(it.src || ''))
      .map((it, k) => {
        const [x, y, w, hh] = it.box;
        const strings = it.strings ? it.strings.to.map(() => `<path class="sc-string" data-item="${k}"/>`).join('') : '';
        const glint = it.glint ? `<path class="sc-glint" transform="translate(${it.glint[0]} ${it.glint[1]})" d="M0 -26 L5 -5 L26 0 L5 5 L0 26 L-5 5 L-26 0 L-5 -5 Z"/>` : '';
        return `${strings}<g class="sc-item" data-item="${k}"><image href="${esc(it.src)}" x="${x}" y="${y}" width="${w}" height="${hh}" preserveAspectRatio="none"/>${glint}</g>`;
      })
      .join('');
    const hit = (g.hit || []).map(([x, y, w, hh]) => `<rect class="sc-hit" data-i="${i}" x="${x}" y="${y}" width="${w}" height="${hh}"/>`).join('');
    return `<g class="sc-g" data-i="${i}">${spot}${pulse}${peg}${lamps}${items}</g>${hit}`;
  };

  const el = h(`<div class="sc" style="--sc-ratio:${vw} / ${vh};--sc-w:${(vw / vh).toFixed(4)}">
    <div class="sc-stage">
      <svg class="sc-svg" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${esc(sc.alt || mn.phrase)}">
        <defs>
          <radialGradient id="${id}-soft"><stop offset="0.55" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
          <radialGradient id="${id}-glow"><stop offset="0" stop-color="#f6c443" stop-opacity="0.85"/><stop offset="0.45" stop-color="#f6c443" stop-opacity="0.3"/><stop offset="1" stop-color="#f6c443" stop-opacity="0"/></radialGradient>
        </defs>
        <image href="${bg}" width="${W}" height="${H}"/>
        <rect class="sc-wash" width="${W}" height="${H}"/>
        ${sc.groups.map(groupSvg).join('')}
      </svg>
      ${sc.groups
        .map((g, i) => {
          const w = mn.words[i];
          const part = partById.get(w.part);
          return `<button type="button" class="sc-tag" data-i="${i}" style="left:${n1(((g.tag[0] - vx) / vw) * 100)}%;top:${n1(((g.tag[1] - vy) / vh) * 100)}%"
            aria-label="${esc(`${w.word}: ${lesson.partWord} ${part.n}`)}">
            <span class="sc-n">${part.n}</span><span class="sc-word"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span>
          </button>`;
        })
        .join('')}
    </div>
    <div class="sc-foot">
      <button type="button" class="btn btn-quiet sc-play" aria-pressed="false">Play the story</button>
      <p class="sc-cap" aria-live="polite"></p>
    </div>
  </div>`);

  const svg = el.querySelector('.sc-svg');
  const stageEl = el.querySelector('.sc-stage');
  const foot = el.querySelector('.sc-foot');
  const bar = document.querySelector('.bar');

  // ---- size: the phrase, the picture and the caption fit in the window together ------------
  // Whatever the screen, the picture takes the height that is left under the page's top bar
  // once the phrase above it and the caption below it have theirs.
  const GAPS = 44;
  function fit() {
    const wide = el.clientWidth;
    if (!wide) return;
    const room = innerHeight - (bar ? bar.offsetHeight : 0) - (above ? above.offsetHeight : 0) - foot.offsetHeight - GAPS;
    const w = Math.max(Math.min(wide, 1180, room * (vw / vh)), Math.min(wide, 300));
    stageEl.style.width = `${Math.floor(w)}px`;
    el.style.setProperty('--sc-fit', `${Math.floor(w)}px`);
  }
  const sizes = new ResizeObserver(fit);
  sizes.observe(el);
  if (above) sizes.observe(above);
  addEventListener('resize', fit);
  // Bring all three into the window, if they are not there already. The page above can still be
  // settling while it scrolls, so it looks once more when the scroll is over and puts it right.
  function reveal(again = true) {
    fit();
    const top = (above || el).getBoundingClientRect().top;
    const head = bar ? bar.offsetHeight : 0;
    if (top < head + 2 || foot.getBoundingClientRect().bottom > innerHeight - 2) {
      const calm = !again || matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollTo({ top: scrollY + top - head - 14, behavior: calm ? 'auto' : 'smooth' });
    }
    if (again) setTimeout(() => reveal(false), 700);
  }
  const groups = [...el.querySelectorAll('.sc-g')];
  const tags = [...el.querySelectorAll('.sc-tag')];
  const cap = el.querySelector('.sc-cap');
  const play = el.querySelector('.sc-play');

  // ---- what moves -------------------------------------------------------------------------
  const movers = [];
  sc.groups.forEach((g, i) => {
    const root = groups[i];
    (g.items || []).filter((it) => MEDIA.test(it.src || '')).forEach((it, k) => {
      const [x, y, w, hh] = it.box;
      movers.push({
        it,
        node: root.querySelector(`.sc-item[data-item="${k}"]`),
        strings: [...root.querySelectorAll(`.sc-string[data-item="${k}"]`)],
        glint: root.querySelector(`.sc-item[data-item="${k}"] .sc-glint`),
        pivot: it.pivot || [x + w / 2, y + hh / 2],
        phase: i * 1.7 + k * 0.9,
      });
    });
  });
  const pulses = [...el.querySelectorAll('.sc-pulse')];
  const lampSets = sc.groups.map((g, i) => (g.lamps ? { lit: g.lamps.lit ?? g.lamps.at.length, nodes: [...groups[i].querySelectorAll('.sc-lamp')] } : null)).filter(Boolean);
  const clamp = (v) => Math.max(0, Math.min(1, v));

  // Draw one moment. t is in seconds; still = the resting picture, used when motion is off.
  function draw(t, still) {
    for (const m of movers) {
      const [px, py] = m.pivot;
      const p = m.phase;
      let dx = 0;
      let dy = 0;
      let a = 0;
      let sx = 1;
      let sy = 1;
      if (!still) {
        if (m.it.move === 'sway') {
          a = 3.4 * Math.sin(0.9 * t + p) + 1.3 * Math.sin(2.1 * t + p * 2);
          dx = 9 * Math.sin(0.5 * t + p);
          dy = 12 * Math.sin(0.7 * t + p * 1.3);
        } else if (m.it.move === 'bob') {
          dy = -16 * Math.pow(Math.max(0, Math.sin(1.1 * t + p)), 8);
        } else if (m.it.move === 'rock') {
          a = 5 * Math.sin(1.3 * t + p);
        } else if (m.it.move === 'breathe') {
          const b = Math.sin(1.5 * t + p);
          sx = 1 + 0.006 * b;
          sy = 1 + 0.024 * b;
        } else if (m.it.move === 'turn') {
          a = (t * 7) % 360;
        }
      }
      m.node.setAttribute('transform', `translate(${n1(dx)} ${n1(dy)}) rotate(${n1(a)} ${px} ${py}) translate(${px} ${py}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-px} ${-py})`);
      if (m.strings.length) {
        // The top end of each string follows the part; the bottom end stays in the ground.
        const [fx, fy] = m.it.strings.from;
        const r = (a * Math.PI) / 180;
        const tx = px + (fx - px) * Math.cos(r) - (fy - py) * Math.sin(r) + dx;
        const ty = py + (fx - px) * Math.sin(r) + (fy - py) * Math.cos(r) + dy;
        m.strings.forEach((s, k) => {
          const [ex, ey] = m.it.strings.to[k];
          const sag = still ? 0 : 14 * Math.sin(1.1 * t + p + k);
          s.setAttribute('d', `M${n1(tx)} ${n1(ty)} Q${n1((tx + ex) / 2 + sag)} ${n1((ty + ey) / 2 + 10)} ${ex} ${ey}`);
        });
      }
      if (m.glint) {
        const g = still ? 0 : Math.pow(Math.max(0, Math.sin(0.8 * t + p)), 30);
        m.glint.style.opacity = g.toFixed(3);
      }
    }
    pulses.forEach((ring) => {
      const u = still ? 0.35 : (t / 2.6 + Number(ring.dataset.k) / 2) % 1;
      const k = 1 + 0.9 * u;
      const cx = Number(ring.getAttribute('cx'));
      const cy = Number(ring.getAttribute('cy'));
      ring.setAttribute('transform', `translate(${cx} ${cy}) scale(${k.toFixed(3)}) translate(${-cx} ${-cy})`);
      ring.style.opacity = (still && ring.dataset.k === '1' ? 0 : 0.75 * (1 - u)).toFixed(3);
    });
    for (const set of lampSets) {
      // One after another, hold, then all off and start again.
      const n = set.nodes.length;
      const cycle = 1.2 + n * 0.75 + 3;
      const tc = t % cycle;
      set.nodes.forEach((lamp, k) => {
        const on = still ? (k < set.lit ? 1 : 0) : clamp((tc - 0.8 - k * 0.75) / 0.3) * (1 - clamp((tc - (cycle - 0.7)) / 0.5));
        lamp.style.opacity = on.toFixed(3);
      });
    }
  }

  // ---- when it moves: only on screen, in a visible tab, and when motion is allowed ----------
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = false;
  let raf = 0;
  const t0 = performance.now();
  const frame = (now) => {
    draw((now - t0) / 1000, false);
    raf = requestAnimationFrame(frame);
  };
  const sync = () => {
    const run = onScreen && !reduce.matches && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (reduce.matches) draw(0, true);
    el.classList.toggle('is-moving', run);
  };
  new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(el);
  reduce.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  draw(0, true);

  // ---- reading focus ---------------------------------------------------------------------
  let current = -1;
  function read(i) {
    current = i;
    el.classList.toggle('has-read', i >= 0);
    groups.forEach((g, j) => g.classList.toggle('is-read', j === i));
    tags.forEach((tg, j) => tg.classList.toggle('is-read', j === i));
    if (i < 0) {
      cap.innerHTML = `<span class="sc-cap-idle">Point at a part of the picture, or play the story.</span>`;
    } else {
      const w = mn.words[i];
      const part = partById.get(w.part);
      const job = mn.jobs && mn.jobs.words ? mn.jobs.words[i] : null;
      const b = (s) => `<b>${esc(s[0])}</b>${esc(s.slice(1))}`;
      cap.innerHTML = `<span class="sc-cap-line"><span class="sc-cap-word">${b(w.word)}</span>
        <span class="sc-cap-ans"><span class="sc-cap-part">${esc(part.name)}</span> ${rich(w.why, null)}</span>
        <span class="sc-cap-ask">Which ${esc(lesson.partWord)} is it?</span></span>
        ${job ? `<span class="sc-cap-line sc-cap-job"><span class="sc-cap-word">${b(job.word)}</span>
        <span class="sc-cap-ans"><span class="sc-cap-part">${b(job.verb)}</span> ${esc(job.story)}</span>
        <span class="sc-cap-ask">What does it do?</span></span>` : ''}`;
    }
  }
  const tell = (i) => (onRead ? onRead(i) : read(i));

  // Play the story: each word in turn, then back to the whole picture.
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    play.setAttribute('aria-pressed', 'false');
    play.textContent = 'Play the story';
  };
  const step = (i) => {
    if (i >= mn.words.length) {
      stop();
      tell(-1);
      return;
    }
    tell(i);
    timer = setTimeout(() => step(i + 1), 3200);
  };
  play.addEventListener('click', () => {
    if (timer) {
      stop();
      tell(-1);
    } else {
      play.setAttribute('aria-pressed', 'true');
      play.textContent = 'Stop';
      reveal();
      step(0);
    }
  });

  const stage = stageEl;
  const indexOf = (target) => {
    const hit = target.closest && target.closest('[data-i]');
    return hit && stage.contains(hit) && !hit.classList.contains('sc-g') ? Number(hit.dataset.i) : -1;
  };
  stage.addEventListener('pointerover', (e) => {
    const i = indexOf(e.target);
    // Only when the reader's hand moved: a part that scrolls under a still pointer is not chosen.
    if (e.pointerType === 'mouse' && pointerMoved(e) && i >= 0 && i !== current) {
      stop();
      tell(i);
    }
  });
  stage.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && pointerMoved(e) && !timer) tell(indexOf(document.activeElement || stage));
  });
  // A tap chooses a word and the same tap again lets go of it. Whether it was already chosen is
  // noted when the finger goes down, because the tap also moves the keyboard focus.
  let wasCurrent = false;
  let byTouch = false;
  stage.addEventListener('pointerdown', (e) => {
    byTouch = e.pointerType !== 'mouse';
    wasCurrent = indexOf(e.target) === current;
  });
  stage.addEventListener('click', (e) => {
    const i = indexOf(e.target);
    if (i < 0) return;
    stop();
    tell(e.detail && byTouch && wasCurrent ? -1 : i);
  });
  stage.addEventListener('focusin', (e) => {
    const i = indexOf(e.target);
    if (i >= 0 && i !== current) {
      stop();
      tell(i);
    }
  });
  stage.addEventListener('focusout', (e) => {
    if (!stage.contains(e.relatedTarget) && !timer) tell(-1);
  });

  read(-1);
  return { el, read, stop, svg, fit };
}
