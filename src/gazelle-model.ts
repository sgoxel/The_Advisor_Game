/** Original, grounded metre-space low-poly mesh. +Z is forward, +Y is up. */
export const GAZELLE_PALETTE = [
  [183, 119, 66], [236, 209, 165], [83, 52, 37], [47, 36, 29], [161, 96, 79],
] as const;
const gazelleWalkPoses = ["walk-0","walk-1","walk-2","walk-3","walk-4","walk-5","walk-6","walk-7"] as const;
type GazelleWalkPose = typeof gazelleWalkPoses[number];
export type GazellePose = "upright" | "graze" | GazelleWalkPose;
const STRIDE_M = .64;
export function gazelleWalkPose(distanceM: number): GazelleWalkPose {
  return gazelleWalkPoses[Math.floor(Math.max(0,distanceM) / STRIDE_M * gazelleWalkPoses.length) % gazelleWalkPoses.length];
}
export type GazelleTier = "hero" | "close";
type Point = readonly [number, number, number];

/** Optional visual-only rigid/weighted part transforms for standing idle.
 * Degrees are exact curve channels; positive yaw rotates +Z towards +X. */
export type GazelleVisualAngles=Readonly<{headYaw:number;headPitch:number;earLeft:number;earRight:number;tailYaw:number;forageDipM?:number}>;
const deg=(n:number)=>n*Math.PI/180;
const limit=(n:number,max:number)=>Number.isFinite(n)?Math.max(-max,Math.min(max,n)):0;
function yawAt([x,y,z]:Point,pivot:Point,radians:number):Point{
 if(radians===0)return [x,y,z];const a=x-pivot[0],b=z-pivot[2],c=Math.cos(radians),s=Math.sin(radians);return [pivot[0]+a*c+b*s,y,pivot[2]-a*s+b*c];
}
function pitchAt([x,y,z]:Point,pivot:Point,radians:number):Point{
 if(radians===0)return [x,y,z];const a=y-pivot[1],b=z-pivot[2],c=Math.cos(radians),s=Math.sin(radians);return [x,pivot[1]+a*c+b*s,pivot[2]-a*s+b*c];
}
export function gazelleModel(tier: GazelleTier, pose: GazellePose, visual?:GazelleVisualAngles) {
  // Only explicitly supplied forage motion can alter the existing grazing mesh.
  // A generic rest/gaze visual must never lower a walking or resting animal.
  const forage=pose==="graze"&&tier==="hero"&&visual&&Number.isFinite(visual.forageDipM)?Math.max(0,Math.min(.055,visual.forageDipM!)):undefined;
  const idle=(pose==="upright"||forage!==undefined)&&tier==="hero"&&visual?{headYaw:limit(visual.headYaw,forage===undefined?45:5),headPitch:limit(visual.headPitch,2.1),earLeft:limit(visual.earLeft,4),earRight:limit(visual.earRight,3.7),tailYaw:limit(visual.tailYaw,19.8)}:undefined;
  const positions: number[] = [], colors: number[] = [], sides = tier === "hero" ? 8 : 5;
  const tri = (a: Point, b: Point, c: Point, color: number) => {
    for (const p of [a,b,c]) {
      positions.push(...p);
      colors.push(...GAZELLE_PALETTE[color], 255);
    }
  };
  type Ring = readonly [Point, number, number];
  const tube = (rings: readonly Ring[], around: number, color: number,
    profile?: (i: number) => number, transform: (p: Point) => Point = p => p) => {
    const cross = (a: Point, b: Point): Point => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const norm = (a: Point): Point => { const d = Math.hypot(...a); return [a[0]/d,a[1]/d,a[2]/d]; };
    const vertices = rings.map(([p, width, depth], i) => {
      const a = rings[Math.max(0,i-1)][0], b = rings[Math.min(i+1,rings.length-1)][0],
        d = norm([b[0]-a[0],b[1]-a[1],b[2]-a[2]]),
        u = norm(cross(Math.abs(d[0]) < .9 ? [1,0,0] : [0,0,1], d)),
        v = cross(d,u);
      return Array.from({length:around}, (_, j) => {
        const theta = (j + .5) * 2 * Math.PI / around, x = width*Math.cos(theta), y = depth*Math.sin(theta);
        return transform([p[0]+x*u[0]+y*v[0],p[1]+x*u[1]+y*v[1],p[2]+x*u[2]+y*v[2]]);
      });
    });
    for (let i=0;i<rings.length-1;i++) for (let j=0;j<around;j++) {
      const k=(j+1)%around, a=vertices[i], b=vertices[i+1], mat=profile?.(j) ?? color;
      tri(a[j],a[k],b[j],mat); tri(a[k],b[k],b[j],mat);
    }
    for (let j=0;j<around;j++) {
      const k=(j+1)%around, n=rings.length-1;
      tri(transform(rings[0][0]),vertices[0][k],vertices[0][j],color);
      tri(transform(rings[n][0]),vertices[n][j],vertices[n][k],color);
    }
  };
  const bodyProfile = (i: number) => {
    // Cross-section for a forward-pointing tube: top tan, flank stripe, belly cream.
    const down = Math.cos((i+1)*2*Math.PI/sides);
    return down > .6 ? 1 : Math.abs(down) < .25 ? 2 : 0;
  };
  tube([[[0,.665,-.51],.075,.085],[[0,.68,-.40],.135,.128],[[0,.69,-.20],.118,.141],
    [[0,.70,.12],.124,.154],[[0,.704,.35],.126,.137],[[0,.716,.43],.071,.077]],sides,0,bodyProfile);
  const tailPivot:Point=[0,.70,-.46];
  const tailTransform=idle&&idle.tailYaw!==0?(p:Point)=>yawAt(p,tailPivot,deg(idle.tailYaw*Math.max(0,Math.min(1,(-.495-p[2])/.075)))):undefined;
  tube([[[0,.70,-.46],.035,.026],[[0,.63,-.56],.022,.022],[[0,.58,-.61],.008,.008]],5,2,undefined,tailTransform);
  const walkFrame = pose === "upright" || pose === "graze" ? -1 : gazelleWalkPoses.indexOf(pose);
  for (const side of [-1,1]) {
    const x=side*.104;
    for(const front of [true,false]) {
      const z = front ? .31 : -.375, knee = z+(front ? .025 : -.055), hoof = z+(front ? .016 : .015);
      // A four-beat walk: rear-left, front-left, rear-right, front-right.
      // At most one leg swings; the other three support the body at root height.
      const beat = (side === -1 ? 0 : 2) + (front ? 1 : 0);
      const phase = walkFrame < 0 ? -1 : ((walkFrame + .5 - beat * 2 + 8) % 8) / 8;
      const swinging = phase >= 0 && phase < .25;
      const lift = swinging ? .085 * Math.sin(Math.PI * phase / .25) : 0;
      const travel = phase < 0 ? 0 : swinging ? .48 * (phase / .25 - .5) : .48 * (.5 - (phase - .25) / .75);
      tube([[[x,.023+lift,hoof+travel],.030,.027],[[x,.085+lift,hoof+travel-.01],.023,.021]],5,3);
      tube([[[x,.052+lift,hoof+travel-.01],.019,.019],[[x,.285+lift*.55,knee+travel*.58],.020,.022],
        [[x,.473,z+(front ? 0 : .065)+travel*.24],.034,.032],
        [[x*.82,.697,z],front ? .054 : .073,.063]],sides,0);
    }
  }
  const neckBase=.38, neckHeight=.737, angle=pose==="graze" ? -1.95 : 0;
  const headTransform = ([x,y,z]: Point): Point => {
    const dy=y-neckHeight, dz=z-neckBase;
    const base:Point=[x,neckHeight+dy*Math.cos(angle)+dz*Math.sin(angle)-(pose==="graze" ? .21*Math.max(0,Math.min(1,(y-.76)/.22)) : 0),neckBase-dy*Math.sin(angle)+dz*Math.cos(angle)];
    if(!idle||(!idle.headYaw&&!idle.headPitch&&!forage))return base;
    // Keep the overlapping neck base anchored in the torso. All upper neck,
    // muzzle, horn and ear parts share a smooth continuous visual transform.
    const k=Math.max(0,Math.min(1,(y-.82)/.10)),weight=k*k*(3-2*k),pivot:Point=[0,neckHeight,neckBase];
    const moved=yawAt(pitchAt(base,pivot,deg(idle.headPitch*weight)),pivot,deg(idle.headYaw*weight));
    return forage===undefined?moved:[moved[0],moved[1]-forage*weight,moved[2]];
  };
  tube([[[0,.73,.36],.091,.087],[[0,.834,.425],.066,.061],[[0,.968,.49],.049,.053],
    [[0,1.015,.556],.049,.050]],sides,0,undefined,headTransform);
  tube([[[0,1.036,.495],.046,.052],[[0,1.021,.56],.062,.065],[[0,.996,.638],.043,.046],
    [[0,.971,.711],.031,.034]],sides,1,i=>i===Math.floor(sides/2)?0:1,headTransform);
  tube([[[0,.970,.703],.028,.032],[[0,.969,.725],.022,.026]],6,3,undefined,headTransform);
  for(const side of [-1,1]){
    const earPivot:Point=[side*.035,1.056,.527],earYaw=idle?(side<0?idle.earLeft:idle.earRight):0;
    const earTransform=earYaw?(p:Point)=>headTransform(yawAt(p,earPivot,deg(earYaw*Math.max(0,Math.min(1,(Math.abs(p[0])-.06)/.045))))):headTransform;
    tube([[[side*.035,1.056,.527],.024,.025],[[side*.096,1.077,.461],.026,.019],
      [[side*.147,1.091,.404],.004,.005]],5,4,undefined,earTransform);
    tube([[[side*.04,1.073,.533],.020,.020],[[side*.055,1.163,.485],.015,.014],
      [[side*.068,1.260,.475],.010,.009],[[side*.077,1.31,.510],.002,.002]],5,3,undefined,headTransform);
    tube([[[side*.046,1.033,.582],.019,.021],[[side*.061,1.019,.606],.017,.012],
      [[side*.041,0.989,.659],.004,.004]],5,2,undefined,headTransform);
    tube([[[side*.060,1.027,.588],.010,.012],[[side*.065,1.024,.597],.008,.009]],5,3,undefined,headTransform);
  }
  // Exact ground at all four flat hoof soles; body/neck geometry never offsets the root.
  for(let i=1;i<positions.length;i+=3) if(positions[i]<.025) positions[i]=0;
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
