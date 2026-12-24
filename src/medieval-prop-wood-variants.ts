/** Normalized solid silhouettes. The caller provides one shared wood/metal
 * atlas and batches the resulting meshes; these recipes create no GPU work. */
type WoodColour=readonly [number,number,number];
export type MedievalWoodKind="table"|"chair"|"crate"|"loadedCrate";
export type MedievalWoodVariantId="plank-workbench"|"trestle-table"|"carved-chair"|"low-stool"|"storage-chest"|"braced-crate";
export type MedievalWoodBuilder=Readonly<{
 box(cx:number,cy:number,cz:number,w:number,h:number,d:number,colour:WoodColour,texture?:number):void;
 pot(rings:readonly (readonly [number,number])[],segments:number,material:(side:number,ring:number)=>[WoodColour,number]):void;
}>;
const oak:WoodColour=[152,96,54], light:WoodColour=[173,116,69], dark:WoodColour=[101,61,38],
 ash:WoodColour=[126,84,55], iron:WoodColour=[77,77,72], brass:WoodColour=[159,123,64];

export function medievalWoodVariantId(kind:MedievalWoodKind,variant:number):MedievalWoodVariantId{
 const second=(variant>>>0)&1;
 switch(kind){
  case "table":return second?"trestle-table":"plank-workbench";
  case "chair":return second?"low-stool":"carved-chair";
  case "crate":return second?"storage-chest":"braced-crate";
  case "loadedCrate":return second?"braced-crate":"storage-chest";
 }
}

/** Variant selection is independent of physics and slot identity. All model
 * envelopes fit one normalized axis-aligned cube before profile scaling. */
export function buildMedievalWoodVariant(draw:MedievalWoodBuilder,kind:MedievalWoodKind,variant:number):MedievalWoodVariantId{
 const id=medievalWoodVariantId(kind,variant);
 const wood:MedievalWoodBuilder["box"]=(x,y,z,w,h,d,c)=>draw.box(x,y,z,w,h,d,c,0);
 const metal:MedievalWoodBuilder["box"]=(x,y,z,w,h,d,c)=>draw.box(x,y,z,w,h,d,c,1);
 const planks=(y:number,h:number,width:number,depth:number,count:number)=>{
  for(let i=0;i<count;i++){
   const span=width/count;
   wood(-width/2+span*(i+.5),y,0,span-.008,h,depth,i%2===0?oak:light);
  }
 };
 switch(id){
  case "plank-workbench":
   planks(.435,.13,.99,.96,5);
   for(const x of [-.40,.40]) for(const z of [-.35,.35])wood(x,-.052,z,.14,.896,.145,dark);
   for(const z of [-.36,.36])wood(0,.293,z,.86,.145,.09,ash);
   planks(-.255,.09,.88,.72,4);
   wood(.35,.205,.419,.22,.16,.092,dark); metal(.35,.195,.467,.12,.035,.032,iron);
   break;
  case "trestle-table":
   planks(.443,.114,.98,.95,4);
   for(const x of [-.345,.345]){
    wood(x,-.05,0,.13,.80,.185,oak);
    wood(x,-.444,0,.23,.112,.91,dark);
    wood(x,-.368,0,.19,.055,.64,ash);
    wood(x,.324,0,.18,.14,.78,ash);
    wood(x,.073,0,.18,.15,.26,light);
   }
   wood(0,-.17,0,.80,.12,.13,dark);
   for(const x of [-.439,.439])wood(x,-.135,0,.06,.187,.075,light);
   break;
  case "carved-chair":
   for(const x of [-.38,.38]){
    wood(x,-.04,-.355,.109,.92,.117,dark);
    wood(x,-.228,.336,.116,.544,.123,dark);
    wood(x,.45,-.355,.15,.10,.143,light);
   }
   planks(.037,.107,.89,.83,4);
   wood(0,.405,-.355,.87,.117,.082,oak);
   wood(0,.278,-.355,.72,.065,.078,light);
   for(const x of [-.217,0,.217])wood(x,.18,-.355,.075,.223,.063,oak);
   wood(0,.119,-.355,.71,.055,.075,oak);
   wood(0,-.297,.329,.79,.066,.065,ash);
   for(const x of [-.375,.375])wood(x,-.30,-.005,.078,.065,.68,ash);
   break;
  case "low-stool":
   // Use the shorter stool profile scale when the physical seat also needs
   // to be low. Normalized model top and feet still align with its collider.
   planks(.414,.172,.91,.89,4);
   for(const x of [-.346,.346]) for(const z of [-.333,.333]){
    wood(x,-.043,z,.134,.914,.14,dark);
    wood(x,-.448,z,.17,.104,.17,ash);
    wood(x,.272,z,.173,.11,.174,oak);
   }
   for(const z of [-.334,.334])wood(0,.215,z,.78,.176,.11,oak);
   for(const x of [-.346,.346])wood(x,-.135,0,.09,.11,.70,ash);
   break;
  case "storage-chest":
   wood(0,-.16,0,.876,.64,.85,oak);
   for(const x of [-.41,.41])for(const z of [-.421,.421])wood(x,-.115,z,.105,.77,.127,dark);
   for(const z of [-.43,.43])wood(0,-.375,z,.888,.116,.08,ash);
   // Five longitudinal lid boards give a shallow vaulted chest silhouette.
   for(let i=-2;i<=2;i++)wood(0,.291+(2-Math.abs(i))*.055,i*.171,.91,.198,.174,i%2?oak:light);
   for(const x of [-.31,.31]){
    for(let i=-2;i<=2;i++)metal(x,.392+(2-Math.abs(i))*.05,i*.17,.044,.012,.174,iron);
    for(const z of [-.448,.448])metal(x,.196,z,.043,.135,.027,iron);
   }
   metal(0,.156,.465,.16,.18,.035,iron);
   metal(0,.08,.486,.082,.098,.028,brass);
   break;
  case "braced-crate":
   for(let i=0;i<5;i++){
    const x=-.36+i*.18;
    wood(x,-.01,0,.175,.814,.887,i%2===0?oak:ash);
   }
   planks(.439,.103,.94,.93,5);
   // Preserve the lower sill top (-.3475) and extend its foot to the normalized support plane.
   for(const z of [-.452,.452])wood(0,-.42375,z,.94,.1525,.09,dark);
   for(const z of [-.452,.452])wood(0,.381,z,.94,.113,.09,dark);
   for(const x of [-.424,.424])for(const z of [-.448,.448])wood(x,-.026,z,.089,.84,.092,light);
   // Two short sections per step read as chunky cross braces in perspective.
   for(const z of [-.481,.481])for(let i=0;i<5;i++){
    const t=(i-2)*.126;
    wood(t,z<0?-t:t,z,.162,.197,.036,dark);
   }
   break;
 }
 return id;
}
