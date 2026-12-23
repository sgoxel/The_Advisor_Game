/** A single owned rear plot receives a crop-face palette, not new assets or
 * new planting geometry. The emitted garden, row boxes and paths stay stock. */
export const OAKFIELD_GARDEN_OWNER="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/0";
export const OAKFIELD_GARDEN_CODE="ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/"+OAKFIELD_GARDEN_OWNER.replace("/RESIDENT/0","/GARDEN/0");
export const OAKFIELD_GARDEN_TILE="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1488604/723852/PATCH";
export const GARDEN_CROP_CAP_M=.12+.3, GARDEN_CROP_WIDTH_M=.42, GARDEN_CROP_FRACTION=.72;
type GardenHost=Readonly<{kind:string;ownerId?:string;code:string;widthM?:number;depthM?:number;variant:number}>;
type RGB=readonly [number,number,number];
type Palette=readonly [RGB,RGB,RGB,RGB];
export const STOCK_GARDEN_ROW_RGB=[151,126,62] as const;

export function isOakfieldGarden(host:GardenHost):boolean{
 const w=host.widthM??0,d=host.depthM??0;
 return host.kind==="garden"&&host.ownerId===OAKFIELD_GARDEN_OWNER&&host.code===OAKFIELD_GARDEN_CODE&&
   w>=3&&w<=4.2&&d>=3&&d<=4.2&&Number.isSafeInteger(host.variant)&&host.variant>=0;
}
const FALLOW:Palette=[[120,85,47],[137,99,57],[166,127,75],[149,111,63]];
const LEAF_WARM:Palette=[[65,105,48],[81,122,52],[135,161,71],[108,145,60]];
const LEAF_COOL:Palette=[[57,100,66],[66,118,82],[108,148,86],[87,129,72]];
const rowStyle=(variant:number,row:number)=>(row+(((variant>>>0)>>>5)%3))%3;
export function oakfieldGardenRowPalette(variant:number,row:number):Palette|undefined{
 if(!Number.isSafeInteger(variant)||variant<0||!Number.isInteger(row)||row<0||row>=3)return;
 // Every plot has a readable contrast of tilled earth and two planted beds.
 // The world-provided feature seed chooses the order and direction of the
 // lighter leaf edge; topology, ground foot and the original soil banks stay.
 const rows=[FALLOW,LEAF_WARM,LEAF_COOL] as const;
 const v=(variant>>>0),p=rows[rowStyle(v,row)];
 return ((v>>>(10+row))&1)?[p[3],p[2],p[1],p[0]]:p;
}

/** Adapter for Builder.boxYaw's existing A,D,C / A,C,B upper face. If the
 * stock builder contract changes, decline instead of painting another face.
 * Only RGB on six non-shared top vertices can change; alpha stays opaque. */
export function paintOakfieldGardenRowTop(
 g:{c:number[];n:readonly number[];i:readonly number[]},first:number,variant:number,row:number,
):boolean{
 const p=oakfieldGardenRowPalette(variant,row);
 if(!p||!Number.isSafeInteger(first)||first<0||g.i.length!==first+30)return false;
 const ids=g.i.slice(first+24,first+30);
 if(new Set(ids).size!==6||ids.some((id,j)=>{
   const k=id*3,at=id*4;
   return !Number.isSafeInteger(id)||id<0||
    g.i[first+23]+j+1!==id||Math.abs(g.n[k])>1e-7||
    g.n[k+1]!==1||Math.abs(g.n[k+2])>1e-7||
    g.c[at]!==STOCK_GARDEN_ROW_RGB[0]||g.c[at+1]!==STOCK_GARDEN_ROW_RGB[1]||
    g.c[at+2]!==STOCK_GARDEN_ROW_RGB[2]||g.c[at+3]!==255;
 }))return false;
 const corners=[0,1,2,0,2,3] as const;
 ids.forEach((id,j)=>{const at=id*4;[g.c[at],g.c[at+1],g.c[at+2]]=p[corners[j]];});
 return true;
}

type Point=readonly [number,number,number];
type Face=Readonly<{points:readonly [Point,Point,Point];colours:readonly [RGB,RGB,RGB]}>;
const STEM:RGB=[115,87,44],STEM_LIGHT:RGB=[149,119,65];
const CROWNS=[
 {base:[63,105,44],mid:[105,151,57],tip:[178,197,93]},
 {base:[58,102,72],mid:[89,148,78],tip:[158,192,119]},
] as const satisfies readonly {base:RGB;mid:RGB;tip:RGB}[];
const rot=(a:number,r:number)=>[Math.cos(a)*r,Math.sin(a)*r] as const;
function n(seed:number) {
 seed=Math.imul(seed^(seed>>>16),0x7feb352d);
 seed=Math.imul(seed^(seed>>>15),0x846ca68b);
 return ((seed^(seed>>>16))>>>0)/4294967296;
}

/** Four opaque faces per plant: a visible tapered stem and three broad,
 * faceted leaves fanning out at distinct angles, with one raised new leaf.
 * The returned coordinates stay strictly above/within the old row-box tops;
 * the caller may publish them only through a proven render-only span. */
export function oakfieldLeafClusters(variant:number,width:number,depth:number):readonly Readonly<{row:number;faces:readonly Face[]}>[]{
 if(!Number.isSafeInteger(variant)||variant<0||!Number.isFinite(width)||!Number.isFinite(depth)||
    width<3||width>4.2||depth<3||depth>4.2)return [];
 const rowDepth=depth*GARDEN_CROP_FRACTION,clusters:{row:number;faces:Face[]}[]=[];
 for(let row=0;row<3;row++){
  const style=rowStyle(variant,row);
  if(style===0)continue; // turned but unplanted stock middle row
  const colours=CROWNS[style-1];
  for(let i=0;i<6;i++){
   const seed=variant^Math.imul(1+row,40939)^Math.imul(1+i,22963);
   const cx=(row-1)*width*.28+(n(seed+11)-.5)*.064;
   const cz=((i+.5)/6-.5)*rowDepth+(n(seed+31)-.5)*.072;
   const turn=i*.59+n(seed+53)*1.34+row*.81;
   const h=.082+.023*n(seed+83),scale=.88+.11*n(seed+103);
   const at=(a:number,r:number,y:number):Point=>{
    const [x,z]=rot(turn+a,r*scale);
    return [cx+x,GARDEN_CROP_CAP_M+y,cz+z];
   };
   const crown=at(turn*.13,.022,h);
   const faces:Face[]=[{points:[at(0,.025,0),at(Math.PI,.025,0),crown],
    colours:[STEM,STEM,STEM_LIGHT]}];
   for(let l=0;l<3;l++){
    const a=l*2*Math.PI/3+(.19-.38*n(seed+117+l)),tall=l===2;
    const edge=at(a+(l===1?-.89:.89),tall?.066:.087,h+(tall?.044:.021));
    const tip=at(a,tall?.089:.151,h+(tall?.082:.028+.01*n(seed+147+l)));
    faces.push({points:l===1?[crown,tip,edge]:[crown,edge,tip],
     colours:l===1?[colours.base,colours.tip,colours.mid]:[colours.base,colours.mid,colours.tip]});
   }
   clusters.push({row,faces});
  }
 }
 return clusters;
}
