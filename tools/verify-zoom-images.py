"""Stable-ground CIELAB DeltaE76 and new block-edge gate for adjacent zoom frames.

Pairs retain focus and differ by 0.2% in scale. UI/props are excluded at capture;
the right-centre crop avoids the phone sidebar, compass and coordinate badge.
An 8px box filter permits small geometry/detail motion. DeltaE76 is a perceptual
Lab metric: mean <=2, p95 <=5 and no newly strengthened tile/block edge >3 Lab
units. Sparse moving vector contours are measured by crop area so a few dashed
border/road pixels cannot dominate the ratio; unmatched contour area must stay
below 0.5% of the crop. The historical green->pale-green replacement is tens of
Lab units.
"""
import json,sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

def lab(rgb):
    c=rgb/255.0
    linear=np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
    xyz=linear @ np.array([[.4124564,.2126729,.0193339],[.3575761,.7151522,.1191920],[.1804375,.0721750,.9503041]])
    xyz=xyz/np.array([.95047,1,1.08883])
    f=np.where(xyz>(6/29)**3,np.cbrt(xyz),xyz/(3*(6/29)**2)+4/29)
    return np.stack([116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])],axis=-1)

def ground(file):
    image=Image.open(file).convert('RGB')
    w,h=image.size
    image=image.crop((int(w*.55),int(h*.25),int(w*.82),int(h*.59))).filter(ImageFilter.BoxBlur(4))
    return lab(np.asarray(image,dtype=float))

def edges(a):
    return max(float(np.percentile(np.linalg.norm(np.diff(a,axis=axis),axis=2),99)) for axis in [0,1])

def contour(a):
    mask=np.zeros(a.shape[:2],dtype=bool)
    for axis in [0,1]:
        strong=np.linalg.norm(np.diff(a,axis=axis),axis=2)>2
        if axis==0: mask[:-1]|=strong; mask[1:]|=strong
        else: mask[:,:-1]|=strong; mask[:,1:]|=strong
    return mask

def expand(mask):
    return np.asarray(Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(17)))>0

def measure_pair(a, b):
    d=np.linalg.norm(a-b,axis=2)
    ca,cb=contour(a),contour(b)
    near_a,near_b=expand(ca),expand(cb)
    # Mask existing shore/relief/vector contours in the color gate, retaining
    # the independent tests for new contour area and increased edge contrast.
    stable=~near_a
    stable_fraction=float(stable.mean())
    mismatch=max(float((cb&~near_a).mean()),float((ca&~near_b).mean()))
    new_edge=float(max(0,edges(b)-edges(a)))
    result={'meanDeltaE76':None,'p95DeltaE76':None,'stableGroundFraction':stable_fraction,
            'contourMismatchFraction':mismatch,'newEdgeContrast':new_edge,'passed':False}
    if stable_fraction<0.4:
        # Missing color evidence fails the gate, but preserve other pairs'
        # metrics instead of aborting before writing the artifact.
        return {**result,'failureReason':'insufficient-stable-ground'}
    mean=float(d[stable].mean())
    p95=float(np.percentile(d[stable],95))
    return {**result,'meanDeltaE76':mean,'p95DeltaE76':p95,
            'passed':mean<=2 and p95<=5 and new_edge<=3 and mismatch<=0.005}

if sys.argv[1:] == ['--self-test']:
    rich=lab(np.full((40,40,3),[55,88,66],dtype=float))
    pale=lab(np.full((40,40,3),[155,168,125],dtype=float))
    blocks=rich.copy(); blocks[:,20:]=pale[:,20:]
    palette=measure_pair(rich,pale)
    edge=measure_pair(rich,blocks)
    dense=rich.copy(); dense[:,::2]=pale[:,::2]
    unscorable=measure_pair(dense,dense)
    assert palette['meanDeltaE76']>20 and not palette['passed']
    assert edge['newEdgeContrast']>3 and not edge['passed']
    assert unscorable['failureReason']=='insufficient-stable-ground' and not unscorable['passed']
    assert unscorable['meanDeltaE76'] is None and measure_pair(rich,rich)['passed']
    print(json.dumps({'historicalPaletteFixtureDeltaE76':palette['meanDeltaE76'],
                      'newBlockEdge':edge['newEdgeContrast'],'rejected':True}))
    sys.exit(0)

results=[]
for file in sys.argv[1:]:
    for pair in json.loads(Path(file).read_text()):
        def retained_image(frame):
            path=Path(frame['file'])
            retained=Path(file).parent/path.name
            return retained if retained.exists() else path
        before=retained_image(pair['before'])
        after=retained_image(pair['after'])
        result=measure_pair(ground(before),ground(after))
        results.append({'fixture':pair['fixture'],'height':pair['before']['height'],
                        'before':str(before),'after':str(after),**result})
Path('test-results/zoom-metrics.json').write_text(json.dumps(results,indent=2))
failed=[r for r in results if not r['passed']]
means=[r['meanDeltaE76'] for r in results if r['meanDeltaE76'] is not None]
print(json.dumps({'pairs':len(results),'failed':failed,'worstMean':max(means,default=None)},indent=2))
if failed or not results: sys.exit(1)
