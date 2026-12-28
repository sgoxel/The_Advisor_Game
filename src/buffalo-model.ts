/** Original metre-scale buffalo preview; +Z forward, +Y up. */
const PALETTE = [[102,95,86],[75,69,63],[169,157,134],[40,37,36],[135,119,110]] as const;
export type BuffaloTier = "hero" | "close";
export type BuffaloPose = "upright" | "wallow";
type Point = readonly [number,number,number];

export function buffaloModel(tier:BuffaloTier,pose:BuffaloPose) {
  const positions: number[] = [], colors: number[] = [], sides = tier === "hero" ? 8 : 4;
  const tri = (a: Point, b: Point, c: Point, color: number) => {
    for (const p of [a,b,c]) {
      positions.push(...p);
      colors.push(...PALETTE[color], 255);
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
  const detail=tier==="hero"?6:3;
  // Curved barrel, low shoulders, heavy muzzle, wide swept-back horns.
  tube([[[0,.9,-.86],.17,.21],[[0,1.02,-.62],.34,.30],[[0,1.05,-.26],.43,.35],
    [[0,1.07,.22],.39,.34],[[0,1.11,.57],.30,.26],[[0,1.10,.68],.22,.20]],sides,0);
  tube([[[0,1.03,-.78],.055,.058],[[0,.74,-.94],.04,.041],[[0,.51,-.94],.037,.032]],detail,1);
  tube([[[0,1.12,.48],.235,.235],[[0,1.14,.75],.20,.20],[[0,1.19,.92],.165,.182]],sides,0);
  tube([[[0,1.19,.83],.147,.169],[[0,1.14,1.04],.157,.168],[[0,1.02,1.25],.149,.157]],sides,1);
  tube([[[0,1.03,1.23],.098,.145],[[0,1.02,1.34],.081,.137]],sides,3);
  for(const side of [-1,1]){
    const x=side*.24;
    for(const front of [true,false]){
      const z=front?.54:-.61;
      tube([[[x,.018,z],.084,.063],[[x,.13,z],.078,.055]],detail,3);
      tube([[[x,.09,z],.079,.056],[[x,.44,z-.046],.088,.065],
        [[x*.98,.74,z+.045],.118,.092],[[x*.87,1.01,z],.124,.123]],sides,1);
    }
    tube([[[side*.133,1.25,.943],.048,.048],[[side*.29,1.24,.858],.054,.034],
      [[side*.40,1.26,.759],.006,.006]],detail,4);
    tube([[[side*.114,1.33,.944],.095,.087],[[side*.35,1.35,.86],.084,.075],
      [[side*.56,1.39,.74],.058,.052],[[side*.70,1.45,.57],.034,.030],
      [[side*.76,1.56,.48],.010,.010]],detail,2);
    tube([[[side*.129,1.241,1.055],.022,.020],[[side*.15,1.22,1.1],.015,.018]],detail,3);
  }
  for(let i=1;i<positions.length;i+=3){
    const height=positions[i];
    positions[i]=height<.02?0:pose==="wallow"?height*.68:height;
  }
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
