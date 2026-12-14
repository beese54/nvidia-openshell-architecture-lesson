// The journey as a storyboard: one picture panel per step, a fork where the reader picks the
// ending, and a small plan under every panel that shows where the request is.
//
// A journey section becomes a storyboard when it has a `fork`. Its data:
//
//   plan    the places on the plan strip, in order: [{ id, name, aside? }]. Places marked aside
//           (a logbook, a desk) stand apart from the road the request travels.
//   fork    { ask, endings: [{ id, button, short }] }: the question asked at the last shared step,
//           and the button that takes each ending.
//   steps   the shared steps first, then the steps of each ending, each marked `ending: <id>`.
//           Every step names its `picture` (a base name, see src/media.js), `alt` (what the
//           picture shows, for a screen reader), and `at` (the plan place the request is at).
//
// The picture is the generated image when src/media.js lists it, and otherwise a drawn stand-in
// of the same moment (src/storyboard-art.js). The words are never in the picture: the title and
// the cited text sit beside it, with their source marks.
//
// Moving: Next and Back, a press on any panel number, or the left and right arrow keys. The arrow
// keys stop at the fork: the reader chooses with one of its two buttons (reachable by Tab).

import { esc, h, pad2, rich } from './markup.js';
import { mediaFor } from './media.js';
import { cap } from './figure.js';
import { standIn, placeIcon, envelopeMark } from './storyboard-art.js';

export const isStoryboard = (section) => !!(section && section.fork);

// The shape of the story: the shared steps, and the steps of each ending, as indexes into steps.
function shapeOf(section) {
  const shared = [];
  const byEnding = new Map(section.fork.endings.map((e) => [e.id, []]));
  section.steps.forEach((s, i) => (s.ending ? byEnding.get(s.ending)?.push(i) : shared.push(i)));
  return { shared, byEnding, forkAt: shared[shared.length - 1] };
}

export function renderStoryboard(section, { lesson }) {
  const { shared, byEnding } = shapeOf(section);
  const steps = section.steps;
  const chip = (i) => `<li><button type="button" class="sb-chip" data-i="${i}" aria-label="Panel ${i + 1}: ${esc(steps[i].title)}">${pad2(i + 1)}</button></li>`;
  const places = (aside) =>
    section.plan
      .filter((p) => !!p.aside === aside)
      .map(
        (p) => `<li class="sb-place" data-place="${esc(p.id)}">
          <span class="sb-env-slot">${envelopeMark()}</span>
          <svg class="sb-icon" viewBox="0 0 48 32" aria-hidden="true" focusable="false">${placeIcon(p.id)}</svg>
          <span class="sb-place-name">${esc(p.name)}</span>
        </li>`,
      )
      .join('');
  return h(`<div class="jr sb sb-${esc(lesson.shape)}" tabindex="-1">
    <figure class="sb-fig">
      <div class="sb-pic"></div>
      <div class="sb-plan">
        <p class="sr sb-where"></p>
        <div class="sb-places" aria-hidden="true">
          <ol class="sb-path">${places(false)}</ol>
          <ol class="sb-aside">${places(true)}</ol>
        </div>
        <p class="sb-travel"></p>
      </div>
    </figure>
    <div class="sb-side">
      <nav class="sb-route" aria-label="All ${steps.length} panels">
        <ol class="sb-shared">${shared.map(chip).join('')}</ol>
        <div class="sb-branches">
          ${section.fork.endings
            .map(
              (e) => `<div class="sb-branch" data-ending="${esc(e.id)}">
                <ol>${byEnding.get(e.id).map(chip).join('')}</ol>
                <span class="sb-branch-name">${esc(e.short)}<b class="sb-seen" hidden>Seen</b></span>
              </div>`,
            )
            .join('')}
        </div>
      </nav>
      <div class="sb-card" aria-live="polite"></div>
      <div class="sb-dock">
      <div class="sb-fork" role="group" aria-labelledby="sb-ask-${esc(lesson.id)}" hidden>
        <p class="sb-ask" id="sb-ask-${esc(lesson.id)}">${esc(section.fork.ask)}</p>
        <div class="sb-choices">
          ${section.fork.endings
            .map((e) => `<button type="button" class="btn sb-choose" data-ending="${esc(e.id)}"><span class="sb-choose-t">${esc(e.button)}</span><b class="sb-seen" hidden>Seen</b><i aria-hidden="true">→</i></button>`)
            .join('')}
        </div>
      </div>
      <div class="sb-controls">
        <button type="button" class="btn btn-quiet sb-back"><i aria-hidden="true">←</i> Back</button>
        <button type="button" class="btn sb-next"></button>
        <button type="button" class="btn btn-quiet sb-other" hidden></button>
        <span class="jr-keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd> keys work too</span>
      </div>
      </div>
    </div>
  </div>`);
}

