"""Check actual raster A/B/C ground samples, not just analytical card rays."""
import json, math, statistics, sys
from pathlib import Path
from PIL import Image

folder = Path(sys.argv[1])
run = json.loads((folder / "receipt.json").read_text())
report = {}
for hour in ("9", "15", "0", "20"):
    shots = [Image.open(folder / f"time-{hour}-{mode}.png").convert("RGB")
             for mode in ("cutout", "solid-control", "empty-control")]
    assert len({img.size for img in shots}) == 1
    def luminance(im,x,y):
        return statistics.median(sum(c*w for c,w in zip(im.getpixel((x+i,y+j)), [.2126,.7152,.0722]))
                                 for i in [-1,0,1] for j in [-1,0,1])
    rows = {}
    for sample in run["stages"][hour]["ground"]:
        x,y = map(round,sample["screen"])
        a,b,c = [luminance(img,x,y) for img in shots]
        rows[(sample["i"],sample["j"])] = {**sample,"cut":a,"solid":b,"empty":c,
                                           "opening":a-b,"shade":c-a,"fullShade":c-b}
    r = {"counts":{name:sum(v["label"]==name for v in rows.values()) for name in ["gap","edge","occluded","outside"]}}
    if hour != "20":
        gate = 2.5 if hour=="0" else 4.0
        gap = [s for s in rows.values() if s["label"]=="gap" and s["opening"]>=gate and
               s["fullShade"]>=gate and s["shade"]<=max(2.5,.4*s["fullShade"])]
        dark = [s for s in rows.values() if s["label"]=="occluded" and s["shade"]>=gate and
                s["fullShade"]>=gate and abs(s["opening"])<=max(2.5,.4*s["fullShade"])]
        get = lambda x,y:rows.get((x,y))
        pairs = [(a,b) for a in gap for dx,dz in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1))
                 if (b:=get(a["i"]+dx,a["j"]+dz)) in dark]
        r.update({"passed":bool(pairs),"measuredGapCount":len(gap),"measuredShadeCount":len(dark),
                  "neighborWitness": sorted(pairs,key=lambda p:-(p[0]["opening"]+p[1]["shade"]))[:1]})
    else:
        ground = [max(abs(s["cut"]-s["empty"]), abs(s["solid"]-s["empty"])) for s in rows.values()]
        r.update({"passed":bool(ground) and statistics.median(ground)<=1 and sum(diff>3 for diff in ground)<=.02*len(ground),
                  "tested":len(ground),"medianShift":statistics.median(ground) if ground else None})
    report[hour] = r
report["passed"] = all(report[h]["passed"] for h in ("9","15","0","20"))
(folder / "shadow-pixels.json").write_text(json.dumps(report, indent=2)+"\n")
print(json.dumps(report, indent=2))
sys.exit(0 if report["passed"] else 1)
