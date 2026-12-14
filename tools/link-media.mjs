#!/usr/bin/env node
// Point a lesson's mnemonic words at generated images that have been saved for it.
//
//   node tools/link-media.mjs guide/lessons/osi-model.json
//
// For each word it looks for guide/media/<lesson-id>/<picture>.(webp|png|jpg|jpeg|avif). If the file is
// there, the word's "image" is set to its path, and the page shows the image over the drawing.
// If the file has gone, "image" is removed and the drawing shows again. Safe to run repeatedly.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node tools/link-media.mjs guide/lessons/<id>.json [...]');
  process.exit(2);
}
const order = ['webp', 'avif', 'png', 'jpg', 'jpeg'];

for (const file of files) {
  const text = await readFile(file, 'utf8');
  const lesson = JSON.parse(text);
  const dir = join(root, 'guide', 'media', lesson.id);
  const present = await readdir(dir).catch(() => []);
  let linked = 0;
  let changed = false;
  for (const word of lesson.mnemonic.words) {
    const match = order.map((ext) => `${word.picture}.${ext}`).find((name) => present.includes(name));
    const want = match ? `media/${lesson.id}/${match}` : undefined;
    if (want) linked++;
    if (word.image !== want) {
      changed = true;
      if (want) word.image = want;
      else delete word.image;
    }
  }
  // Every picture saved for the lesson, for the parts of the page that show pictures other than the
  // phrase's words (journey panels, setup pictures). The page reads this list instead of guessing
  // file names, so a missing picture shows its drawn stand-in and never a broken image.
  const pictures = present.filter((n) => /^[\w-]+\.(webp|avif|png|jpe?g)$/i.test(n)).sort();
  if (existsSync(dir)) {
    await writeFile(join(dir, 'present.json'), JSON.stringify({ about: 'Written by tools/link-media.mjs: the pictures saved in this folder.', pictures }, null, 2) + '\n');
  }
  // Lists of numbers (the scene's positions) stay on one line each.
  const tidy = (json) => json.replace(/\[\n\s+(-?[\d.]+(?:,\n\s+-?[\d.]+)*)\n\s+\]/g, (all, body) => `[${body.replace(/,\n\s+/g, ', ')}]`);
  if (changed) await writeFile(file, tidy(JSON.stringify(lesson, null, 2)) + '\n');
  console.log(`${file}: ${linked} of ${lesson.mnemonic.words.length} words use an image from guide/media/${lesson.id}/${changed ? ' (file updated)' : ''}`);
  for (const word of lesson.mnemonic.words) {
    console.log(`  ${word.image ? 'image ' : 'drawn '} ${word.word.padEnd(10)} ${word.image || `(save one as guide/media/${lesson.id}/${word.picture}.png to replace the drawing)`}`);
  }
}
