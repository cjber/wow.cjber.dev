"""Draw the paper staining behind peon.gg: a seamless transparent tile of brown noise.

Usage: uvx --with numpy --with pillow python scripts/tools-data/paper.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "peon" / "paper.webp"
SIZE = 720
BROWN = (107, 64, 20)

rng = np.random.default_rng(7)
frequency = np.hypot(np.fft.fftfreq(SIZE)[:, None], np.fft.fftfreq(SIZE)[None, :]) * SIZE


def noise(power, lowest):
    """Noise shaped in the frequency domain, so the tile repeats without a seam."""
    spectrum = np.fft.fft2(rng.standard_normal((SIZE, SIZE))) / np.maximum(frequency, lowest) ** power
    spectrum[0, 0] = 0
    value = np.real(np.fft.ifft2(spectrum))
    return value / value.std()


stain = noise(1.9, 3)
grain = noise(0.7, 40)
tile = np.empty((SIZE, SIZE, 4), np.uint8)
tile[..., :3] = BROWN
tile[..., 3] = np.clip(0.085 + 0.055 * stain + 0.018 * grain, 0, 0.34) * 255
Image.fromarray(tile, "RGBA").save(OUT, quality=40, alpha_quality=45, method=6)
