/** Household yard art only. Placement authority stays with the native
 * frontage receipt; these models cannot create or enlarge a slot. */
type V=readonly [number,number,number];
type Band=0|1|2;
type Builder=Readonly<{
 box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:V,band?:Band):void;
 quad(a:V,b:V,c:V,d:V,rgb:V,band?:Band):void;
}>;
export const HOUSEHOLD_FRONTAGE_ART={
 "provision-crates":{sizeM:[.85,.82,.65],maxTriangles:288},
 "woven-hamper":{sizeM:[.47,.40,.47],maxTriangles:276},
 "split-log-carrier":{sizeM:[.62,.67,.36],maxTriangles:192},
} as const;
export type HouseholdFrontageKind=keyof typeof HOUSEHOLD_FRONTAGE_ART;
export type HouseholdFrontageArt=Readonly<{family:"household-frontage";kind:HouseholdFrontageKind;variant:0|1}>;

const byModel={
 "wood-crates":"provision-crates","woven-basket":"woven-hamper","fuel-carrier":"split-log-carrier",
} as const;
/** Select the approved replacement only for a completely unchanged envelope.
 * The caller must already have resolved the native owner, route and footprint. */
export function householdFrontageArt(model:string,sizeM:readonly number[],variant:0|1):HouseholdFrontageArt|undefined{
 if((variant!==0&&variant!==1)||!Object.hasOwn(byModel,model))return;
 const kind=byModel[model as keyof typeof byModel];
 if(sizeM.length!==3||!HOUSEHOLD_FRONTAGE_ART[kind].sizeM.every((v,i)=>sizeM[i]===v))return;
 return {family:"household-frontage",kind,variant};
}
const iron:V=[83,76,62],end:V=[98,66,43],gold:V=[206,160,90],dark:V=[88,55,36],hemp:V=[169,135,86],
 wicker:V=[177,127,69],pine:V=[166,108,59],ash:V=[128,86,61],fresh:V=[192,143,91],bark:V=[94,65,43],
 tint:V=[140,87,57];

