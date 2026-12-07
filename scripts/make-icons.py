#!/usr/bin/env python3
"""Render the L1 mark into the icon sizes Chrome asks for.

Chrome does not tint extension icons, so one ink is shipped: `icons/` carries the
dark ink that reads on the default light toolbar, and `icons/light/` carries the
light ink for a dark toolbar — swap the two folders if the browser is themed dark.

    /usr/bin/python3 scripts/make-icons.py

Needs Chromium (headless screenshot) or `rsvg-convert`. The mark keeps its own
ratio; each canvas is square with the ink fitted to FIT of its side.
"""
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SOURCE = REPO / 'l1-icon.svg'
# The ink box inside the source's 1024 viewBox, measured from a render of the SVG.
INK_BOX = (191, 219, 636, 585)
FIT = 0.88
SIZES = (16, 32, 48, 128)
INKS = (('icons', '#101315'), ('icons/light', '#f5f5f5'))

PAGE = """<!doctype html>
<html><head><meta charset="utf-8"><style>
html, body {{ margin: 0; padding: 0; background: transparent; }}
svg {{ display: block; width: {size}px; height: {size}px; }}
</style></head><body>{svg}</body></html>
"""


def tint(source, ink):
    return re.sub(r'fill="#[0-9a-fA-F]+"', 'fill="%s"' % ink, source)


def fitted(svg_text, size):
    """Centre the ink in a square canvas, FIT of its side, ratio untouched."""
    x, y, w, h = INK_BOX
    side = max(w, h) / FIT
    view = '%.1f %.1f %.1f %.1f' % (x - (side - w) / 2, y - (side - h) / 2, side, side)
    svg = re.sub(r'viewBox="[^"]*"', 'viewBox="%s"' % view, svg_text, count=1)
    svg = re.sub(r'width="\d+" height="\d+"', 'width="%d" height="%d"' % (size, size), svg, count=1)
    svg = re.sub(r'<svg([^>]*)>', r'<svg\1 preserveAspectRatio="xMidYMid meet">', svg, count=1)
    return svg


def rasterise(svg_text, size, path):
    page = PAGE.format(size=size, svg=svg_text)
    with tempfile.TemporaryDirectory(dir=str(REPO)) as work:
        html = Path(work) / 'icon.html'
        html.write_text(page, encoding='utf-8')
        svg_file = Path(work) / 'icon.svg'
        svg_file.write_text(svg_text, encoding='utf-8')
        rsvg = shutil.which('rsvg-convert')
        if rsvg:
            subprocess.run([rsvg, '-w', str(size), '-h', str(size), '-o', str(path),
                            str(svg_file)], check=True)
            return 'rsvg-convert'
        chromium = shutil.which('chromium') or shutil.which('chromium-browser')
        if chromium:
            subprocess.run([chromium, '--headless', '--disable-gpu', '--hide-scrollbars',
                            '--default-background-color=00000000',
                            '--window-size=%d,%d' % (size, size),
                            '--screenshot=%s' % path, html.as_uri()],
                           check=True, capture_output=True)
            return 'chromium'
    raise SystemExit('No rasteriser: install librsvg (rsvg-convert) or chromium.')


def main():
    source = SOURCE.read_text(encoding='utf-8')
    for folder, ink in INKS:
        target_dir = REPO / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        for size in SIZES:
            path = target_dir / ('icon-%d.png' % size)
            tool = rasterise(fitted(tint(source, ink), size), size, path)
            print('%s/icon-%d.png  %s  %s' % (folder, size, ink, tool))
    return 0


if __name__ == '__main__':
    sys.exit(main())