export function mountStoryboard(wrap, section, { lesson, partById, goNext, reducedMotion }) {
  const steps = section.steps;
  const { shared, byEnding, forkAt } = shapeOf(section);
  const endings = section.fork.endings;
  const el = wrap.querySelector('.sb');
  const pic = el.querySelector('.sb-pic');
  const card = el.querySelector('.sb-card');
  const fork = el.querySelector('.sb-fork');
  const back = el.querySelector('.sb-back');
  const next = el.querySelector('.sb-next');
  const other = el.querySelector('.sb-other');
  const where = el.querySelector('.sb-where');
  const travel = el.querySelector('.sb-travel');
  const chips = [...el.querySelectorAll('.sb-chip')];
  const placeName = new Map(section.plan.map((p) => [p.id, p.name]));
  const seen = new Set();
  let at = -1;
  let ending = null;

  // The panels in reading order for the ending being followed (just the shared ones before a choice).
  const route = () => (ending ? [...shared, ...byEnding.get(ending)] : shared);
  const endingOf = (i) => steps[i].ending || null;

  function picture(step) {
    const src = step.picture ? mediaFor(step.picture) : null;
    pic.dataset.picture = step.picture || '';
    pic.dataset.kind = src ? 'image' : 'standin';
    if (src) {
      pic.innerHTML = `<img class="sb-img" src="${esc(src)}" alt="${esc(step.alt)}" width="800" height="600" decoding="async">`;
      // A listed file that cannot be read still leaves the reader a picture.
      pic.querySelector('img').addEventListener('error', () => {
        pic.dataset.kind = 'standin';
        pic.innerHTML = standInHtml(step);
      });
    } else pic.innerHTML = standInHtml(step);
  }
  const standInHtml = (step) => `<div class="sb-standin" role="img" aria-label="${esc(step.alt)}">${standIn(step.picture, step.at)}</div>`;

  function go(i, { focus = null } = {}) {
    i = Math.max(0, Math.min(steps.length - 1, i));
    const e = endingOf(i);
    if (e) {
      ending = e;
      seen.add(e);
    }
    at = i;
    const step = steps[i];
    const path = route();
    const pos = path.indexOf(i);
    const part = step.part ? partById.get(step.part) : null;
    const ends = e ? endings.find((x) => x.id === e) : null;

    picture(step);

    // The plan: the envelope sits on the place the request is at.
    for (const li of el.querySelectorAll('.sb-place')) li.classList.toggle('is-here', li.dataset.place === step.at);
    where.textContent = `The request is at: ${placeName.get(step.at) || step.at}.`;
    const what = (step.envelope || []).slice().reverse();
    travel.innerHTML = what.length ? `<span>Travelling</span> ${what.map(esc).join(' <i aria-hidden="true">+</i> ')}` : '';

    chips.forEach((b) => {
      const j = Number(b.dataset.i);
      const onRoute = path.includes(j);
      b.classList.toggle('is-now', j === i);
      b.classList.toggle('is-done', onRoute && path.indexOf(j) < pos);
      b.classList.toggle('is-next', onRoute && path.indexOf(j) === pos + 1);
      b.classList.toggle('is-off', !onRoute);
      if (j === i) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    for (const br of el.querySelectorAll('.sb-branch')) {
      br.classList.toggle('is-taken', br.dataset.ending === ending);
      br.querySelector('.sb-seen').hidden = !seen.has(br.dataset.ending);
    }
    for (const b of el.querySelectorAll('.sb-choose')) b.querySelector('.sb-seen').hidden = !seen.has(b.dataset.ending);

    card.innerHTML = `
      <p class="jr-count">Panel ${pad2(i + 1)}${ends ? ` · ${esc(ends.short)}` : ''}${part ? ` · ${esc(cap(lesson.partWord))} ${pad2(part.n)} ${esc(part.name)}` : ''}</p>
      <h3 class="jr-title">${esc(step.title)}</h3>
      <p class="jr-text">${rich(step.text, lesson)}</p>
      ${step.detail ? `<p class="jr-detail d2"><span class="tag">The detail</span>${rich(step.detail, lesson)}</p>` : ''}`;

    // The controls: Next along the route; at the fork, the two endings; at the end of an ending,
    // the other ending and the way on to the next section.
    const atFork = i === forkAt;
    const last = !!e && pos === path.length - 1;
    const rest = endings.find((x) => x.id !== e);
    fork.hidden = !atFork;
    el.classList.toggle('is-fork', atFork);
    back.disabled = i === 0;
    next.hidden = atFork;
    other.hidden = !last;
    if (last) {
      other.innerHTML = `<span>Take the other ending</span> ${esc(rest.short)} <i aria-hidden="true">→</i>`;
      next.innerHTML = 'Done. Carry on <i aria-hidden="true">↓</i>';
      // The way on comes first once both endings are seen; until then, the other ending does.
      const both = endings.every((x) => seen.has(x.id));
      next.classList.toggle('btn-quiet', !both);
      other.classList.toggle('btn-quiet', both);
      other.dataset.goto = String(byEnding.get(rest.id)[0]);
    } else {
      next.classList.remove('btn-quiet');
      if (!atFork) next.innerHTML = `<span>Next</span> <span class="sb-next-t">${esc(steps[path[pos + 1]].title)}</span> <i aria-hidden="true">→</i>`;
    }
    el.dataset.step = String(i);
    el.dataset.ending = ending || '';
    el.dataset.seen = [...seen].join(',');

    // A button that was just pressed may have gone (Next at the fork, a choice after it): the focus
    // moves to the control that takes its place, so the keyboard never drops back to the page.
    if (focus === 'auto' || (focus === 'gone' && (atFork || back.disabled))) {
      (atFork ? el.querySelector('.sb-choose') : back.disabled ? next : next.hidden ? back : next).focus({ preventScroll: true });
    }
  }

  // After a press, keep the panel in view: if its picture has gone above the header, bring it back.
  function keepInView() {
    const bar = document.querySelector('.bar');
    const top = el.getBoundingClientRect().top;
    if (top < (bar ? bar.getBoundingClientRect().bottom : 0) - 2) el.scrollIntoView({ block: 'start', behavior: reducedMotion?.matches ? 'auto' : 'smooth' });
  }

  // One panel on along the route, or one back. Forward stops at the fork and at the end.
  function step(dir, opts) {
    const path = route();
    const pos = path.indexOf(at);
    const to = dir > 0 ? (at === forkAt ? -1 : pos + 1) : pos - 1;
    if (to < 0 || to >= path.length) return false;
    go(path[to], opts);
    return true;
  }

  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || !el.contains(b)) return;
    if (b.classList.contains('sb-chip')) go(Number(b.dataset.i));
    else if (b.classList.contains('sb-choose')) {
      go(byEnding.get(b.dataset.ending)[0], { focus: 'auto' });
      keepInView();
    } else if (b === back) {
      step(-1, { focus: 'gone' });
      keepInView();
    } else if (b === next) {
      const path = route();
      if (ending && path.indexOf(at) === path.length - 1) return goNext();
      step(1, { focus: 'gone' });
      keepInView();
    } else if (b === other) {
      go(Number(other.dataset.goto), { focus: 'auto' });
      keepInView();
    }
  });
  el.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'ArrowRight') {
      // At the fork the keys stop: the reader chooses. The first choice takes the focus.
      if (at === forkAt) el.querySelector('.sb-choose').focus();
      else step(1);
    } else if (ev.key === 'ArrowLeft') step(-1);
    else return;
    ev.preventDefault();
  });

  go(0);
}
