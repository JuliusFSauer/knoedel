"""Builds assets/img/card_wash.png: for every scorecard row a soft rectangle in that row's own
background colour, sized to cover the row NAME cell without touching the brown outlines.
Drawn semi-transparent over a row it washes the lettering out (= "grayed out").

Run from the project root:  python3 tools/make_card_wash.py
Layout numbers are in image pixels of score_card.png (it is drawn at 2x)."""
from PIL import Image
import numpy as np

SRC, OUT = 'assets/img/score_card.png', 'assets/img/card_wash.png'
X0, X1 = 34, 248              # name column interior (outline left of 26, column line right of 258)
ROW_H = 120
FEATHER_X, FEATHER_Y = 14, 9  # px over which the edge fades to transparent

def row_top(i): return 28 + ROW_H * (i - 1) if i <= 6 else 988 + ROW_H * (i - 7)
def row_range(i):
    top = row_top(i); y0, y1 = top + 8, top + ROW_H - 8
    if i == 1:  y0 = 36           # below the top border
    if i == 6:  y1 = 736          # above the section line at ~748
    if i == 13: y1 = 1812         # above the bottom line at ~1824
    return y0, y1

def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)

img = np.array(Image.open(SRC).convert('RGB')).astype(float)
lum = img[:, :, 0] * .3 + img[:, :, 1] * .59 + img[:, :, 2] * .11
W = X1 - X0
out = np.zeros((13 * ROW_H, W, 4), dtype=np.uint8)

for i in range(1, 14):
    y0, y1 = row_range(i)
    block = img[y0:y1, X0:X1].reshape(-1, 3); l = lum[y0:y1, X0:X1].reshape(-1)
    order = np.argsort(l)                                     # skip the dark lettering, keep the paper
    colour = block[order[int(len(order) * .5):int(len(order) * .85)]].mean(axis=0)
    ys = np.arange(ROW_H) + row_top(i); xs = np.arange(W) + X0
    ay = smooth((ys - y0) / FEATHER_Y) * smooth((y1 - ys) / FEATHER_Y)
    ax = smooth((xs - X0) / FEATHER_X) * smooth((X1 - xs) / FEATHER_X)
    alpha = np.outer(ay, ax)
    base = (i - 1) * ROW_H
    out[base:base + ROW_H, :, :3] = colour.astype(np.uint8)
    out[base:base + ROW_H, :, 3] = (alpha * 255).astype(np.uint8)

Image.fromarray(out, 'RGBA').save(OUT)
print('wrote', OUT, out.shape[1], 'x', out.shape[0])
