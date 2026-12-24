// Reusable low-poly silhouettes. Every surface addresses the shared wood,
// iron or ceramic region of the common albedo and tangent-space normal maps.
type Colour=readonly [number,number,number];
type Ring=readonly [height:number,radius:number];
type Surface=(side:number,ring:number)=>[Colour,number];
export type MedievalVesselBuilder=Readonly<{
  box(cx:number,cy:number,cz:number,w:number,h:number,d:number,colour:Colour,texture?:number):void;
  pot(rings:readonly Ring[],segments:number,material:Surface):void;
}>;

export const MEDIEVAL_VESSEL_VARIANT_COUNTS={barrel:2,vase:3,bowl:2,plate:2} as const;
type Vessel=keyof typeof MEDIEVAL_VESSEL_VARIANT_COUNTS;
const WOOD=0,METAL=1,CLAY=2;
const oak:Colour=[167,110,59],stave:Colour=[129,81,45],smoke:Colour=[104,70,48],
  iron:Colour=[80,85,85],pewter:Colour=[141,149,142],bronze:Colour=[166,125,63],
  ink:Colour=[35,72,77],jade:Colour=[62,113,109],blue:Colour=[97,146,151],
  terra:Colour=[169,88,58],rust:Colour=[129,62,45],cream:Colour=[201,172,119],
  grain:Colour=[192,142,83],ceramicShade:Colour=[159,130,89];

// Reserve a little area at axis closures rather than feeding zero-radius
// quads to the shared flat-normal builder. The cap is visually closed.
const R=.001;
function handle(b:MedievalVesselBuilder,side:1|-1,y:number,z:number,join:number,outer:number,tall:number,thick:number,c:Colour,tex:number,upperJoin=join){
  for(const v of [-1,1]){
    const inner=v===1?upperJoin:join;
    b.box(side*(inner+outer)/2,y+v*(tall-thick)/2,z,outer-inner,thick,.083,c,tex);
  }
  b.box(side*(outer-thick/2),y,z,thick,tall,.083,c,tex);
}
function cask(b:MedievalVesselBuilder,kind:number){
  if(!kind){
    const rings:readonly Ring[]=[[-.5,R],[-.5,.34],[-.41,.405],[-.32,.415],[-.265,.438],[-.19,.462],
      [.18,.462],[.25,.444],[.31,.42],[.40,.401],[.5,.34],[.5,R]];
    b.pot(rings,12,(s,r)=>r===2||r===3||r===7||r===8?[iron,METAL]:[s%3===0?stave:oak,WOOD]);
  }else{
    const rings:readonly Ring[]=[[-.5,R],[-.5,.35],[-.445,.37],[-.365,.42],[-.32,.448],[-.265,.438],
      [-.14,.485],[.14,.485],[.265,.438],[.32,.448],[.365,.42],[.445,.37],[.5,.35],[.5,R]];
    b.pot(rings,12,(s,r)=>r===3||r===4||r===8||r===9?[pewter,METAL]:
      r===6?[s%3===0?stave:smoke,WOOD]:[s%3===0?smoke:oak,WOOD]);
    b.box(0,.487,0,.11,.026,.105,bronze,METAL);
  }
}
function jug(b:MedievalVesselBuilder,kind:number){
  if(!kind){
    const rings:readonly Ring[]=[[-.5,R],[-.5,.241],[-.435,.265],[-.37,.34],[-.26,.42],[-.155,.438],
      [-.072,.427],[.06,.378],[.195,.25],[.28,.15],[.423,.149],[.459,.187],[.5,.172],
      [.5,.114],[.412,.112],[.318,.095],[.318,R]];
    b.pot(rings,10,(s,r)=>[r===4||r===5?(s%2?cream:blue):r===10||r===11?cream:r>=13?ink:jade,CLAY]);
  }else if(kind===1){
    const rings:readonly Ring[]=[[-.50,R],[-.50,.183],[-.43,.195],[-.32,.294],[-.205,.356],
      [.072,.36],[.194,.292],[.289,.19],[.433,.15],[.479,.186],[.5,.186],
      [.5,.115],[.44,.109],[.36,R]];
    b.pot(rings,10,(_s,r)=>[r===3||r===7||r===9?cream:r>=11?rust:terra,CLAY]);
    handle(b,1,.17,0,.245,.477,.356,.068,rust,CLAY,.16);
    handle(b,-1,.17,0,.245,.477,.356,.068,rust,CLAY,.16);
  }else{
    const rings:readonly Ring[]=[[-.5,R],[-.5,.28],[-.415,.337],[-.34,.326],[-.31,.311],
      [.331,.343],[.382,.364],[.455,.367],[.5,.342],[.5,.272],[.42,.26],[-.34,.231],[-.34,R]];
    b.pot(rings,10,(s,r)=>r===2||r===6||r===7||r===8?[pewter,METAL]:
      r>=9?[smoke,WOOD]:[s%2?oak:stave,WOOD]);
    handle(b,1,.041,0,.28,.485,.53,.077,bronze,METAL);
  }
}
function dish(b:MedievalVesselBuilder,kind:Vessel,variant:number){
  if(kind==="bowl"){
    if(!variant){
      const rings:readonly Ring[]=[[-.5,R],[-.5,.152],[-.44,.172],[-.345,.161],[-.255,.225],
        [.02,.342],[.352,.47],[.46,.489],[.50,.48],[.50,.419],[.397,.392],[.093,.282],
        [-.198,.173],[-.245,R]];
      b.pot(rings,10,(_s,r)=>[r>=7&&r<10?ink:r>=10?cream:terra,CLAY]);
    }else{
      const rings:readonly Ring[]=[[-.5,R],[-.5,.16],[-.43,.178],[-.337,.185],[-.25,.258],
        [-.123,.306],[.17,.422],[.34,.449],[.443,.477],[.50,.464],
        [.50,.40],[.427,.362],[.118,.315],[-.211,.197],[-.232,R]];
      b.pot(rings,8,(s,r)=>[r>=8&&r<11?blue:r>=11?cream:(s%2?jade:ink),CLAY]);
    }
  }else if(!variant){
    const rings:readonly Ring[]=[[-.5,R],[-.5,.26],[-.422,.293],[-.271,.332],[-.061,.422],
      [.294,.493],[.46,.493],[.50,.471],[.50,.409],[.265,.35],[.039,.277],[.037,R]];
    b.pot(rings,12,(_s,r)=>[r>=6&&r<9?blue:cream,CLAY]);
  }else{
    const rings:readonly Ring[]=[[-.5,R],[-.5,.258],[-.452,.317],[-.334,.433],[-.18,.482], [.12,.49],
      [.42,.447],[.50,.403],[.32,.35],[.114,.283],[.109,R]];
    b.pot(rings,10,(s,r)=>[r===5||r===6?smoke:s%3===0?oak:grain,WOOD]);
  }
}

/** Callers derive variant from stable placement data, never frame time. */
export function buildMedievalVesselVariant(builder:MedievalVesselBuilder,kind:string,variant:number):boolean{
  if(!Object.hasOwn(MEDIEVAL_VESSEL_VARIANT_COUNTS,kind))return false;
  const k=kind as Vessel,n=MEDIEVAL_VESSEL_VARIANT_COUNTS[k];
  const index=Number.isSafeInteger(variant)?((variant%n)+n)%n:0;
  if(k==="barrel")cask(builder,index);
  else if(k==="vase")jug(builder,index);
  else dish(builder,k,index);
  return true;
}
