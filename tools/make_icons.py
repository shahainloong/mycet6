"""Generate the PWA icons (pure Python, no PIL): dark tile with the sound-wave bars used in the page header.
usage: python tools/make_icons.py
"""
import os, struct, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "pwa", "icons")
BG, FG = (0x0F, 0x2A, 0x3A), (0x7F, 0xD6, 0xC6)
BARS = [(4, 10, 14), (8, 7, 17), (12, 4, 20), (16, 8, 16), (20, 11, 13)]  # x, y1, y2 on a 24 grid


def png(path, w, h, px):
    raw = b"".join(b"\x00" + bytes(px[y * w * 4:(y + 1) * w * 4]) for y in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    open(path, "wb").write(data)


def draw(size, radius_frac, content_frac):
    ss = 4  # supersampling
    S = size * ss
    px = bytearray(size * size * 4)
    r = radius_frac * S
    scale = content_frac * S / 24.0
    off = (S - 24 * scale) / 2
    sw = 2.4 * scale / 2  # half stroke width
    acc = [[0, 0, 0, 0] for _ in range(size * size)]
    for Y in range(S):
        y = Y + 0.5
        for X in range(S):
            x = X + 0.5
            # rounded-rect background mask
            cx = min(max(x, r), S - r); cy = min(max(y, r), S - r)
            if (x - cx) ** 2 + (y - cy) ** 2 > r * r:
                continue
            col = BG
            gx, gy = (x - off) / scale, (y - off) / scale
            for bx, y1, y2 in BARS:
                py = min(max(gy, y1), y2)
                if ((gx - bx) * scale) ** 2 + ((gy - py) * scale) ** 2 <= sw * sw:
                    col = FG; break
            a = acc[(Y // ss) * size + X // ss]
            a[0] += col[0]; a[1] += col[1]; a[2] += col[2]; a[3] += 255
    n = ss * ss
    for i, a in enumerate(acc):
        if a[3]:
            k = a[3] / 255
            px[i * 4:i * 4 + 4] = bytes([round(a[0] / k), round(a[1] / k), round(a[2] / k), round(a[3] / n)])
    return px


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, size, rad, content in [
        ("icon-192.png", 192, 0.22, 0.62),
        ("icon-512.png", 512, 0.22, 0.62),
        ("icon-maskable-512.png", 512, 0.0, 0.50),   # full bleed, content inside the 80% safe zone
        ("apple-touch-icon.png", 180, 0.0, 0.60),     # iOS rounds the corners itself
    ]:
        png(os.path.join(OUT, name), size, size, draw(size, rad, content))
        print("wrote", name)
