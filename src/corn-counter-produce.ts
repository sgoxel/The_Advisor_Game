/** Visual-only pilot for the already-authored Corn Market stall counters. */
export const CORN_COUNTER_SEED="ADVISOR-0126-ALDERWICK";
export const CORN_COUNTER_OWNER=CORN_COUNTER_SEED+"/v5/F/0/0/1/"+CORN_COUNTER_SEED+
  "/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/PLOT/MARKET";
export const CORN_COUNTER_TILE=CORN_COUNTER_SEED+"/PLANET/v5/F1/L21/1602316/610417/PATCH";
export const CORN_COUNTER_STALLS=14;
export const CORN_COUNTER_MAX_ADDED_TRIANGLES=72;
export const CORN_COUNTER_ORNAMENT_TRIANGLES=CORN_COUNTER_STALLS*CORN_COUNTER_MAX_ADDED_TRIANGLES-4;
export const CORN_COUNTER_PILOT={
  widthM:28,depthM:20,stallWidthM:2.6,variant:1578535304,
} as const;

type Point=readonly [number,number,number];
type Colour=readonly [number,number,number];
type Face=Readonly<{a:Point;b:Point;c:Point;colour:Colour}>;
type Tray=Readonly<{protrusion:"fruit-tray"|"tied-sack"|"pottery-jar";base:Colour;faces:readonly Face[]}>;
const WOOD:Colour[]=[[121,85,54],[132,90,54],[113,76,48]];
const CLOTH:Colour[]=[[137,108,72],[151,120,85],[124,96,65]];
const FRUIT:readonly (readonly [Colour,Colour,Colour])[]=[
 [[180,68,45],[199,89,61],[138,50,35]], // red apple: identifiable in shade
 [[170,116,56],[196,143,72],[127,83,40]], // muted yellow-ochre fruit
];
const STEM:Colour=[102,68,42],TIE:Colour=[202,168,114];
const shade=(c:Colour,f:number):Colour=>c.map(v=>Math.round(v*f)) as [number,number,number];

export function cornCounterEligible(seed:string,owner:string|undefined,tile:string|undefined,
 width:number,depth:number,variant:number,stalls:number){
 return seed===CORN_COUNTER_SEED&&owner===CORN_COUNTER_OWNER&&tile===CORN_COUNTER_TILE&&
   width===CORN_COUNTER_PILOT.widthM&&depth===CORN_COUNTER_PILOT.depthM&&
   variant===CORN_COUNTER_PILOT.variant&&stalls===CORN_COUNTER_STALLS;
}

function counterHash(key:string){
 let h=2166136261;
 for(const ch of key)h=Math.imul(h^ch.charCodeAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x45d9f3b);return (h^(h>>>16))>>>0;
}

/**
 * Existing tray centre is supplied by addStall at ±.22*w, z=.45, with top
 * y=1.02. Coordinates here are relative to that top: never expand its plan
 * bounds (±.19*w, ±.2m) or alter the original collision geometry.
 * Variant follows this actual native slot, not the shared stall palette RNG.
 */
