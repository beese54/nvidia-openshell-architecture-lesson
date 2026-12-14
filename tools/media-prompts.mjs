#!/usr/bin/env node
// Print a ready-to-paste image prompt for every mnemonic picture in a lesson, in the house style,
// with the file name to save each result under.
//
//   node tools/media-prompts.mjs guide/lessons/osi-model.json            print to the terminal
//   node tools/media-prompts.mjs guide/lessons/*.json --markdown         print as a markdown section
//
// The house style lives in guide/media/house-style.json so it can be changed in one place. After
// saving the images, run tools/link-media.mjs on the lesson.
import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const markdown = args.includes('--markdown');
let files = args.filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('usage: node tools/media-prompts.mjs guide/lessons/<id>.json [...] [--markdown]');
  process.exit(2);
}
const expanded = [];
for (const f of files) {
  if (f.includes('*')) {
    const re = new RegExp('^' + basename(f).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    for (const name of await readdir(dirname(f))) if (re.test(name) && name !== 'index.json') expanded.push(join(dirname(f), name));
  } else expanded.push(f);
}
files = expanded;

const { style } = JSON.parse(await readFile(join(root, 'guide/media/house-style.json'), 'utf8'));

export function promptFor(word, part, lesson) {
  return [
    `${cap(word.prompt)}.`,
    `It is a memory picture for the word "${word.word}", which stands for "${part.name}": ${lower(String(part.short).replace(/\s*\{\{[^}]*\}\}/g, '').trim())}`,
    style.picture,
    'Square picture, the subject large and centred with clear space around it. No text, no letters, no numbers unless the scene names one, no watermark.',
  ].join(' ');
}

for (const file of files) {
  const lesson = JSON.parse(await readFile(file, 'utf8'));
  const parts = new Map(lesson.parts.map((p) => [p.id, p]));
  if (markdown) {
    console.log(`### ${lesson.meta.title}: "${lesson.mnemonic.phrase}"\n`);
    console.log(`Save each picture in \`guide/media/${lesson.id}/\` under the name shown, then run \`node tools/link-media.mjs guide/lessons/${lesson.id}.json\`.\n`);
  } else {
    console.log(`\n${lesson.meta.title}: "${lesson.mnemonic.phrase}"`);
    console.log(`Save each picture in guide/media/${lesson.id}/ under the name shown.\n`);
  }
  for (const word of lesson.mnemonic.words) {
    const part = parts.get(word.part);
    const prompt = promptFor(word, part, lesson);
    if (markdown) {
      console.log(`**${word.word}** (${part.name}) → \`guide/media/${lesson.id}/${word.picture}.png\`\n`);
      console.log('```\n' + wrap(prompt, 98) + '\n```\n');
    } else {
      console.log(`--- ${word.word} (${part.name})  ->  guide/media/${lesson.id}/${word.picture}.png`);
      console.log(wrap(prompt, 98) + '\n');
    }
  }
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function lower(s) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
function wrap(text, width) {
  const out = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    if ((line + ' ' + w).trim().length > width) {
      out.push(line);
      line = w;
    } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out.join('\n');
}
