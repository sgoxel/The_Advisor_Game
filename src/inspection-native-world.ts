import {inspectionCollision,type InspectionBounds,type InspectionSolid} from "./inspection-contact.ts";
import type {InspectionCollision,InspectionGround} from "./inspection-locomotion.ts";
import type {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {LocalRenderFrame,type PatchTransform} from "./render-frame.ts";
import type {Tile} from "./world.ts";
import type {buildResidenceWalkContact} from "./residence-walk-contact.ts";

type TileIndex=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
type SourcePoint=Readonly<{x:number;z:number}>;
type Patch=Readonly<{transform:PatchTransform;cos:number;sin:number}>;
type Input=Readonly<{
  // A session uses a fixed ENU origin independent of render rebases.
  frame:LocalRenderFrame;
  // Only currently enabled fine detail bins with a matching upload serial.
  index(tile:Tile):TileIndex|undefined;
  tileAtSource(p:SourcePoint):Tile|undefined;
  // Includes the centre and every potential neighbouring emitter. No centre
  // or incomplete supply shall mean "ordinary, no nearby walls".
  neighbourhood(tile:Tile):readonly Tile[]|undefined;
  // Authority must prove the same live rendered tile/upload and exact visible leaf.
  openResidenceLeaf?(tile:Tile,interiorId:string):boolean;
  activeResidenceLeaf?(bounds:InspectionBounds):readonly InspectionSolid[];
  activeResidence?():ReturnType<typeof buildResidenceWalkContact>;
  /** Exact current visible structure owner, with a ground-floor datum for
   * ordinary initial footing. No permission for unloaded/stale geometry. */
  stackedStructure?(p:SourcePoint):{owner:string;tileKey:string;foundationYM:number;inside?:boolean}|undefined;
  presentedNatureSolids?(tile:Tile,transform:PatchTransform,bounds:InspectionBounds):readonly InspectionSolid[];
  isDryWalkable?(p:SourcePoint):boolean;
  classifySupport?(p:SourcePoint): {kind:"dry"} | {kind:"dryBridgeLanding";heightM:number} | {
    kind:"bridge";heightM:number;owners:readonly string[];dryLanding:boolean;
  } | undefined;
}>;

export function createInspectionNativeWorld(input:Input):InspectionCollision & {portalSurfacePoint(x:number,z:number):InspectionGround|undefined} {
  const transforms=new Map<string,Patch>();
  const at=(tile:Tile)=>{
    const old=transforms.get(tile.key);
    if(old)return old;
    const transform=input.frame.patchTransform(tile), r=transform.yawDegrees*Math.PI/180,
      patch={transform,cos:Math.cos(r),sin:Math.sin(r)};
    transforms.set(tile.key,patch);
    if(transforms.size>64)transforms.delete(transforms.keys().next().value!);
    return patch;
  };
  const local=(p:Patch,x:number,z:number)=>{
    const dx=x-p.transform.x*SCALE,dz=z-p.transform.z*SCALE;
    return {x:p.cos*dx-p.sin*dz,z:p.sin*dx+p.cos*dz};
  };
  const global=(p:Patch,x:number,z:number)=>({
    x:p.transform.x*SCALE+p.cos*x+p.sin*z,
    z:p.transform.z*SCALE-p.sin*x+p.cos*z,
  });
  const reshape=(a:InspectionBounds,apply:(x:number,z:number)=>SourcePoint):InspectionBounds=>{
    const corners=[apply(a.minX,a.minZ),apply(a.minX,a.maxZ),apply(a.maxX,a.minZ),apply(a.maxX,a.maxZ)];
    return {...a,minX:Math.min(...corners.map(q=>q.x)),maxX:Math.max(...corners.map(q=>q.x)),
      minZ:Math.min(...corners.map(q=>q.z)),maxZ:Math.max(...corners.map(q=>q.z))};
  };
  const source=(x:number,z:number)=>input.frame.renderToSource(x/SCALE,z/SCALE);
  function ringAt(x:number,z:number){
    const centre=input.tileAtSource(source(x,z));
    if(!centre)return;
    const ring=input.neighbourhood(centre);
    if(!ring||ring.length!==9||!ring.some(tile=>tile.key===centre.key)||
      new Set(ring.map(tile=>tile.key)).size!==9||ring.some(t=>t.level!==centre.level))return;
    return ring;
  }
  function nativeSupport(x:number,z:number):InspectionGround|undefined {
      const p=source(x,z),tile=input.tileAtSource(p);
      if(!tile)return;
      const idx=input.index(tile);
      if(!idx)return;
      const support=input.classifySupport ? input.classifySupport(p) :
        input.isDryWalkable?.(p) ? {kind:"dry" as const} : undefined;
      if(!support)return;
      if(support.kind==="bridge"){
        // A rendered bridge quad can cross its midpoint-owner tile boundary.
        // Accept only loaded, tagged triangles for the canonical road.
        const ring=ringAt(x,z);
        if(!ring)return;
        let floor:InspectionGround|undefined;
        for(const ownerTile of ring){
          const ix=input.index(ownerTile);
          if(!ix)return;
          if(!ix.hasDecks)continue;
          const q=local(at(ownerTile),x,z), hit=ix.deck(q.x,q.z,support.owners);
          if(!hit)continue;
          if(Math.abs(hit.heightM-support.heightM)>.15 || (floor&&Math.abs(hit.heightM-floor.heightM)>.012))return;
          if(!floor||hit.slope>floor.slope)floor=hit;
        }
        if(floor||!support.dryLanding)return floor;
        // Ownership can begin slightly before the rendered deck. On the dry,
        // graded road only, use the native terrain until the timber starts.
        // No synthetic height and no fallback over the river or missing tiles.
        const q=local(at(tile),x,z),ground=idx.support(q.x,q.z);
        if(ground&&Math.abs(ground.heightM-support.heightM)<=.15)return ground;
        return;
      }
      const q=local(at(tile),x,z);
      const native=idx.support(q.x,q.z);
      if(support.kind==="dryBridgeLanding"){
        // Continuity must be confirmed by the actual loaded, low-grade
        // road mesh. The ordinary swept-body/rail tests still apply.
        if(!native?.walkable||!Number.isFinite(support.heightM)||
          !Number.isFinite(native.slope)||native.slope<0||native.slope>.12||
          Math.abs(native.heightM-support.heightM)>.10)return;
      }
      return native;
  }
  const collision=inspectionCollision({
    supports:nativeSupport,
    tread(x,z,r){
      const ring=ringAt(x,z);
      if(!ring)return;
      const square={minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r,minY:0,maxY:0};
      let height:InspectionGround|null=null;
      for(const tile of ring){
        const idx=input.index(tile);
        if(!idx)return;
        if(!idx.hasTreads)continue;
        const tr=at(tile),hit=idx.tread(reshape(square,(x,z)=>local(tr,x,z)));
        if(hit===undefined)return;
        if(hit&&(!height||hit.heightM>height.heightM))height=hit;
      }
      return height;
    },
    solids(a){
      const ring=ringAt((a.minX+a.maxX)/2,(a.minZ+a.maxZ)/2);
      if(!ring)return;
      const solid:InspectionSolid[]=[];
      for(const tile of ring){
        const idx=input.index(tile);
        if(!idx)return;
        const tr=at(tile),box=reshape(a,(x,z)=>local(tr,x,z)), detected=idx.obstacles(box);
        if(!detected)return;
        for(const blocker of detected){
          if(blocker.residenceLeafId&&input.openResidenceLeaf?.(tile,blocker.residenceLeafId))continue;
          const b=reshape(blocker,(x,z)=>global(tr,x,z)), t=blocker.triangle;
          if(t){
            const point=(v:typeof t[number])=>({...global(tr,v.x,v.z),y:v.y});
            solid.push({...b,triangle:[point(t[0]),point(t[1]),point(t[2])]});
          }else solid.push(b);
        }
      }
      solid.push(...(input.activeResidenceLeaf?.(a)??[]));
      const room=input.activeResidence?.();
      if(room)solid.push(...room.solids(a));
      else if(input.presentedNatureSolids)for(const tile of ring)solid.push(...input.presentedNatureSolids(tile,at(tile).transform,a));
      return solid;
    },
  });
  return {
    ...collision,
    // Only for constituent samples of a certified portal footprint. This
    // is the same classified native terrain, not a replacement ground API.
    portalSurfacePoint:nativeSupport,
    ground(x,z,radius,reachYM){
      const room=input.activeResidence?.()?.ground(x,z,radius,reachYM);
      if(room){
        const ring=ringAt(x,z);
        if(!ring||ring.some(tile=>!input.index(tile)))return;
        return room.hit;
      }
      const tower=input.stackedStructure?.(source(x,z));
      if(!tower)return collision.ground(x,z,radius);
      const ring=ringAt(x,z);
      if(!ring||ring.some(tile=>!input.index(tile)))return;
      if(![x,z,radius,tower.foundationYM].every(Number.isFinite)||radius<=0)return;
      const reach=reachYM===undefined?tower.foundationYM+.02:reachYM;
      if(!Number.isFinite(reach))return;
      let best=-Infinity,slope=0;
      for(const dx of [-radius-.012,0,radius+.012])for(const dz of [-radius-.012,0,radius+.012]){
        const X=x+dx,Z=z+dz,p=source(X,Z),v=input.stackedStructure?.(p),t=input.tileAtSource(p);
        let hit:InspectionGround|undefined;
        if(v&&v.inside!==false){
          if(v.owner!==tower.owner||v.tileKey!==tower.tileKey||t?.key!==v.tileKey)return;
          const index=input.index(t),q=local(at(t),X,Z);
          hit=index?.stackedSupport(q.x,q.z,v.owner,reach);
        }else{
          // Ordinary dry native doorstep support only outside the exact
          // authored footprint; never borrow terrain through an inner shaft.
          hit=nativeSupport(X,Z);
        }
        if(!hit?.walkable||hit.heightM>reach+.0001)return;
        if(hit.heightM>best){best=hit.heightM;slope=hit.slope;}
      }
      if(Number.isFinite(best))return {heightM:best,slope,walkable:true};
    }
  };
}