export function buildHouseholdFrontageArt(g:Builder,kind:HouseholdFrontageKind,v:0|1):void{
 const {box:b,quad:q}=g,wood=v?ash:pine;
 if(kind==="provision-crates"){
  // Two nested slatted crates, with actual gaps across the front and a
  // stepped smaller load. V1 swaps the covered top for a shallow open tray.
  function crate(cx:number,base:number,cz:number,w:number,h:number,d:number,open:boolean){
   const board=.049, x=w/2-board/2,z=d/2-board/2;
   b(cx,base+.039,cz,w,.078,d,end,0);
   for(const dx of [-x,x])for(const dz of [-z,z])b(cx+dx,base+h/2,cz+dz,board,h,board,wood,0);
   // Slats run between posts, so hidden box ends are unnecessary.
   const span=(axis:"x"|"z",sign:number,at:number,mid:number,half:number,lo:number,hi:number,col:V)=>{
    const p=(u:number,y:number,d:number):V=>axis==="x"?[mid+u,y,at+sign*d]:[at+sign*d,y,mid-u];
    const a=p(-sign*half,lo,0),A=p(sign*half,lo,0),B=p(sign*half,hi,0),e=p(-sign*half,hi,0),
     C=p(sign*half,hi,-.028),D=p(-sign*half,hi,-.028);
    q(a,A,B,e,col,0);q(e,B,C,D,end,0);
   };
   for(const sign of [-1,1])for(const iy of [1,2,3]){
    const y=base+(iy*.24+.08)*h;
    span("x",sign,cz+sign*z,cx,x,y-h*.095,y+h*.095,iy===2?wood:fresh);
   }
   for(const sign of [-1,1])for(const iy of [1,2]){
    const y=base+iy*h*.34;
    span("z",sign,cx+sign*x,cz,z,y-h*.11,y+h*.11,wood);
   }
   if(open){
    for(const sign of [-1,1]){
     span("x",sign,cz+sign*z,cx,x,base+h-.048,base+h,end);
     span("z",sign,cx+sign*x,cz,z,base+h-.048,base+h,end);
    }
   }else{
    b(cx,base+h-.029,cz,w,.058,d,fresh,0);
    for(const dx of [-w*.26,w*.26]){
     const x0=cx+dx-.023,x1=cx+dx+.023,y=base+h+.001;
     q([x0,y,cz+d/2],[x1,y,cz+d/2],[x1,y,cz-d/2],[x0,y,cz-d/2],hemp,0);
    }
   }
  }
  crate(-.035,-.5,-.01,.90,.49,.90,false);
  // A lattice lid with two diagonal ribs reads as packing, not a solid block.
  const brace=(x:number,X:number,z:number,Z:number,y:number)=>{
   q([x-.024,y,z],[X-.024,y,Z],[X+.024,y,Z],[x+.024,y,z],hemp,0);
  };
  if(v===0){
   crate(.145,-.010,-.05,.53,.36,.56,false);
   brace(-.06,.35,-.24,.15,.353);brace(.35,-.06,-.24,.15,.353);
  }else crate(-.17,-.010,.096,.61,.26,.68,true);
  return;
 }
 if(kind==="woven-hamper"){
  // Open double-sided woven rim and a readable ground foot. A high
  // continuous arch vs a squat pair of rim grips distinguish the variants.
  const rings=v===0?[[-.50,.24],[-.466,.28],[-.31,.36],[-.135,.435],[-.072,.451],[-.068,.413],[-.13,.391],[-.426,.245]]
   :[[-.50,.25],[-.46,.30],[-.35,.407],[-.17,.475],[-.115,.48],[-.115,.434],[-.18,.413],[-.426,.27]];
  const sides=10,elong=v===0?.84:.67;
  const p=(y:number,r:number,i:number):V=>[r*Math.cos(i*Math.PI*2/sides),y,elong*r*Math.sin(i*Math.PI*2/sides)];
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<sides;i++){
   const [y,r]=rings[j],[Y,R]=rings[j+1];
   q(p(y,r,i+1),p(y,r,i),p(Y,R,i),p(Y,R,i+1),j===4?hemp:(i+j)%3===0?wood:wicker,0);
  }
  for(let i=0;i<sides;i++){
   const j=rings.length-1,[y,r]=rings[j],centre:V=[0,y,0];
   q(centre,centre,p(y,r,i+1),p(y,r,i),dark,0);
  }
  b(0,-.484,0,.38,.032,.342,end,0);
  // Each continuous four-sided flattened rod adds 8 triangles per segment.
  function rod(samples:readonly V[],halfW:number,halfY:number){
   const ring=([x,y,z]:V):readonly V[]=>[[x-halfW,y-halfY,z],[x+halfW,y-halfY,z],
     [x+halfW,y+halfY,z],[x-halfW,y+halfY,z]];
   for(let j=1;j<samples.length;j++){
    const a=ring(samples[j-1]),c=ring(samples[j]);
    // Transport the first section through the next angle; all corners are
    // shared by the four faces to leave no non-woven gap.
    for(let k=0;k<4;k++)q(a[k],a[(k+1)%4],c[(k+1)%4],c[k],k===2?gold:hemp,0);
   }
  }
  if(v===0){
   // Orient section in X/Y, and walk the arch across Z so each segment has
   // a thick band across the centre; outward clearance is inside the rim.
   rod([[0,-.15,-.35],[0,.08,-.326],[0,.294,-.278],[0,.397,-.149],[0,.432,0],
     [0,.397,.149],[0,.294,.278],[0,.08,.326],[0,-.15,.35]],.047,.031);
  }else for(const x of [-.425,.425]){
   rod([[x,-.14,-.105],[x,.008,-.099],[x,.084,-.057],
     [x,.084,.057],[x,.008,.099],[x,-.14,.105]],.047,.034);
  }
  return;
 }
 // A grounded sledge-like wood cradle with proud split ends and visible
 // bark. Short wedge ends distinguish the load from crates or cylinders.
 b(0,-.461,0,.88,.078,.82,end,0);
 for(const x of [-.405,.405]){
  b(x,-.309,0,.068,.28,.844,wood,0);
  b(x,-.16,0,.079,.05,.866,iron,1);
 }
 for(const z of [-.35,.35])b(0,-.412,z,.88,.076,.077,wood,0);
 function split(x:number,y:number,width:number,height:number,z:number,Z:number,skew:number){
  const verts=[[-.47,-.4],[.49,-.35],[.35,.16],[.07,.47],[-.31,.22]];
  const a=verts.map(([i,j]):V=>[x+i*width,y+j*height,z-j*.05]);
  const c=verts.map(([i,j]):V=>[x+i*width+skew,y+j*height,Z+j*.08]);
  for(let i=0;i<a.length;i++)q(c[i],a[i],a[(i+1)%a.length],c[(i+1)%a.length],i<2?bark:i===2?fresh:wood,0);
  for(let i=1;i<a.length-1;i++){
   q(a[0],a[0],a[i+1],a[i],i===2?tint:fresh,0);
   q(c[0],c[0],c[i],c[i+1],i===2?tint:fresh,0);
  }
 }
 split(-.22,-.264,.31,.21,-.433,.415,v?.10:.01);
 split(.166,-.265,.376,.22,-.43,.41,v?-.062:.014);
 split(v?-.14:.028,-.118,.39,.19,-.38,.38,v?-.025:.027);
 if(v)split(.18,-.025,.27,.16,-.339,.326,-.015);
 b(0,-.094,-.274,.688,.023,.038,hemp,0);
}
