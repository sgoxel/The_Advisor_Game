import type {InspectionBounds,InspectionSolid} from "./inspection-contact.ts";
import type {OwnedBridgeTopRange,StructureSurfaceRange} from "./geometry-core.ts";
import type {InspectionGround} from "./inspection-locomotion.ts";

type TaggedLeafRange=readonly [start:number,end:number,interiorId:string];
type Layer = Readonly<{positions:Float32Array; indices:Uint32Array; groundOverlays?:readonly StructureSurfaceRange[]; stairTreads?:readonly StructureSurfaceRange[]; surfaceRanges?:readonly StructureSurfaceRange[]; bridgeTops?:readonly OwnedBridgeTopRange[];stackedTops?:readonly OwnedBridgeTopRange[];residenceLeaves?:readonly TaggedLeafRange[]}>;
type Face = InspectionBounds & {
  x:number; y:number; z:number; ux:number; uz:number; vx:number; vz:number;
  det:number; gx:number; gz:number; slope:number;
};
const CELL=4, MAX_FACES=40_000, MAX_REFS=180_000, MAX_AXIS_CELLS=128;
const cell=(v:number)=>Math.floor(v/CELL);
const key=(x:number,z:number)=>x+":"+z;
const bounds=(a:InspectionBounds,b:InspectionBounds)=>
  a.minX<=b.maxX&&b.minX<=a.maxX&&a.minZ<=b.maxZ&&b.minZ<=a.maxZ&&
  a.minY<=b.maxY&&b.minY<=a.maxY;

type Footprint=Pick<InspectionBounds,"minX"|"maxX"|"minZ"|"maxZ">;
type Point={x:number;z:number};
function clip(points:readonly Point[],signed:(p:Point)=>number):Point[]{
  const inside:Point[]=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],u=signed(a),v=signed(b);
    if(u>=0)inside.push(a);
    if((u<0&&v>0)||(u>0&&v<0)){
      const t=u/(u-v);
      inside.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
    }
  }
  return inside;
}
function clippedTread(f:Face,q:Footprint){
  const p=[{x:f.x,z:f.z},{x:f.x+f.ux,z:f.z+f.uz},{x:f.x+f.vx,z:f.z+f.vz}];
  return clip(clip(clip(clip(p,a=>a.x-q.minX),a=>q.maxX-a.x),a=>a.z-q.minZ),a=>q.maxZ-a.z);
}
function validRanges(ranges:readonly (StructureSurfaceRange|OwnedBridgeTopRange|TaggedLeafRange)[],length:number){
  let last=0;
  for(const [a,b] of ranges){
    if(![a,b].every(n=>Number.isInteger(n)&&n%3===0)||a<last||b<=a||b>length)return false;
    last=b;
  }
  return true;
}

