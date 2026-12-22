import * as pc from "playcanvas";
import { buildMarketProp, MARKET_PROP_KINDS, marketPropRecipe, type MarketPropDraw, type MarketPropKind } from "./market-prop-art.ts";
import { createMedievalPropSurface } from "./medieval-prop-art.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { elevationToRenderY, type LocalRenderFrame, type RenderPoint } from "./render-frame.ts";

export type WorldMarketPropReceipt = Readonly<{
  id:string; kind:MarketPropKind; variant:0|1;
  /** Canonical equirectangular source x/z, final ground elevation y in metres. */
  x:number; z:number; y:number; yaw:number;
}>;
export type WorldMarketPropTile = Readonly<{serial:number;receipts:readonly WorldMarketPropReceipt[]}>;
type Focus=Readonly<{x:number;z:number}>;
type Quality="auto"|"low"|"medium"|"high";
type DrawKey=`${MarketPropKind}/${0|1}`;
type Projected={row:WorldMarketPropReceipt;ground:RenderPoint};
type Batch={
  entity:pc.Entity; mesh:pc.Mesh; buffer:pc.VertexBuffer; matrix:Float32Array;
  instance:pc.MeshInstance; triangles:number; rows:readonly Projected[];
};
type XYZ=Parameters<MarketPropDraw["quad"]>[0];
type RGB=Parameters<MarketPropDraw["quad"]>[4];

const LOW_LIMIT=120, NORMAL_LIMIT=160;
const LOW_RADIUS_M=64, NORMAL_RADIUS_M=92;
const CELL=elevationToRenderY(16);
const ATLAS_BASE_BYTES=2*96*32*4;
const validKinds:ReadonlySet<string>=new Set(MARKET_PROP_KINDS);
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const keyFor=(row:WorldMarketPropReceipt):DrawKey=>`${row.kind}/${row.variant}`;
const valid=(row:WorldMarketPropReceipt)=>Boolean(row.id)&&validKinds.has(row.kind)&&
  (row.variant===0||row.variant===1)&&Number.isFinite(row.x)&&Number.isFinite(row.z)&&Number.isFinite(row.y)&&Number.isFinite(row.yaw);
const samePose=(a:WorldMarketPropReceipt,b:WorldMarketPropReceipt)=>
  a===b||(a.id===b.id&&a.x===b.x&&a.z===b.z&&a.y===b.y&&a.yaw===b.yaw);

/** Ground-centred metric dimensions are applied to the completed model, not
 * to source degrees. Reproject the +Z direction with the same yaw as
 * offsetLocal (positive yaw turns local +Z toward local +X). */
function marketPropPose(frame:LocalRenderFrame,point:Projected){
  const {row,ground}=point,scale=sourceUnitsPerMetreAt(row.z);
  const ahead=frame.sourceToRender(row.x+Math.sin(row.yaw)*scale.x,row.z+Math.cos(row.yaw)*scale.z,row.y);
  const dx=ahead.x-ground.x,dz=ahead.z-ground.z;
  return Math.hypot(dx,dz)>1e-10?Math.atan2(dx,dz)*180/Math.PI:row.yaw*180/Math.PI;
}

/** Source art is UV-mapped onto the same tiny diffuse + normal atlas as
 * the existing prop pilot. Both winding and separate material faces are
 * preserved; no plane represents a whole solid model. */
function createMarketMesh(device:pc.GraphicsDevice,kind:MarketPropKind,variant:0|1){
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],uvs:number[]=[];
  const recipe=marketPropRecipe(kind,variant);
  function triangle(a:XYZ,b:XYZ,c:XYZ,color:RGB,uv:readonly [readonly [number,number],readonly [number,number],readonly [number,number]]){
    const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,length=Math.hypot(nx,ny,nz);
    if(length<1e-10)return;
    [a,b,c].forEach((point,i)=>{
      positions.push(...point);normals.push(nx/length,ny/length,nz/length);
      colors.push(...color,255);uvs.push(...uv[i]);
    });
  }
  const quad:MarketPropDraw["quad"]=(a,b,c,d,color,band=0)=>{
    const u=band/3+.009,U=(band+1)/3-.009,v=.025,V=.975;
    triangle(a,b,c,color,[[u,v],[U,v],[U,V]]);
    triangle(a,c,d,color,[[u,v],[U,V],[u,V]]);
  };
  const box:MarketPropDraw["box"]=(cx,cy,cz,w,h,d,color,band=0)=>{
    const x=cx-w/2,X=cx+w/2,y=cy-h/2,Y=cy+h/2,z=cz-d/2,Z=cz+d/2;
    quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],color,band);
    quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z],color,band);
    quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],color,band);
    quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],color,band);
    quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],color,band);
    quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],color,band);
  };
  buildMarketProp({box,quad},recipe);
  const triangles=positions.length/9;
  if(!triangles||triangles>recipe.maxTriangles)throw new RangeError(`${recipe.variantId}: market mesh triangle budget (${triangles})`);
  const mesh=new pc.Mesh(device);
  mesh.setPositions(positions);mesh.setNormals(normals);mesh.setUvs(0,uvs);mesh.setColors32(colors);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return {mesh,triangles};
}

