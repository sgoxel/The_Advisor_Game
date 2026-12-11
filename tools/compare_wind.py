"""Compare the wind captures.

Continuity: the 599.99 s and 600.01 s frames must be nearly identical (the old
implementation snapped about 148 degrees of travel there). Motion: opposite breeze
phases (0 and pi) must move the foliage clearly, proving the breeze is real.
"""
from PIL import Image
import numpy as np
import sys

OUT = r"D:/UserData/serha/Temp/opencode/wind"

def load(name):
    return np.asarray(Image.open(f"{OUT}/{name}.png").convert("RGB")).astype(np.int16)

def diff(a, b):
    d = np.abs(a - b)
    h, w, _ = a.shape
    # Interior only, so the HUD cannot contribute.
    d = d[int(h * .12):int(h * .92), int(w * .08):int(w * .92)]
    return {
        "meanAbs": float(d.mean()),
        "pctPixelsChanged": float((d.max(axis=2) > 6).mean() * 100),
        "maxAbs": int(d.max()),
    }

a = load("wrap-599_99")
b = load("wrap-600_01")
p0 = load("phase-0")
p1 = load("phase-pi")
assert a.shape == b.shape == p0.shape == p1.shape, "captures must be the same size"

wrap = diff(a, b)
motion = diff(p0, p1)
print(f"wrap 599.99 vs 600.01 : meanAbs={wrap['meanAbs']:.4f} changed={wrap['pctPixelsChanged']:.3f}% max={wrap['maxAbs']}")
print(f"opposite phases 0/pi  : meanAbs={motion['meanAbs']:.4f} changed={motion['pctPixelsChanged']:.3f}% max={motion['maxAbs']}")

ok_continuity = wrap["pctPixelsChanged"] < motion["pctPixelsChanged"] / 3
# A subtle breeze: a measurable but modest share of pixels moves between extremes.
ok_motion = motion["pctPixelsChanged"] > 0.5 and motion["maxAbs"] >= 10

print()
print(f"{'PASS' if ok_continuity else 'FAIL'}  the wrap pair is far more similar than a real phase change "
      f"({wrap['pctPixelsChanged']:.3f}% vs {motion['pctPixelsChanged']:.3f}%)")
print(f"{'PASS' if ok_motion else 'FAIL'}  foliage visibly moves between opposite breeze phases "
      f"({motion['pctPixelsChanged']:.3f}% of pixels, max channel delta {motion['maxAbs']})")
sys.exit(0 if (ok_continuity and ok_motion) else 1)