// Build on demand for the current renderer tile + upload serial only. Local
// coordinates remain relative to the tile's own patch and are in metres.
// No synthetic surface, skirts, foliage or lower-LOD terrain can grant entry.
export function buildInspectionNativeIndex(
  terrain:Layer, topVertexCount:number, solids:readonly Layer[], metresPerUnit:number, emptyOcean=false,
) {
  if(!Number.isFinite(metresPerUnit)||metresPerUnit<=0||
    !Number.isInteger(topVertexCount)||topVertexCount<0||(!topVertexCount&&!terrain.surfaceRanges?.length&&!emptyOcean)||
    topVertexCount*3>terrain.positions.length) return;
  // Only an explicit worker negative receipt may use the empty index.
  if(emptyOcean&&(topVertexCount!==0||terrain.positions.length||terrain.indices.length||terrain.surfaceRanges?.length||solids.length))return;
  const decks=new Map<string,(Face & {owner:string})[]>(),stacked=new Map<string,(Face & {owner:string})[]>();
  const floors=new Map<string,Face[]>(), treads=new Map<string,Face[]>(), obstacles=new Map<string,InspectionSolid[]>();
  let faces=0, solidFaces=0, refs=0;
  function append<T extends InspectionBounds>(grid:Map<string,T[]>,f:T) {
    const a=cell(f.minX), b=cell(f.maxX), c=cell(f.minZ), d=cell(f.maxZ);
    if(![a,b,c,d].every(Number.isSafeInteger)||b-a>=MAX_AXIS_CELLS||d-c>=MAX_AXIS_CELLS)return false;
    refs+=(b-a+1)*(d-c+1);
    if(refs>MAX_REFS)return false;
    for(let j=c;j<=d;j++)for(let i=a;i<=b;i++){
      const k=key(i,j), l=grid.get(k);
      if(l)l.push(f);else grid.set(k,[f]);
    }
    return true;
  }
  function ingest(layer:Layer,top:boolean) {
    const {positions:p,indices,groundOverlays:overlay=[],stairTreads:stairs=[],surfaceRanges:tops=[],bridgeTops:spans=[],stackedTops:stackedSpans=[],residenceLeaves:leaves=[]}=layer;
    if(p.length%3||indices.length%3||(faces+=indices.length/3)>MAX_FACES||
       !validRanges(overlay,indices.length)||!validRanges(stairs,indices.length)||!validRanges(tops,indices.length)||
       !validRanges(spans,indices.length)||spans.some(([, ,owner])=>!owner)||
       !validRanges(stackedSpans,indices.length)||stackedSpans.some(([, ,owner])=>!owner)||(top&&stackedSpans.length)||
       !validRanges(leaves,indices.length)||leaves.some(([, ,id])=>!id)||(top&&leaves.length))return false;
    let range=0,step=0,currentTop=0,span=0,stack=0,leaf=0;
    const v=(i:number)=>p[i]*metresPerUnit;
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      if(Math.max(a,b,c)+2>=p.length)return false;
      while(range<overlay.length&&i>=overlay[range][1])range++;
      while(step<stairs.length&&i>=stairs[step][1])step++;
      const tagged=!top&&step<stairs.length&&i>=stairs[step][0];
      while(span<spans.length&&i>=spans[span][1])span++;
      const bridge=!top&&span<spans.length&&i>=spans[span][0]?spans[span][2]:undefined;
      while(stack<stackedSpans.length&&i>=stackedSpans[stack][1])stack++;
      const stackOwner=!top&&stack<stackedSpans.length&&i>=stackedSpans[stack][0]?stackedSpans[stack][2]:undefined;
      while(leaf<leaves.length&&i>=leaves[leaf][1])leaf++;
      const residenceLeafId=leaf<leaves.length&&i>=leaves[leaf][0]?leaves[leaf][2]:undefined;
      if((bridge&&tagged)||(residenceLeafId&&(bridge||tagged||stackOwner))||(stackOwner&&(bridge||tagged)))return false;
      if(!top&&range<overlay.length&&i>=overlay[range][0]){
        if(tagged||bridge||stackOwner||residenceLeafId)return false;
        continue;
      }
      if(top){
        if(topVertexCount){if(Math.max(a,b,c)>=topVertexCount*3)continue;}
        else {
          while(currentTop<tops.length&&i>=tops[currentTop][1])currentTop++;
          if(currentTop>=tops.length||i<tops[currentTop][0])continue;
        }
      }
      const x=v(a),y=v(a+1),z=v(a+2), bx=v(b),by=v(b+1),bz=v(b+2), cx=v(c),cy=v(c+1),cz=v(c+2);
      if(![x,y,z,bx,by,bz,cx,cy,cz].every(Number.isFinite))return false;
      const box={minX:Math.min(x,bx,cx),maxX:Math.max(x,bx,cx),minY:Math.min(y,by,cy),maxY:Math.max(y,by,cy),minZ:Math.min(z,bz,cz),maxZ:Math.max(z,bz,cz)};
      if(!top&&!bridge){
        const triangle=[{x,y,z},{x:bx,y:by,z:bz},{x:cx,y:cy,z:cz}] as const;
        if(!append(obstacles,{...box,triangle,...(residenceLeafId?{residenceLeafId}:{})}))return false;
        solidFaces++;
      }
      if(!top&&!tagged&&!bridge&&!stackOwner)continue;
      const ux=bx-x,uz=bz-z,vx=cx-x,vz=cz-z,det=ux*vz-uz*vx;
      if(Math.abs(det)<1e-10){if(tagged||bridge||stackOwner)return false;continue;}
      // Only top-facing authored stair triangles may provide extra footing.
      if((tagged||stackOwner)&&det>=0)return false;
      const uy=by-y,vy=cy-y,gx=(uy*vz-uz*vy)/det,gz=(ux*vy-uy*vx)/det;
      const face={...box,x,y,z,ux,uz,vx,vz,det,gx,gz,slope:Math.hypot(gx,gz)};
      // The tagged surface is a floor, not a low ceiling or side wall.
      if(stackOwner ? !append(stacked,{...face,owner:stackOwner}) : bridge ? !append(decks,{...face,owner:bridge}) : !append(tagged?treads:floors,face))return false;
    }
    return true;
  }
  if(!ingest(terrain,true)||(!floors.size&&!emptyOcean)||!solids.every(layer=>ingest(layer,false)))return;
  return {
    // Conservative planning estimate for JS cells, facets and their references.
    estimatedBytes:faces*320+solidFaces*144+refs*12+(floors.size+treads.size+obstacles.size+decks.size+stacked.size)*192,
    hasDecks:decks.size>0,
    deck(x:number,z:number,owners:readonly string[]):InspectionGround|undefined {
      let height:number|undefined,slope=0;
      for(const f of decks.get(key(cell(x),cell(z)))??[]){
        if(!owners.includes(f.owner))continue;
        const dx=x-f.x,dz=z-f.z,u=(dx*f.vz-dz*f.vx)/f.det,v=(f.ux*dz-f.uz*dx)/f.det;
        if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue;
        const y=f.y+f.gx*dx+f.gz*dz;
        if(height!==undefined&&Math.abs(height-y)>.012)return;
        height=y;slope=Math.max(slope,f.slope);
      }
      if(height!==undefined)return {heightM:height,slope,walkable:true};
    },
    /** Height-limited exact structure tops; never use current tower roof as
     * a ground substitute. Old road/house/terrain support is unchanged. */
    stackedSupport(x:number,z:number,owner:string,reachYM:number):InspectionGround|undefined{
      if(![x,z,reachYM].every(Number.isFinite)||!owner)return;
      let best=-Infinity,slope=0;
      for(const f of stacked.get(key(cell(x),cell(z)))??[]){
        if(f.owner!==owner)continue;
        const dx=x-f.x,dz=z-f.z,u=(dx*f.vz-dz*f.vx)/f.det,v=(f.ux*dz-f.uz*dx)/f.det;
        if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue;
        const y=f.y+f.gx*dx+f.gz*dz;if(y<=reachYM+1e-6&&y>best){best=y;slope=f.slope;}
      }
      if(Number.isFinite(best))return {heightM:best,slope,walkable:true};
    },
    hasTreads:treads.size>0,
    tread(q:Footprint):InspectionGround|null|undefined {
      if(![q.minX,q.maxX,q.minZ,q.maxZ].every(Number.isFinite)||q.minX>q.maxX||q.minZ>q.maxZ)return;
      const a=cell(q.minX),b=cell(q.maxX),c=cell(q.minZ),d=cell(q.maxZ);
      if(![a,b,c,d].every(Number.isSafeInteger)||b-a>2||d-c>2)return;
      let height=-Infinity,slope=0;
      const seen=new Set<Face>();
      for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)for(const f of treads.get(key(i,j))??[]){
        if(seen.has(f))continue;
        seen.add(f);
        const clip=clippedTread(f,q);
        for(const p of clip){
          const y=f.y+f.gx*(p.x-f.x)+f.gz*(p.z-f.z);
          height=Math.max(height,y);slope=Math.max(slope,f.slope);
        }
      }
      return Number.isFinite(height)?{heightM:height,slope,walkable:true}:null;
    },
    // This is geometric support only; the caller also checks wetness, legal
    // terrain and neighbour coverage. Discontinuous shared edges fail closed.
    support(x:number,z:number):InspectionGround|undefined{
      if(!Number.isFinite(x)||!Number.isFinite(z))return;
      let height:number|undefined,slope=0;
      for(const f of floors.get(key(cell(x),cell(z)))??[]){
        const dx=x-f.x,dz=z-f.z,u=(dx*f.vz-dz*f.vx)/f.det,v=(f.ux*dz-f.uz*dx)/f.det;
        if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue;
        const y=f.y+f.gx*dx+f.gz*dz;
        if(height!==undefined&&Math.abs(height-y)>.012)return;
        height=y;slope=Math.max(slope,f.slope);
      }
      if(height!==undefined)return {heightM:height,slope,walkable:true};
    },
    obstacles(box:InspectionBounds):readonly InspectionSolid[]|undefined{
      if(![box.minX,box.maxX,box.minY,box.maxY,box.minZ,box.maxZ].every(Number.isFinite)||
         box.minX>box.maxX||box.minY>box.maxY||box.minZ>box.maxZ)return;
      const a=cell(box.minX),b=cell(box.maxX),c=cell(box.minZ),d=cell(box.maxZ);
      if(![a,b,c,d].every(Number.isSafeInteger)||b-a>2||d-c>2)return;
      const found=new Set<InspectionSolid>();
      for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)
        for(const f of obstacles.get(key(i,j))??[])if(bounds(f,box))found.add(f);
      return [...found];
    }
  };
}
