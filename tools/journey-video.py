#!/usr/bin/env python3
"""Make a short captioned video of the journey ("follow one request") for a social post.

    python tools/journey-video.py OUT.mp4 [--preview DIR]

Reads the ten journey panels (the author's full-size originals if present, else the web copies),
draws each frame in the page's house style (paper, ink, teal, one red-orange accent) with a slow
zoom on the picture, a caption, and the page's plan strip showing where the request is, and
pipes the frames to ffmpeg. 1080 x 1350 (4:5, the shape LinkedIn's feed shows largest), 30 fps,
no sound: feeds play muted, so every word is on screen. --preview writes one still per card.
Needs Pillow and ffmpeg on the PATH.
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEDIA = os.path.join(ROOT, 'guide', 'media', 'openshell-safe-room')
W, H, FPS = 1080, 1350, 30
PAPER, INK, TEAL, PALE, ORANGE, GREY = '#f1f4f3', '#15211f', '#0e4a52', '#c9dbdb', '#e2481b', '#5b6b68'
FONTS = 'C:/Windows/Fonts'
F = lambda name, size: ImageFont.truetype(os.path.join(FONTS, name), size)
BOLD, SEMI, REG, MONO = 'segoeuib.ttf', 'seguisb.ttf', 'segoeui.ttf', 'consola.ttf'

STRIP = [('room', 'Room'), ('hatch', 'Hatch'), ('guard', 'Guard'), ('outside', 'Road out'), ('logbook', 'Logbook'), ('desk', 'Front desk')]

# The captions say only what the page's journey says (guide/lessons/openshell-safe-room.json,
# where every sentence carries its source).
CARDS = [
    dict(kind='title', secs=3.2,
         title='One request through NVIDIA OpenShell',
         sub='An AI agent works in a room. Follow the red-orange envelope.'),
    dict(pic='journey-01-wants', at='room', secs=4.2, title='A program wants a web page.', sub='The agent starts a program inside the room.'),
    dict(pic='journey-02-no-road', at='room', secs=4.2, title='There is no road out.', sub='The only line out of the room leads to the guard.'),
    dict(pic='journey-03-caught', at='hatch', secs=4.2, title='The attempt is caught.', sub='A helper notes which program made it.'),
    dict(pic='journey-04-asked', at='guard', secs=4.4, title='The guard is asked.', sub='The guard sits outside the room. The room never decides.'),
    dict(pic='journey-05-rulebook', at='guard', secs=4.4, title='The guard reads the rulebook.', sub='Does a rule name this program and this place?'),
    dict(pic='journey-06-refused', at='room', secs=4.2, ending='Ending 1 · no rule names it', title='Refused.', sub='The program is told no.'),
    dict(pic='journey-07-logged', at='logbook', secs=4.4, ending='Ending 1 · no rule names it', title='Written down.', sub='The logbook records the program, the place and the reason.'),
    dict(pic='journey-08-person', at='desk', secs=4.8, ending='Ending 1 · no rule names it', title='A person decides.', sub='OpenShell drafts a new rule. It stays blocked until a person approves it.'),
    dict(pic='journey-09-allowed', at='outside', secs=5.2, ending='Ending 2 · a rule allows it', title='Allowed.', sub='The guard opens the connection and adds the real key on the way out. The agent never holds it.'),
    dict(pic='journey-10-allowed-logged', at='logbook', secs=4.4, ending='Ending 2 · a rule allows it', title='Written down too.', sub='The logbook names the rule that allowed it.'),
    dict(kind='end', secs=5.0,
         title='One guarded connection is not a safe setup.',
         sub='The guide shows where it can still break, including through the people who use it, and fits the advice to your own setup.',
         foot='Independent guide, not affiliated with NVIDIA. Sources: OpenShell 0.1.12 docs and code.'),
]
FADE = 0.45


def wrap(draw, text, font, width):
    words, lines, line = text.split(), [], ''
    for w in words:
        t = (line + ' ' + w).strip()
        if draw.textlength(t, font=font) <= width:
            line = t
        else:
            lines.append(line)
            line = w
    if line:
        lines.append(line)
    return lines


def picture(name):
    for folder, ext in ((os.path.join(MEDIA, 'originals'), '.jpeg'), (MEDIA, '.webp')):
        p = os.path.join(folder, name + ext)
        if os.path.exists(p):
            return Image.open(p).convert('RGB')
    raise SystemExit(f'missing picture {name}')


def base(card, n, total):
    im = Image.new('RGB', (W, H), PAPER)
    d = ImageDraw.Draw(im)
    d.text((60, 52), 'NVIDIA OPENSHELL · ONE REQUEST', font=F(MONO, 26), fill=TEAL)
    if n:
        s = f'{n:02d} / {total:02d}'
        d.text((W - 60 - d.textlength(s, font=F(MONO, 26)), 52), s, font=F(MONO, 26), fill=GREY)
    d.line((60, 100, W - 60, 100), fill=INK, width=2)
    return im, d


def caption(im, d, card, top):
    y = top
    if card.get('ending'):
        d.text((60, y), card['ending'].upper(), font=F(SEMI, 26), fill=ORANGE)
        y += 44
    for line in wrap(d, card['title'], F(BOLD, 60), W - 120):
        d.text((60, y), line, font=F(BOLD, 60), fill=INK)
        y += 72
    y += 6
    for line in wrap(d, card['sub'], F(REG, 38), W - 120):
        d.text((60, y), line, font=F(REG, 38), fill=INK)
        y += 50
    return y


def strip(d, at):
    y, x0, gap = H - 96, 60, (W - 120) / len(STRIP)
    d.line((60, y - 26, W - 60, y - 26), fill=PALE, width=2)
    for i, (key, label) in enumerate(STRIP):
        on = key == at
        f = F(SEMI if on else REG, 27)
        cx = x0 + gap * i + gap / 2
        tw = d.textlength(label, font=f)
        if on:
            d.rounded_rectangle((cx - tw / 2 - 14, y - 8, cx + tw / 2 + 14, y + 40), radius=6, outline=ORANGE, width=3)
            d.rectangle((cx - 16, y - 54, cx + 16, y - 32), fill=ORANGE)       # the envelope
            d.line((cx - 16, y - 54, cx, y - 41, cx + 16, y - 54), fill=PAPER, width=2)
        d.text((cx - tw / 2, y), label, font=f, fill=ORANGE if on else GREY)


def frame_for(card, n, total, t, src):
    """One frame of a card at time t (seconds into the card)."""
    im, d = base(card, n, total)
    if card.get('kind') in ('title', 'end'):
        y = 440 if card["kind"] == "title" else 420
        for line in wrap(d, card['title'], F(BOLD, 76), W - 120):
            d.text((60, y), line, font=F(BOLD, 76), fill=INK)
            y += 90
        y += 20
        for line in wrap(d, card['sub'], F(REG, 42), W - 120):
            d.text((60, y), line, font=F(REG, 42), fill=INK)
            y += 56
        if card['kind'] == 'title':
            d.rectangle((60, y + 50, 140, y + 104), fill=ORANGE)
            d.line((60, y + 50, 100, y + 82, 140, y + 50), fill=PAPER, width=4)
        if card.get('foot'):
            for line in wrap(d, card['foot'], F(REG, 28), W - 120):
                d.text((60, H - 190), line, font=F(REG, 28), fill=GREY)
                break
            rest = wrap(d, card['foot'], F(REG, 28), W - 120)[1:]
            for k, line in enumerate(rest):
                d.text((60, H - 190 + 38 * (k + 1)), line, font=F(REG, 28), fill=GREY)
        return im
    # the picture, 960 x 720, with a slow zoom from 1.06 to 1.12 (trims the generated pictures' wide margins)
    box_w, box_h, top = W - 120, 770, 128
    z = 1.06 + 0.06 * (t / card['secs'])
    sw, sh = src.size
    cw, ch = sw / z, sw / z * box_h / box_w
    if ch > sh / z * 1.0:
        ch = sh / z
        cw = ch * box_w / box_h
    left, upper = (sw - cw) / 2, (sh - ch) / 2
    pic = src.resize((box_w, box_h), Image.LANCZOS, box=(left, upper, left + cw, upper + ch))
    im.paste(pic, (60, top))
    d.rectangle((60, top, 60 + box_w, top + box_h), outline=INK, width=2)
    caption(im, d, card, top + box_h + 34)
    strip(d, card.get('at'))
    return im


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    out = args[0]
    preview = args[args.index('--preview') + 1] if '--preview' in args else None
    total = sum(1 for c in CARDS if c.get('pic'))
    srcs, numbers, n = {}, [], 0
    for c in CARDS:
        if c.get('pic'):
            n += 1
            srcs[c['pic']] = picture(c['pic'])
        numbers.append(n if c.get('pic') else 0)
    if preview:
        os.makedirs(preview, exist_ok=True)
        for i, c in enumerate(CARDS):
            frame_for(c, numbers[i], total, c['secs'] / 2, srcs.get(c.get('pic'))).save(os.path.join(preview, f'card-{i:02d}.png'))
        print(f'{len(CARDS)} stills in {preview}')
        return
    ff = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                           '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19',
                           '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    prev_last, prev_pic = None, False
    frames = 0
    for i, c in enumerate(CARDS):
        count = int(round(c['secs'] * FPS))
        fade = int(FADE * FPS) if prev_last is not None else 0
        for k in range(count):
            im = frame_for(c, numbers[i], total, k / FPS, srcs.get(c.get('pic')))
            if k < fade:
                # Words never overlap: the caption switches halfway through the fade, and only the
                # picture dissolves when both cards have one; a title or end card cuts cleanly.
                a = (k + 1) / (fade + 1)
                mixed = (prev_last if a < 0.5 else im).copy()
                if c.get('pic') and prev_pic:
                    box = (60, 128, W - 60, 128 + 770)
                    mixed.paste(Image.blend(prev_last.crop(box), im.crop(box), a), box[:2])
                im = mixed
            if k == count - 1:
                prev_pic = bool(c.get('pic'))
                prev_last = frame_for(c, numbers[i], total, k / FPS, srcs.get(c.get('pic')))
            ff.stdin.write(im.tobytes())
            frames += 1
    ff.stdin.close()
    if ff.wait() != 0:
        raise SystemExit('ffmpeg failed')
    print(f'{out}: {frames} frames, {frames / FPS:.1f} s, {W}x{H}')


if __name__ == '__main__':
    main()