export function cornCounterTray(seed:string,owner:string,row:0|1,stall:number,side:-1|1,width:number):Tray|undefined{
 if(seed!==CORN_COUNTER_SEED||owner!==CORN_COUNTER_OWNER||width!==CORN_COUNTER_PILOT.stallWidthM||
    (row!==0&&row!==1)||!Number.isInteger(stall)||stall<0||stall>=CORN_COUNTER_STALLS/2||
    (side!==-1&&side!==1))return;
 const sid=row+"/"+stall,display=counterHash(seed+"/"+owner+"/"+sid),h=counterHash(seed+"/"+owner+"/"+sid+"/"+side);
 const fruit=side===(display%2?-1:1);
 const faces:Face[]=[];
 function tri(a:Point,b:Point,c:Point,colour:Colour){faces.push({a,b,c,colour});}
 function quad(a:Point,b:Point,c:Point,d:Point,colour:Colour){
   tri(a,b,c,colour);tri(a,c,d,colour);
 }
 function ring(x:number,z:number,rx:number,rz:number,y:number,turn:number):Point[]{
   return Array.from({length:5},(_,i)=>{
     const t=turn+i*Math.PI*2/5;
     return [x+rx*Math.cos(t),y,z+rz*Math.sin(t)];
   });
 }
 if(fruit){
   // One merchant per row advertises pottery. Ranking only the four inner
   // stalls keeps the existing end stalls, both aisle approaches and RNG.
   if(stall>=2&&stall<=5){
     let ceramic=2,best=Infinity;
     for(let i=2;i<=5;i++){
       const rank=counterHash(seed+"/"+owner+"/"+row+"/"+i+"/ceramic");
       if(rank<best){best=rank;ceramic=i;}
     }
     if(stall===ceramic){
       const brown:Colour=[153,86,58],glaze:Colour=[179,143,98],interior:Colour=[96,54,37];
       const n=6,turn=((h>>>4)&7)*.23;
       const profile=(rx:number,rz:number,y:number):Point[]=>Array.from({length:n},(_,i)=>{
         const theta=turn+i*Math.PI*2/n;
         return [.014+rx*Math.cos(theta),y,.012+rz*Math.sin(theta)];
       });
       const bands=[profile(.11,.09,0),profile(.202,.151,.102),profile(.073,.063,.184),
         profile(.103,.087,.227),profile(.059,.049,.163)];
       for(let k=0;k<bands.length-1;k++)for(let i=0;i<n;i++){
         const j=(i+1)%n,colour=k===3?shade(interior,i%2?.96:1.06):
           k===2?shade(glaze,i%2?.96:1):shade(brown,[.91,.98,1.04,1.04,1,.95][i]);
         quad(bands[k][i],bands[k+1][i],bands[k+1][j],bands[k][j],colour);
       }
       // The dark recessed well is real, not a painted disk at rim height.
       // The foot's open bottom is hidden against the unchanged wooden tray.
       for(let i=1;i<n-1;i++)tri(bands[4][0],bands[4][i+1],bands[4][i],interior);
       return {protrusion:"pottery-jar",base:WOOD[h%WOOD.length],faces};
     }
   }
   // Closed fruit: two five-sided side bands, an outward-facing broad red
   // or ochre crown, a hidden bottom cap, and an attached 3cm-scale twig.
   // The widest ring is the middle, never the upper rim of an inverted pot.
   const apple=(x:number,z:number,rx:number,rz:number,y:number,turn:number,palette:typeof FRUIT[number],lean:number)=>{
     const foot=ring(x,z,rx*.56,rz*.61,0,turn-.07),belly=ring(x,z,rx,rz,y*.53,turn),
       shoulder=ring(x+lean*.16,z-.008,rx*.65,rz*.65,y,turn+.08)
         .map(([x,h,z],i):Point=>[x,h+[.007,.013,.004,0,.011][i],z]);
     for(let i=0;i<5;i++){
       const j=(i+1)%5;
       quad(foot[i],belly[i],belly[j],foot[j],palette[(i+2)%3]);
       quad(belly[i],shoulder[i],shoulder[j],belly[j],palette[i%2]);
     }
     for(let i=1;i<4;i++){
       tri(foot[0],foot[i],foot[i+1],palette[2]);
       tri(shoulder[0],shoulder[i+1],shoulder[i],i===2?palette[0]:palette[1]);
     }
     // Put both feet of the twig inside one actual coloured crown face.
     const a=shoulder[0],b=shoulder[3],c=shoulder[2];
     const stemAt=(u:number,v:number):Point=>[
       a[0]*u+b[0]*v+c[0]*(1-u-v),a[1]*u+b[1]*v+c[1]*(1-u-v),a[2]*u+b[2]*v+c[2]*(1-u-v)];
     const root=stemAt(.33,.34);
     tri(stemAt(.29,.42),stemAt(.38,.28),[root[0]+lean,root[1]+.046,root[2]-.012],STEM);
   };
   const order=h&1, turn=((h>>>4)&7)*.23;
   apple(-.215,.018,.161,.138,.181,turn,FRUIT[order],.021);
   apple(.186,-.014,.151,.129,.161,turn+.54,FRUIT[1-order],-.014);
   return {protrusion:"fruit-tray",base:WOOD[h%WOOD.length],faces};
 }
 // 18 faces: a bulging silhouette, irregular cloth shoulders and a narrow
 // attached tied neck (not a bright wide rim).
 const cloth=CLOTH[h%CLOTH.length],shift=(h>>>7)%2===0?-.035:.035;
 const foot=ring(-.028,.004,.223,.118,0,.42),shoulder=ring(.007,0,.353,.178,.091,.32)
   .map(([x,y,z],i):Point=>[x,y+[.012,.030,.007,.019,.014][i],z]);
 const collar:Point=[shift,.173,-.031];
 for(let i=0;i<5;i++){
   const j=(i+1)%5;
   quad(foot[i],shoulder[i],shoulder[j],foot[j],shade(cloth,[.87,.96,.91,1.04,.93][i]));
   tri(shoulder[i],collar,shoulder[j],shade(cloth,[1.09,.93,1.07,1.01,1.11][i]));
 }
 const throat:Point=[shift+.031,.227,-.022],outer:Point=[shift-.031,.224,-.017];
 tri(collar,throat,outer,shade(cloth,1.13));
 tri(collar,[shift-.006,.220,-.057],throat,shade(cloth,.87));
 tri(collar,[shift-.048,.190,-.005],[shift+.045,.195,.002],TIE);
 return {protrusion:"tied-sack",base:cloth,faces};
}
