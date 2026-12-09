/** Original golden-eagle-inspired low-poly art; +Z forward, feet datum, metres.
 * Wing movement and bank are baked into vertices, never fed back into flight. */
export type EagleTier = "hero" | "close";
export type EaglePose = "perch" | "launch" | "glide" | "downstroke" | "bank" | "brake";
type V = readonly [number, number, number];
type C = readonly [number, number, number];
const umber: C = [104, 66, 45], breast: C = [114, 72, 47], tawny: C = [176, 120, 66],
  head: C = [140, 95, 56], covert: C = [118, 76, 50], wing: C = [89, 61, 46],
  quill: C = [65, 46, 39], quillLight: C = [81, 54, 41], beak: C = [196, 148, 76],
  dark: C = [53, 40, 35], gold: C = [220, 158, 61], talon: C = [138, 97, 51];

export function eaglePoseForAction(action: "perch" | "takeoff" | "soar" | "land", tick: number): EaglePose {
  if (action === "perch") return "perch";
  if (action === "takeoff") return "launch";
  if (action === "land") return "brake";
  return (tick % 8 === 0 ? "downstroke" : tick % 8 < 3 ? "bank" : "glide");
}

export function highlandEagleModel(tier: EagleTier, pose: EaglePose) {
  const p: number[] = [], colors: number[] = [], feet: V[] = [];
  const hero = tier === "hero", perched = pose === "perch", landing = pose === "brake";
  const bodyY = perched ? .306 : landing ? .366 : .315;
  const headY = perched ? .513 : landing ? .434 : .374;
  const headZ = perched ? .125 : .25;
  const roll = pose === "bank" ? .189 : 0;
  const bake = ([x, y, z]: V): V => [x * Math.cos(roll) - (y - bodyY) * Math.sin(roll),
    bodyY + (y - bodyY) * Math.cos(roll) + x * Math.sin(roll), z];
  function tri(a: V, b: V, c: V, col: C) {
    for (const v of [a, b, c]) { p.push(...bake(v)); colors.push(...col, 255); }
  }
  function panel(a: V, b: V, c: V, d: V, col: C, back = col) {
    tri(a,b,c,col);tri(a,c,d,col);tri(c,b,a,back);tri(d,c,a,back);
  }
  function ovoid(center: V, radius: V, col: C, tilt = 0, n = hero ? 10 : 6, m = hero ? 5 : 3) {
    function point(i: number, j: number): V {
      const a = i * Math.PI / m, b = j * Math.PI * 2 / n;
      const y = radius[1] * Math.cos(a), z = radius[2] * Math.sin(a) * Math.sin(b);
      return [center[0] + radius[0] * Math.sin(a) * Math.cos(b),
        center[1] + y * Math.cos(tilt) - z * Math.sin(tilt), center[2] + y * Math.sin(tilt) + z * Math.cos(tilt)];
    }
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const a = point(i,j), b = point(i,j+1), c = point(i+1,j), d = point(i+1,j+1);
      if (i > 0) tri(a,b,c,col);
      if (i < m-1) tri(b,d,c,col);
    }
  }
  ovoid([0, bodyY, -.06], [.154,.157,.285], breast, perched ? -.58 : -.12);
  ovoid([0, headY - .062, headZ - .126], [.088,.105,.151], tawny, perched ? -.76 : -.36);
  ovoid([0,headY,headZ], [.102,.090,.118], head);
  const z = headZ + .092;
  const left: V = [-.046,headY-.021,z], right: V = [.046,headY-.021,z],
    crest: V = [0,headY+.027,z+.032], heel: V = [0,headY-.049,z],
    bendLeft: V = [-.021,headY-.025,z+.102], bendRight: V = [.021,headY-.025,z+.102],
    bendTop: V = [0,headY+.001,z+.103], bendBase: V = [0,headY-.043,z+.101],
    tip: V = [0,headY-.081,z+.117];
  tri(left,bendLeft,crest,beak);tri(crest,bendLeft,bendTop,beak);
  tri(right,crest,bendRight,beak);tri(crest,bendTop,bendRight,beak);
  tri(left,heel,bendLeft,beak);tri(heel,bendBase,bendLeft,beak);
  tri(right,bendRight,heel,beak);tri(heel,bendRight,bendBase,beak);
  tri(bendLeft,tip,bendTop,dark);tri(bendTop,tip,bendRight,dark);
  tri(bendLeft,bendBase,tip,dark);tri(bendRight,tip,bendBase,dark);
  const cone = (s: number, x: number, y: number, zz: number, fore: number) => {
    const toe: V = [s*x,y,zz+fore], a: V = [s*(x-.011),y,zz-.028], b: V = [s*(x+.011),y,zz-.023],
      top: V = [s*x,y+.021,zz+.008];
    tri(a,b,top,talon);tri(b,toe,top,talon);tri(toe,a,top,dark);tri(a,toe,b,dark);
    if (y === 0) feet.push(bake(toe),bake(a),bake(b));
  };
  const tail = perched ? .082 : landing ? .20 : .153;
  for (let i=0; i<(hero ? 7 : 5); i++) {
    const n=hero?7:5, w0=(i/n*2-1)*tail,w1=((i+.93)/n*2-1)*tail;
    const y = perched ? .118 : .252;
    panel([w0*.45,bodyY-.052,-.233],[w1*.45,bodyY-.052,-.233],[w1,y,-.533],[w0,y,-.537], i%2?quillLight:quill);
  }
  for (const s of [-1, 1]) {
    ovoid([s*.085,headY+.021,headZ+.050],[.018,.019,.022],dark,0,5,3);
    ovoid([s*.099,headY+.022,headZ+.058],[.007,.010,.010],gold,0,5,3);
    if (hero) ovoid([s*.105,headY+.023,headZ+.060],[.003,.005,.005],dark,0,4,2);
    if (perched) {
      ovoid([s*.121,bodyY+.012,-.113],[.076,.099,.254],wing,-.26);
      panel([s*.142,.341,-.014],[s*.191,.362,-.154],[s*.146,.114,-.482],[s*.100,.100,-.463],quill);
    } else {
      const shoulder = .376, outer = pose === "launch" ? .65 : pose === "downstroke" ? .107 : landing ? .52 : .353;
      const span = landing ? 1.025 : 1.114;
      const v=(x:number,y:number,z:number):V=>[s*x,y,z];
      const r=v(.085,shoulder,.13), rr=v(.092,shoulder-.031,-.235),
        elbow=v(.446,pose==="launch"?.598:shoulder+.023,.155), trailing=v(.435,shoulder-.019,-.253),
        wrist=v(.799,outer+.021,-.037), wRear=v(.709,outer-.021,-.289);
      panel(r,elbow,trailing,rr,covert,wing);
      panel(elbow,wrist,wRear,trailing,wing,quill);
      const count=hero?7:5;
      for(let i=0;i<count;i++){
        const t=i/count,u=(i+.84)/count;
        const base=(f:number)=>v(.799-(.799-.532)*f,outer+.021-.030*f,-.037-.321*f);
        const reach=span-.286*t, y=outer-.028*t;
        panel(base(t),v(reach,y,-.121-.310*t),v(reach-.018,y-.007,-.188-.305*t),base(u),i%2?quillLight:quill);
      }
    }
    const footY = perched || pose === "launch" ? 0 : landing ? .028 : .143;
    const zFoot = perched ? .058 : landing ? .168 : .03;
    ovoid([s*.076,(footY+bodyY-.094)/2,zFoot-.029],[.026,(bodyY-.106-footY)/2,.036],talon,0,5,3);
    for (const dx of [-.026, 0, .026]) cone(s,.076+dx,footY,zFoot,hero?.082:.073);
    cone(s,.076,footY,zFoot-.024,-.067);
  }
  return { positions: new Float32Array(p), colors: new Uint8Array(colors), triangles: p.length/9, feet };
}
