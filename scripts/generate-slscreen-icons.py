#!/usr/bin/env python3
"""Generate SLScreen Crystal Aqua icon suite from a 2048x2048 supersampled render."""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PNG_DIR = ROOT / "icons" / "icons" / "png"
WIN_ICO = ROOT / "icons" / "icons" / "win" / "icon.ico"
PUBLIC_PNG = ROOT / "public" / "openscreen.png"

SIZE = 2048
PNG_SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def render_master() -> Image.Image:
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    # 1. Diagonal Crystal Aqua gradient (deep ocean -> cyan -> aqua)
    grad = Image.new("RGBA", (SIZE, SIZE))
    px = grad.load()
    stops = [
        (0.00, (6, 35, 59)),     # #06233B Deep Ocean
        (0.45, (8, 114, 152)),   # #087298 Ocean Cyan
        (0.82, (6, 182, 212)),   # #06B6D4 Crystal Aqua
        (1.00, (103, 232, 249)), # #67E8F9 Ice Aqua
    ]

    def sample_stop(t: float) -> tuple[int, int, int]:
        t = max(0.0, min(1.0, t))
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t0 <= t <= t1:
                u = (t - t0) / (t1 - t0)
                return (
                    int(lerp(c0[0], c1[0], u)),
                    int(lerp(c0[1], c1[1], u)),
                    int(lerp(c0[2], c1[2], u)),
                )
        return stops[-1][1]

    # Build fast 512x512 gradient then upscale smoothly
    small = 512
    g_small = Image.new("RGBA", (small, small))
    spx = g_small.load()
    for y in range(small):
        for x in range(small):
            nx = x / (small - 1)
            ny = y / (small - 1)
            # Bottom-left deep ocean to top-right luminous aqua
            t = 0.58 * nx + 0.42 * (1.0 - ny)
            # Subtle radial crystal bloom near center-top
            dx = nx - 0.54
            dy = ny - 0.32
            bloom = max(0.0, 1.0 - math.hypot(dx, dy) * 1.45) * 0.16
            r, g, b = sample_stop(t + bloom)
            spx[x, y] = (r, g, b, 255)
    grad = g_small.resize((SIZE, SIZE), Image.Resampling.BICUBIC)

    # 2. Squircle rounded mask with clean margin
    margin = int(SIZE * 0.065)
    radius = int(SIZE * 0.225)
    mask = Image.new("L", (SIZE, SIZE), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle(
        [margin, margin, SIZE - margin, SIZE - margin],
        radius=radius,
        fill=255,
    )

    squircle = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    squircle.paste(grad, (0, 0), mask)

    # 3. Soft glass sheen along the top half
    sheen = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(sheen)
    sdraw.ellipse(
        [int(SIZE * 0.02), -int(SIZE * 0.26), int(SIZE * 0.98), int(SIZE * 0.50)],
        fill=(224, 249, 255, 42),
    )
    sheen = sheen.filter(ImageFilter.GaussianBlur(radius=42))
    sheen_masked = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sheen_masked.paste(sheen, (0, 0), mask)
    squircle = Image.alpha_composite(squircle, sheen_masked)

    # 4. Crisp inner specular rim
    rim = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rim)
    rdraw.rounded_rectangle(
        [margin + 12, margin + 12, SIZE - margin - 12, SIZE - margin - 12],
        radius=radius - 10,
        outline=(207, 250, 254, 95),
        width=16,
    )
    squircle = Image.alpha_composite(squircle, rim)
    canvas = Image.alpha_composite(canvas, squircle)

    # 5. Studio capture frame (frosted dark glass viewport card)
    fx0, fy0 = int(SIZE * 0.20), int(SIZE * 0.24)
    fx1, fy1 = int(SIZE * 0.80), int(SIZE * 0.76)
    frad = int(SIZE * 0.085)

    # Drop shadow beneath viewport
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    shdraw = ImageDraw.Draw(shadow)
    shdraw.rounded_rectangle(
        [fx0, fy0 + 26, fx1, fy1 + 26],
        radius=frad,
        fill=(3, 18, 32, 130),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=46))
    canvas = Image.alpha_composite(canvas, shadow)

    # Frosted dark glass body
    frame_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(frame_layer)
    fdraw.rounded_rectangle(
        [fx0, fy0, fx1, fy1],
        radius=frad,
        fill=(7, 28, 46, 215),
        outline=(165, 243, 252, 200),
        width=24,
    )
    canvas = Image.alpha_composite(canvas, frame_layer)

    # 6. Luminous cyan aperture ring + crisp play prism in center
    cx, cy = SIZE // 2, SIZE // 2
    ring_r = int(SIZE * 0.148)

    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse(
        [cx - ring_r - 22, cy - ring_r - 22, cx + ring_r + 22, cy + ring_r + 22],
        fill=(34, 211, 238, 120),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=54))
    canvas = Image.alpha_composite(canvas, glow)

    center_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(center_layer)
    cdraw.ellipse(
        [cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r],
        fill=(14, 165, 200, 235),
        outline=(236, 254, 255, 245),
        width=22,
    )

    # Centered studio play triangle shifted slightly right for optical balance
    tri_s = int(SIZE * 0.068)
    tri_offset = int(SIZE * 0.012)
    triangle = [
        (cx - int(tri_s * 0.62) + tri_offset, cy - int(tri_s * 0.88)),
        (cx - int(tri_s * 0.62) + tri_offset, cy + int(tri_s * 0.88)),
        (cx + int(tri_s * 1.02) + tri_offset, cy),
    ]
    cdraw.polygon(triangle, fill=(255, 255, 255, 250))

    # 7. Coral-red REC indicator dot in upper-right corner of the viewport
    rec_x = fx1 - int(SIZE * 0.075)
    rec_y = fy0 + int(SIZE * 0.075)
    rec_r = int(SIZE * 0.036)

    rec_glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    rgdraw = ImageDraw.Draw(rec_glow)
    rgdraw.ellipse(
        [rec_x - rec_r - 18, rec_y - rec_r - 18, rec_x + rec_r + 18, rec_y + rec_r + 18],
        fill=(255, 77, 109, 175),
    )
    rec_glow = rec_glow.filter(ImageFilter.GaussianBlur(radius=28))
    canvas = Image.alpha_composite(canvas, rec_glow)

    cdraw.ellipse(
        [rec_x - rec_r, rec_y - rec_r, rec_x + rec_r, rec_y + rec_r],
        fill=(255, 77, 109, 255),
        outline=(255, 228, 234, 230),
        width=8,
    )

    canvas = Image.alpha_composite(canvas, center_layer)
    return canvas


def main() -> None:
    master = render_master()
    PNG_DIR.mkdir(parents=True, exist_ok=True)
    WIN_ICO.parent.mkdir(parents=True, exist_ok=True)

    for sz in PNG_SIZES:
        resized = master.resize((sz, sz), Image.Resampling.LANCZOS)
        out = PNG_DIR / f"{sz}x{sz}.png"
        # Save as 8-bit RGBA non-interlaced PNG (required by generate-appx-assets.mjs)
        resized.save(out, format="PNG", optimize=True)

    master.resize((512, 512), Image.Resampling.LANCZOS).save(
        PUBLIC_PNG, format="PNG", optimize=True
    )
    master.save(WIN_ICO, format="ICO", sizes=ICO_SIZES)
    print(f"Generated {len(PNG_SIZES)} PNG icons, {WIN_ICO.name}, and {PUBLIC_PNG.name}")


if __name__ == "__main__":
    main()
