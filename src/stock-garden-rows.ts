/** A single owned rear plot receives a crop-face palette, not new assets or
 * new planting geometry. The emitted garden, row boxes and paths stay stock. */
export const OAKFIELD_GARDEN_OWNER="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/0";
export const OAKFIELD_GARDEN_CODE="ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/"+OAKFIELD_GARDEN_OWNER.replace("/RESIDENT/0","/GARDEN/0");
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
export function oakfieldGardenRowPalette(variant:number,row:number):Palette|undefined{
 if(!Number.isSafeInteger(variant)||variant<0||!Number.isInteger(row)||row<0||row>=3)return;
 // Every plot has a readable contrast of tilled earth and two planted beds.
 // The world-provided feature seed chooses the order and direction of the
 // lighter leaf edge; topology, ground foot and the original soil banks stay.
 const rows=[FALLOW,LEAF_WARM,LEAF_COOL] as const;
 const v=(variant>>>0),p=rows[(row+((v>>>5)%3))%3];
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
