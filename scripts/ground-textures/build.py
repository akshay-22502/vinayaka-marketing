"""Draws the ground textures for the cut-away sections (components/site/GroundCut.tsx).

Each file is one layer seen from the side and repeats seamlessly left to right.
Needs numpy, scipy and opencv-python-headless. Run: python3 scripts/ground-textures/build.py
"""
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / "public" / "ground"
W = 1600


def rgb(hex_):
    return np.array([int(hex_[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float32)


def noise(h, w, sigma, seed):
    """Smooth noise around 0, periodic left to right."""
    n = np.random.default_rng(seed).normal(size=(h, w)).astype(np.float32)
    n = gaussian_filter(n, sigma, mode=("nearest", "wrap"))
    return n / (n.std() + 1e-6)


def save(name, img, quality=74):
    OUT.mkdir(parents=True, exist_ok=True)
    out = np.clip(img, 0, 255).astype(np.uint8)
    cv2.imwrite(str(OUT / f"{name}.webp"), out[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, quality])


def stones(h, size, colours, seed, gap="#4a4138", gap_width=1.9, squash=1.15, contrast=1.0):
    """Packed angular stones: a wrapped Voronoi pattern, each cell lit as a tilted facet."""
    rng = np.random.default_rng(seed)
    cols, rows = round(W / (size * squash)), int(h / size) + 3
    gx, gy = np.meshgrid(np.arange(cols), np.arange(rows))
    px = ((gx + rng.uniform(-0.42, 0.42, gx.shape) + 0.5 * (gy % 2)) * (W / cols)).ravel() % W
    py = ((gy - 1 + rng.uniform(-0.42, 0.42, gx.shape)) * size).ravel()
    pts = np.stack([px / squash, py], 1)
    shift = np.array([W / squash, 0])
    tree = cKDTree(np.concatenate([pts - shift, pts, pts + shift]))
    yy, xx = np.mgrid[0:h, 0:W].astype(np.float32)
    # Roughen the straight Voronoi edges.
    jx, jy = noise(h, W, 3, seed + 1) * size * 0.035, noise(h, W, 3, seed + 2) * size * 0.035
    q = np.stack([((xx + jx) / squash).ravel(), (yy + jy).ravel()], 1)
    dist, idx = tree.query(q, k=2)
    edge = (dist[:, 1] - dist[:, 0]).reshape(h, W)
    cell = idx[:, 0] % len(pts)
    centre = tree.data[idx[:, 0]]
    off = (q - centre).reshape(h, W, 2) / size
    n = len(pts)
    base = np.stack([rgb(c) for c in colours])[rng.integers(0, len(colours), n)]
    base = base * rng.uniform(0.86, 1.12, (n, 1))
    img = base[cell].reshape(h, W, 3)
    tilt = rng.normal(0, 0.35, (n, 2))[cell].reshape(h, W, 2)
    light = -(off[..., 0] * (0.35 + tilt[..., 0]) + off[..., 1] * (0.85 + tilt[..., 1]))
    img = img * (1 + 0.42 * contrast * light)[..., None]
    img *= (1 + 0.05 * noise(h, W, 1.0, seed + 3) + 0.05 * noise(h, W, 6, seed + 4))[..., None]
    mask = np.clip((edge - gap_width * 0.4) / gap_width, 0, 1)[..., None]
    return rgb(gap) * (1 - mask) + img * mask


def graded(h, size, fines, colours, seed, **kw):
    """Crushed stone as it is delivered: larger stones with smaller ones filling the gaps between them."""
    small = stones(h, fines, colours, seed + 50, gap="#5b5146", gap_width=1.2, contrast=0.8) * 0.86
    big = stones(h, size, colours, seed, **kw)
    rng = np.random.default_rng(seed + 90)
    keep = gaussian_filter((rng.random((h, W)) > 0.5).astype(np.float32), 9, mode=("nearest", "wrap"))
    mask = np.clip((keep - 0.497) * 110, 0, 1)[..., None]
    return small * (1 - mask) + big * mask


def earth(h, base, dark, seed, pebbles=60, pebble_colours=("#b59a7c", "#8d745a", "#6d5744")):
    """Soil: mottled earth with a few half-buried pebbles and faint bedding lines."""
    rng = np.random.default_rng(seed)
    t = 0.5 + 0.2 * noise(h, W, (5, 40), seed) + 0.16 * noise(h, W, 14, seed + 1) + 0.1 * noise(h, W, 1.2, seed + 2)
    t = np.clip(t, 0, 1)[..., None]
    img = rgb(dark) * (1 - t) + rgb(base) * t
    img = img * (1 + 0.05 * noise(h, W, 0.7, seed + 3))[..., None]
    for _ in range(pebbles):
        x, y, r = rng.uniform(0, W), rng.uniform(0, h), rng.uniform(2.5, 11)
        colour = rgb(pebble_colours[rng.integers(len(pebble_colours))]) * rng.uniform(0.8, 1.1)
        axes, angle = (r * rng.uniform(1.1, 1.8), r * rng.uniform(0.6, 0.9)), rng.uniform(-25, 25)
        for wrap in (-W, 0, W):
            if not -40 < x + wrap < W + 40:
                continue
            c = (x + wrap, y)
            cv2.ellipse(img, ((c[0], c[1] + 1.6), (axes[0] * 2 + 2, axes[1] * 2 + 2), angle), tuple(map(float, rgb(dark) * 0.7)), -1, cv2.LINE_AA)
            cv2.ellipse(img, (c, (axes[0] * 2, axes[1] * 2), angle), tuple(map(float, colour)), -1, cv2.LINE_AA)
            cv2.ellipse(img, ((c[0] - r * 0.15, c[1] - r * 0.2), (axes[0] * 1.3, axes[1] * 1.1), angle), tuple(map(float, np.minimum(colour * 1.14, 255))), -1, cv2.LINE_AA)
    return img


def asphalt():
    img = stones(120, 8, ["#3b4048", "#474c55", "#30343b", "#565b63"], 11, gap="#1b1d21", gap_width=1.6, contrast=0.8)
    img[:7] = img[:7] * 0.45 + rgb("#23262b") * 0.55  # the worn running surface
    save("asphalt", img)


def grass():
    """Transparent-topped turf is drawn as earth with a dense root and blade fringe."""
    h = 110
    img = earth(h, "#6b4a30", "#432b1b", 31, 40)
    rng = np.random.default_rng(32)
    for _ in range(9000):
        x, base = rng.uniform(0, W), rng.uniform(16, 34)
        top = base - rng.uniform(12, 32)
        colour = rgb(["#5f7a35", "#7a9444", "#4b6329", "#8fa75a"][rng.integers(4)]) * rng.uniform(0.75, 1.1)
        lean = rng.uniform(-6, 6)
        for wrap in (-W, 0, W):
            if -10 < x + wrap < W + 10:
                cv2.line(img, (int(x + wrap), int(base)), (int(x + wrap + lean), int(max(top, 0))), tuple(map(float, colour)), 1, cv2.LINE_AA)
    for _ in range(700):
        x, y = rng.uniform(0, W - 8), rng.uniform(30, 80)
        cv2.line(img, (int(x), int(y)), (int(x + rng.uniform(-7, 7)), int(y + rng.uniform(6, 22))), tuple(map(float, rgb("#a98a66") * rng.uniform(0.6, 1))), 1, cv2.LINE_AA)
    save("topsoil", img)


def water():
    h = 170
    d = np.linspace(0, 1, h)[:, None, None]
    img = rgb("#4d86a8") * (1 - d) + rgb("#173a58") * d
    ripples = noise(h, W, (1.6, 42), 41) * np.exp(-np.linspace(0, 7, h))[:, None]
    img = img + (ripples * 26)[..., None] + (noise(h, W, (30, 60), 42) * 4)[..., None]
    img[:3] = rgb("#cfe3ee")
    save("water", img, 70)


def waste():
    img = stones(200, 26, ["#6f6a60", "#8a8374", "#565248", "#9a9384", "#5d6a70", "#7b5d48"], 51, gap="#26221d", gap_width=3, squash=1.9)
    save("waste", img * (0.92 + 0.08 * noise(200, W, 20, 52)[..., None]))


def blocks():
    """Modular facing blocks, two courses."""
    h, bw, bh = 200, 160, 100
    img = np.tile(rgb("#8f9399"), (h, W, 1)).astype(np.float32)
    img *= (1 + 0.05 * noise(h, W, 1.0, 61) + 0.05 * noise(h, W, 9, 62))[..., None]
    rng = np.random.default_rng(63)
    for row in range(2):
        for col in range(-1, W // bw + 1):
            x, y = col * bw + (bw // 2 if row else 0), row * bh
            tone = np.random.default_rng(row * 50 + col % (W // bw)).uniform(0.88, 1.08)
            x0, x1 = max(x, 0), min(x + bw, W)
            if x1 > x0:
                img[y : y + bh, x0:x1] *= tone
                img[y : y + 4, x0:x1] *= 1.14
                img[y + bh - 5 : y + bh, x0:x1] *= 0.5
            for edge in (x, x + 1, x + 2):
                if 0 <= edge < W:
                    img[y : y + bh, edge] *= 0.5
    save("blocks", img)


def geocell():
    """Cell walls in copper strip, filled with stone."""
    h = 130
    img = stones(h, 13, ["#a89c8c", "#c2b7a6", "#8d8172", "#b3a794"], 71)
    for x in range(0, W, 80):
        for dx in range(-9, 14):
            k = (x + dx) % W
            if -3 <= dx <= 3:
                img[:, k] = rgb("#d97a3a") * (1.12 - 0.07 * (dx + 3))
            elif dx > 3:
                img[:, k] *= 0.62 + 0.03 * dx
    img[:4], img[-4:] = rgb("#d97a3a") * 1.05, rgb("#a8531a")
    save("geocell", img)


def strips():
    """The thin layers, enlarged so they can be seen: geogrid ribs, fibre fabric, black liner."""
    h = 16
    grid = np.zeros((h, 320, 3), np.float32) + rgb("#e08a4c")
    y = np.linspace(-1, 1, h)[:, None]
    grid *= (1.1 - 0.32 * y**2 - 0.12 * y)[..., None]
    for x in range(0, 320, 32):
        grid[:, x : x + 9] = rgb("#f0a76d") * (1.08 - 0.3 * y**2)[..., None]  # junctions
        grid[:, x + 9 : x + 11] *= 0.7
    save("geogrid", grid, 90)

    fibre = np.zeros((h, 640, 3), np.float32) + rgb("#f1d3b8")
    rng = np.random.default_rng(81)
    for _ in range(1500):
        x, yy = rng.uniform(0, 640), rng.uniform(0, h)
        cv2.line(fibre, (int(x), int(yy)), (int(x + rng.uniform(-26, 26)), int(yy + rng.uniform(-4, 4))), tuple(map(float, rgb(["#d97a3a", "#fff1e2", "#c0652a", "#f3b98c"][rng.integers(4)]))), 1, cv2.LINE_AA)
    save("geotextile", fibre, 88)

    liner = np.zeros((h, 640, 3), np.float32) + rgb("#14161a")
    liner += (rgb("#5a6270") * np.exp(-(((np.arange(h) - 3.5) / 1.6) ** 2))[:, None])[:, None]
    liner[-2:] = rgb("#d97a3a")
    save("geomembrane", liner, 90)


if __name__ == "__main__":
    asphalt()
    save("aggregate", graded(260, 15, 7.5, ["#b9b3a9", "#cfc9be", "#9d968b", "#aaa39a", "#8c867d", "#c4b8a6"], 21))
    save("ballast", stones(260, 34, ["#8f8e8c", "#a8a6a2", "#777674", "#999187", "#b4b0a8"], 25, gap="#2b2825", gap_width=3.0))
    save("soil", earth(420, "#7d5433", "#4b2f1c", 27, 120))
    save("clay", earth(200, "#a8653b", "#7c4425", 29, 14))
    save("fill", stones(240, 11, ["#b08f6a", "#c4a37c", "#9a7a58", "#a5875f", "#8a6d4d"], 23, gap="#5a432e", gap_width=1.8, contrast=0.7))
    grass()
    water()
    waste()
    blocks()
    geocell()
    strips()