/** Consume only accepted visible packet receipts. Vary selection by local
 * position and quality, never view angle. A serial roster change resolves
 * ownership; a rebase reprojects transforms without rebuilding any resource. */
export function createWorldMarketPropScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
  const device=app.graphicsDevice,root=new pc.Entity("Market and street props",app),
    surface=createMedievalPropSurface(device),format=pc.VertexFormat.getDefaultInstancingFormat(device);
  const groups=new Map<DrawKey,Batch>(),slots=new Map<number,Map<number,Projected[]>>();
  const matrix=new pc.Mat4(),position=new pc.Vec3(),rotation=new pc.Quat(),size=new pc.Vec3();
  let sources=new Map<number,readonly WorldMarketPropReceipt[]>(),owned:WorldMarketPropReceipt[]=[];
  let rebases=-1,lastX=NaN,lastZ=NaN,lastQuality:Quality|undefined;
  let needsSelection=true,disposed=false,uploads=0,duplicates=0,selectedCount=0;
  let radiusM=NORMAL_RADIUS_M,budget=NORMAL_LIMIT;
  root.enabled=false;parent.addChild(root);

  function makeBatch(kind:MarketPropKind,variant:0|1):Batch{
    const {mesh,triangles}=createMarketMesh(device,kind,variant),data=new Float32Array(NORMAL_LIMIT*16);
    const buffer=new pc.VertexBuffer(device,format,NORMAL_LIMIT,{usage:pc.BUFFER_DYNAMIC});
    const instance=new pc.MeshInstance(mesh,surface.material);
    instance.setInstancing(buffer,false);instance.instancingCount=0;
    const entity=new pc.Entity(`Market prop · ${kind}/${variant}`,app);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    entity.enabled=false;root.addChild(entity);
    return {entity,mesh,buffer,matrix:data,instance,triangles,rows:[]};
  }
  function refreshSources(tiles:readonly WorldMarketPropTile[]){
    // Tile serials are unique per accepted upload; the collection order is
    // not authoritative. Receipt arrays are immutable until another serial.
    if(tiles.length===sources.size&&tiles.every(t=>sources.get(t.serial)===t.receipts))return false;
    sources=new Map(tiles.map(t=>[t.serial,t.receipts]));
    const ids=new Set<string>(),unique:WorldMarketPropReceipt[]=[];
    duplicates=0;
    for(const [,rows] of [...sources].sort((a,b)=>b[0]-a[0])){
      for(const row of rows){
        if(!valid(row))continue;
        if(ids.has(row.id)){duplicates++;continue;}
        ids.add(row.id);unique.push(row);
      }
    }
    owned=unique;
    return true;
  }
  function reindex(){
    slots.clear();
    for(const row of owned){
      const ground=frame.sourceToRender(row.x,row.z,row.y);
      if(!Number.isFinite(ground.x)||!Number.isFinite(ground.z)||!Number.isFinite(ground.y))continue;
      const x=Math.floor(ground.x/CELL),z=Math.floor(ground.z/CELL),point={row,ground};
      let byX=slots.get(z);if(!byX){byX=new Map();slots.set(z,byX);}
      const list=byX.get(x);if(list)list.push(point);else byX.set(x,[point]);
    }
  }
  function select(focus:Focus){
    if(!Number.isFinite(focus.x)||!Number.isFinite(focus.z))return [];
    const at=frame.sourceToRender(focus.x,focus.z),radius=elevationToRenderY(radiusM),r2=radius*radius;
    if(!Number.isFinite(at.x)||!Number.isFinite(at.z))return [];
    const candidates:{point:Projected;distanceSq:number}[]=[];
    for(let iz=Math.floor((at.z-radius)/CELL),endZ=Math.floor((at.z+radius)/CELL);iz<=endZ;iz++){
      const byX=slots.get(iz);if(!byX)continue;
      for(let ix=Math.floor((at.x-radius)/CELL),endX=Math.floor((at.x+radius)/CELL);ix<=endX;ix++){
        const entries=byX.get(ix);
        if(!entries)continue;
        for(const point of entries){
          const d=(point.ground.x-at.x)**2+(point.ground.z-at.z)**2;
          if(d<=r2)candidates.push({point,distanceSq:d});
        }
      }
    }
    candidates.sort((a,b)=>a.distanceSq-b.distanceSq||order(a.point.row.id,b.point.row.id));
    return candidates.slice(0,budget).map(item=>item.point);
  }
  function apply(batch:Batch,rows:readonly Projected[],force:boolean){
    if(!rows.length){batch.entity.enabled=false;batch.instance.instancingCount=0;batch.rows=[];return;}
    if(!force&&rows.length===batch.rows.length&&rows.every((p,i)=>samePose(p.row,batch.rows[i].row))){
      batch.entity.enabled=true;return;
    }
    const {kind,variant}=rows[0].row, [w,h,d]=marketPropRecipe(kind,variant).sizeM;
    size.set(elevationToRenderY(w),elevationToRenderY(h),elevationToRenderY(d));
    rows.forEach((p,i)=>{
      position.set(p.ground.x,p.ground.y+size.y*.5,p.ground.z);
      rotation.setFromEulerAngles(0,marketPropPose(frame,p),0);
      batch.matrix.set(matrix.setTRS(position,rotation,size).data,i*16);
    });
    if(!batch.buffer.setData(batch.matrix))throw new Error("Market instance buffer upload failed");
    uploads++;
    batch.instance.instancingCount=rows.length;batch.rows=rows;batch.entity.enabled=true;
  }
  function update(visible:boolean,tiles:readonly WorldMarketPropTile[],focus:Focus,quality:Quality){
    if(disposed)return;
    root.enabled=visible&&tiles.length>0;
    if(!root.enabled)return;
    const changed=refreshSources(tiles),shifted=rebases!==frame.stats.rebases;
    if(changed||shifted){rebases=frame.stats.rebases;reindex();needsSelection=true;}
    if(!needsSelection&&quality===lastQuality&&focus.x===lastX&&focus.z===lastZ)return;
    budget=quality==="low"?LOW_LIMIT:NORMAL_LIMIT;
    radiusM=quality==="low"?LOW_RADIUS_M:NORMAL_RADIUS_M;
    const targets=new Map<DrawKey,Projected[]>(),selected=select(focus);
    for(const point of selected){
      const k=keyFor(point.row),list=targets.get(k);
      if(list)list.push(point);else targets.set(k,[point]);
    }
    for(const [k,list] of targets){
      // Stable ID order means distance swaps alone do not churn GPU slots.
      list.sort((a,b)=>order(a.row.id,b.row.id));
      let batch=groups.get(k);
      if(!batch){const {kind,variant}=list[0].row;batch=makeBatch(kind,variant);groups.set(k,batch);}
      apply(batch,list,shifted);
    }
    for(const [k,b] of groups)if(!targets.has(k))apply(b,[],false);
    selectedCount=selected.length;
    lastQuality=quality;lastX=focus.x;lastZ=focus.z;needsSelection=false;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;app.off("destroy",dispose);root.destroy();
    for(const b of groups.values()){b.buffer.destroy();b.mesh.destroy();}
    groups.clear();slots.clear();sources.clear();owned=[];
    surface.dispose();
  }
  app.once("destroy",dispose);
  return {update,dispose,evidence(){
    let draws=0,triangles=0,instanceBytes=0;
    const ids:string[]=[],batchCounts:Partial<Record<DrawKey,number>>={};
    const visible=!disposed&&root.enabled;
    for(const [k,b] of groups){
      if(visible&&b.entity.enabled){
        draws++;triangles+=b.rows.length*b.triangles;batchCounts[k]=b.rows.length;
        for(const point of b.rows)ids.push(point.row.id);
      }
      instanceBytes+=b.matrix.byteLength;
    }
    return {
      count:visible?selectedCount:0,draws,triangles,budget,radiusM,uploads,instanceBytes,ids:ids.sort(order),batchCounts,
      atlasBaseBytes:disposed?0:ATLAS_BASE_BYTES,allocatedBatches:groups.size,
      ownedReceipts:owned.length,duplicateReceipts:duplicates,
    };
  }};
}
