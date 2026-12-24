/** Small iron-frame suspended candle lantern; existing timber/metal/matte
 * diffuse+normal atlas, no new textures or standalone per-lamp meshes. */
export const RESIDENCE_PENDANT_SIZE_M=[.26,.32,.26] as const;
type XYZ=readonly [number,number,number];
type Draw={box(x:number,y:number,z:number,w:number,h:number,d:number,color:XYZ,band?:0|1|2):void;quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:XYZ,band?:0|1|2):void};
export function buildResidencePendant(b:Draw,variant:0|1){
 const metal:XYZ=variant===0?[77,62,38]:[57,53,45],glass:XYZ=[230,169,81];
 b.box(0,.45,0,.16,.10,.16,metal,1);b.box(0,.27,0,.055,.30,.055,metal,1);
 b.box(0,-.07,0,.88,.10,.88,metal,1);b.box(0,-.45,0,.8,.10,.8,metal,1);
 for(const x of [-.37,.37])for(const z of [-.37,.37])b.box(x,-.27,z,.065,.36,.065,metal,1);
 // Four amber panes facing outside the lantern. The small material clone's
 // vertex-color emission leaves the dark frame visibly darker than the panes.
 for(const s of [-1,1]){
   const z:XYZ[]=[[-.34,-.4,s*.35],[.34,-.4,s*.35],[.34,-.14,s*.35],[-.34,-.14,s*.35]];
   const x:XYZ[]=[[s*.35,-.4,-.34],[s*.35,-.4,.34],[s*.35,-.14,.34],[s*.35,-.14,-.34]];
   const q=s>0?z:[...z].reverse(),p=s<0?x:[...x].reverse();
   b.quad(q[0],q[1],q[2],q[3],glass,2);b.quad(p[0],p[1],p[2],p[3],glass,2);
 }
}
