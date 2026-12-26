/** Original stylised mallard. Metres, +Z forward, origin on the waterline. */
export type DuckTier = "hero" | "close";
export type DuckPose = "swim" | "dabble" | "preen";
export type DuckVisualKey="dabble-dip"|"dabble-lift"|"preen-nuzzle"|"preen-release";
type P = readonly [number, number, number];
const palette = [[137,129,112],[53,71,66],[28,92,63],[228,175,59],[31,27,24],[224,216,188],[54,48,40],[55,66,109]] as const;

export function wildDuckModel(tier: DuckTier, pose: DuckPose,visual?:DuckVisualKey) {
  const positions: number[] = [], colors: number[] = [];
  const triangle = (a: P, b: P, c: P, color: number) => {
    for (const p of [a,b,c]) {
      positions.push(...p);
      colors.push(...palette[color], 255);
    }
  };
  const n = tier === "hero" ? 8 : 5, rows = tier === "hero" ? 5 : 3;
  function shape(center: P, radii: P, color: number, tilt = 0) {
    const p = (i: number, j: number): P => {
      const phi = i * Math.PI / rows, theta = j * Math.PI * 2 / n,
        x = radii[0] * Math.sin(phi) * Math.cos(theta),
        y = radii[1] * Math.cos(phi), z = radii[2] * Math.sin(phi) * Math.sin(theta);
      return [center[0]+x, center[1]+y*Math.cos(tilt)-z*Math.sin(tilt),
        center[2]+y*Math.sin(tilt)+z*Math.cos(tilt)];
    };
    for (let i=0; i<rows; i++) for (let j=0; j<n; j++) {
      const a=p(i,j), b=p(i,j+1), c=p(i+1,j), d=p(i+1,j+1);
      if (i>0) triangle(a,b,c,color);
      if (i<rows-1) triangle(b,d,c,color);
    }
  }
  shape([0,.041,-.025],[.14,.12,.28],0, pose === "dabble" ? .19 : -.10);
  shape([0,.123,-.235],[.082,.07,.114],6,.30);
  for (const side of [-1,1]) {
    shape([side*.091,.101,-.058],[.063,.088,.194],1,-.08);
    if (tier==="hero") shape([side*.132,.109,-.11],[.023,.040,.105],7,.01);
  }
  // Only the matching near stationary action can change head and neck art.
  // Do not modify the waterline/body/wing/tail or any swimming/close mesh.
  const dabbleDip=tier==="hero"&&pose==="dabble"?(visual==="dabble-dip"?.022:visual==="dabble-lift"?-.010:0):0;
  const preenDip=tier==="hero"&&pose==="preen"?(visual==="preen-nuzzle"?.016:visual==="preen-release"?-.007:0):0;
  const head: P = pose==="dabble" ? [0,.060-dabbleDip,.261] : pose==="preen" ? [.043,.220-preenDip,.023-preenDip*.35] : [0,.244,.16];
  const neck: P = pose==="dabble" ? [0,.085-dabbleDip*.4,.206] : pose==="preen" ? [.021,.184-preenDip*.35,.105] : [0,.173,.137];
  shape(neck,[.056,.083,.067],5, pose==="dabble" ? .5 : 0);
  shape(head,[.073,.073,.087],2);
  const bill: P = pose==="preen" ? [.068,.176-preenDip,-.049-preenDip*.35] : [0,head[1]-.033,head[2]+.084];
  shape(bill,[.049,.023,.070],3,pose==="dabble"? .32 : -.04);
  if (tier==="hero") for (const side of [-1,1]) {
    shape([head[0]+side*.064,head[1]+.014,head[2]+.018],[.014,.013,.016],4);
  }
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
