// Did the pointer move, or did the page move under it?
//
// When a page scrolls, whatever slides under a still mouse gets "pointerover" and whatever
// slides away gets "pointerleave", exactly as if the reader had pointed at it. Reading focus
// must follow the reader's hand, not the scroll, so hover handlers ask pointerMoved(event) first.
//
// It works by remembering where the pointer last was. An event at the same place means the
// pointer stayed still and the page moved.

let x = NaN;
let y = NaN;
const note = (e) => {
  x = e.clientX;
  y = e.clientY;
};
if (typeof document !== 'undefined') {
  // These reach the document after the element's own handlers, so a handler that asks
  // pointerMoved() is still comparing against the place before this event.
  for (const type of ['pointermove', 'pointerdown', 'pointerup']) document.addEventListener(type, note, { passive: true });
}

export const pointerMoved = (e) => e.clientX !== x || e.clientY !== y;
