"""Verify the canonical Site screenshot receipt for either renderer."""
import argparse
import json
from pathlib import Path

from PIL import Image


def verify(root: Path, engine: str) -> None:
    records = json.loads((root / "capture.json").read_text())
    profiles = {"fullhd-landscape": (1920, 1080), "fullhd-portrait": (1080, 1920)}
    phases = ("ruin-1000", "ruin-local", "ruin-inspection",
              "critical-1000", "critical-local", "critical-inspection")
    expected = [(profile, f"sites-{profile}-{phase}.png")
                for profile in profiles for phase in phases]

    def check(ok: bool, why: str) -> None:
        if not ok:
            raise ValueError(why)

    check([r["file"] for r in records] == [name for _, name in expected],
          "missing, duplicate, out-of-order, or unexpected Site capture")
    for record, (profile, name) in zip(records, expected, strict=True):
        check(record["profile"] == profile, f"{name}: unexpected profile")
        check(record["ready"] and record["settled"] and record["pending"] == 0
              and record["postCaptureReadiness"]["consistent"],
              f"{name}: world/HUD not consistently settled throughout readback")
        check(record["backend"] == record["requestedRenderer"] == engine
              and not record["webgpuFellBack"], f"{name}: renderer mismatch or fallback")
        if engine == "webgpu":
            check(record["launcherProfile"] == "site-webgpu-swiftshader",
                  f"{name}: missing native WebGPU launcher")
        check(not (record["error"] or record["pageErrors"] or record["consoleErrors"]),
              f"{name}: browser reported an error")
        with Image.open(root / name) as image:
            check(image.format == "PNG" and image.size == profiles[profile],
                  f"{name}: incorrect PNG format or dimensions")
            image.verify()
    print(f"Site evidence PASS: {len(records)} settled {engine} PNGs without fallback")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("engine", choices=("webgl2", "webgpu"))
    inputs = parser.parse_args()
    verify(inputs.root, inputs.engine)
