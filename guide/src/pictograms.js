// Pictograms: one simple line drawing per mnemonic picture, for the face of a chain plate.
//
// The mnemonic cards carry full scenes (src/picturelib.js). A scene shrunk onto a plate turns to
// texture, so a plate carries a pictogram instead: a few strokes that read at 40 pixels.
// Each is an SVG fragment on a 120 by 120 grid, strokes only. Colour and line weight come from
// src/plates.css. The key is the picture name used in the lesson's mnemonic.
// A picture with no pictogram here falls back to the part's number, drawn large.

export const PICTOGRAMS = {
  // a computer chip
  'chip-under-tile':
    '<rect x="36" y="36" width="48" height="48" rx="5"/><rect x="50" y="50" width="20" height="20" rx="2"/>' +
    '<path d="M46 36V25M56 36V25M64 36V25M74 36V25M46 84v11M56 84v11M64 84v11M74 84v11M36 46H25M36 56H25M36 64H25M36 74H25M84 46h11M84 56h11M84 64h11M84 74h11"/>',
  // a menu: three lines to choose from
  'menu-board':
    '<circle cx="33" cy="38" r="5.5"/><circle cx="33" cy="60" r="5.5"/><circle cx="33" cy="82" r="5.5"/>' +
    '<path d="M50 38h44M50 60h44M50 82h44"/>',
  // a kite on its string
  'kite-strings':
    '<path d="M60 14 88 46 60 84 32 46Z"/><path d="M60 14v70M32 46h56"/>' +
    '<path d="M60 84c-9 7 10 11 4 20"/><path d="M57 92l-11-4 2 11z"/>',
  // a toolbox and a key
  'iguana-kit':
    '<rect x="20" y="34" width="62" height="38" rx="5"/><path d="M38 34v-7a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v7M20 52h62"/>' +
    '<rect x="45" y="46" width="12" height="12" rx="2"/>' +
    '<circle cx="94" cy="92" r="9"/><path d="M85 92H54M62 92v9M72 92v7"/>',
  // a rising sun
  'sun-lamps':
    '<path d="M38 72a22 22 0 0 1 44 0"/><path d="M20 72h80M32 84h56M44 95h32"/>' +
    '<path d="M60 38V27M39 49l-8-8M81 49l8-8M27 64l-10-3M93 64l10-3"/>',
};
