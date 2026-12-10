"""Validate matrix coverage before running the unchanged perceptual verifier."""
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image

BIOMES = ("forest", "coast", "grassland", "desert", "snow")
ANCHORS = [
    "wrap-west", "wrap-east", "north", "south", "desktop-country-before",
    "desktop-country-after", "desktop-handoff", "desktop-globe",
]

def fail(message):
    raise SystemExit(f"Zoom evidence incomplete: {message}")

def read_json(path):
    if not path.is_file():
        fail(f"missing {path}")
    return json.loads(path.read_text())

def pair_map(pairs):
    result = {name: [] for name in BIOMES}
    for pair in pairs:
        name = pair["fixture"]
        if name not in result:
            fail(f"unknown fixture {name}")
        heights = (pair["before"]["height"], pair["after"]["height"])
        if not all(isinstance(height, (int, float)) and math.isfinite(height) for height in heights):
            fail(f"nonfinite screenshot heights for {name}")
        before, after = heights
        if not 0 < before < after or not math.isclose(after / before, 1.001 / .999, rel_tol=1e-10):
            fail(f"invalid paired height gap for {name}")
        if result[name] and result[name][-1][0] >= before:
            fail(f"duplicate or unsorted height for {name}")
        result[name].append(heights)
    return result

def check_png(directory, name, raw, expected_size):
    if Path(raw).name != name:
        fail(f"expected image {name}, reported {raw}")
    image = directory / name
    if not image.is_file():
        fail(f"missing {image}")
    with Image.open(image) as opened:
        if opened.format != "PNG" or opened.size != expected_size:
            fail(f"{name} unexpectedly {opened.format} {opened.size}")
        opened.verify()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path)
    parser.add_argument("backend", choices=("webgl2", "webgpu"))
    # Coverage validation is always followed by the original pixel gate.
    args = parser.parse_args()
    def part(name):
        folder = args.artifacts / f"zoom-evidence-{args.backend}-{name}" / f"zoom-{args.backend}"
        manifest = read_json(folder / "part.json")
        if manifest.get("backend") != args.backend or manifest.get("fixturePart") != name:
            fail(f"artifact identity {name}")
        pairs = read_json(folder / "pairs.json")
        if manifest.get("count") != len(pairs):
            fail(f"artifact pair count {name}")
        return folder, manifest, pairs
    _, warm, warm_pairs = part("warm")
    if warm["anchors"] != ANCHORS:
        fail("full warm traversal omitted a positional control")
    canonical = pair_map(warm_pairs)
    if any(not pairs for pairs in canonical.values()):
        fail("full warm traversal omitted a biome")
    files = []
    for name in BIOMES:
        folder, manifest, pairs = part(name)
        if any(pair["fixture"] != name for pair in pairs):
            fail(f"unexpected fixture in {name}")
        if pair_map(pairs)[name] != canonical[name]:
            fail(f"isolated {name} must match every warmed transition")
        for i, pair in enumerate(pairs):
            before_time, after_time = (pair[side].get("displayTime") for side in ("before","after"))
            if not before_time or before_time != after_time:
                fail(f"unmatched game time {name} {i}")
            for side in ("before", "after"):
                check_png(folder, f"{name}-{i}-{side}.png", pair[side]["file"], (390, 844))
        anchors = [f"{anchor}.png" for anchor in ANCHORS] if name == "forest" else []
        if [Path(anchor).name for anchor in manifest["anchors"]] != anchors:
            fail(f"positional anchors for {name}")
        for anchor in anchors:
            check_png(folder, anchor, anchor, (1440, 900) if anchor.startswith("desktop-") else (390, 844))
        files.append(str(folder / "pairs.json"))
    print(f"{args.backend}: {len(warm_pairs)} paired transitions, {len(ANCHORS)} positional anchors", flush=True)
    Path("test-results").mkdir(exist_ok=True)
    subprocess.run([sys.executable, str(Path(__file__).with_name("verify-zoom-images.py")), "--self-test"], check=True)
    subprocess.run([sys.executable, str(Path(__file__).with_name("verify-zoom-images.py")), *files], check=True)
if __name__ == "__main__":
    main()
