// Which generated pictures exist for a lesson. tools/link-media.mjs writes
// guide/media/<lesson-id>/present.json; the page reads it once. A section asks mediaFor(name)
// with a picture's base name (no extension) and gets a path, or null, in which case it shows its
// drawn stand-in. The page never requests a picture file that is not on the list, so a picture the
// author has not made yet never shows as broken and never logs an error.
//
//   await loadMedia(lesson.id);
//   const src = mediaFor('journey-01-wants');   // 'media/openshell-safe-room/journey-01-wants.png' or null

const ORDER = ['webp', 'avif', 'png', 'jpg', 'jpeg'];
let byBase = new Map();
let inUse = false;

export async function loadMedia(lessonId) {
  byBase = new Map();
  inUse = true;
  if (!/^[\w-]+$/.test(lessonId || '')) return;
  try {
    const res = await fetch(`media/${lessonId}/present.json`, { cache: 'no-cache' });
    if (!res.ok) return;
    const { pictures = [] } = await res.json();
    for (const ext of ORDER) {
      for (const name of pictures) {
        const m = /^([\w-]+)\.(\w+)$/.exec(String(name));
        if (m && m[2].toLowerCase() === ext && !byBase.has(m[1])) byBase.set(m[1], `media/${lessonId}/${name}`);
      }
    }
  } catch {
    // No list: every picture shows its stand-in.
  }
}

export function mediaFor(base) {
  return byBase.get(base) || null;
}

// A path a lesson names itself (a mnemonic word's "image"): may it be asked for? When the lesson
// keeps a list, only if the list has it; a lesson without a list asks for what it names.
export function mayShow(path) {
  return !inUse || [...byBase.values()].includes(path);
}
