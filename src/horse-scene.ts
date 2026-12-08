import * as pc from "playcanvas";
import { parseGlb, type AssetMesh } from "./asset-meshes.ts";
import { horseStateAt, type HorseHerd } from "./domestic-horses.ts";
import { greatCircleDistance, lonLatToSource, sourceToLonLat } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

const URLS = {
  hero:{upright:new URL("./models/horse_hero_upright.glb",import.meta.url).href,
    graze:new URL("./models/horse_hero_graze.glb",import.meta.url).href},
  close:{upright:new URL("./models/horse_close_upright.glb",import.meta.url).href,
    graze:new URL("./models/horse_close_graze.glb",import.meta.url).href},
};
type Tier=keyof typeof URLS;
type Pose=keyof typeof URLS.hero;
const MAX_VISIBLE=10, VISIBLE_RADIUS_M=95;
const variants=(["hero","close"] as const).flatMap(tier=>(["upright","graze"] as const).map(pose=>({tier,pose})));

function meshFor(device:pc.GraphicsDevice, model:AssetMesh) {
  const xyz=new Float32Array(model.indices.length*3),rgba=new Uint8Array(model.indices.length*4);
  const gamma=(n:number)=>Math.round(255*(n<=.0031308?12.92*n:1.055*n**(1/2.4)-.055));
  for(let i=0;i<model.indices.length;i++){
    const start=model.indices[i]*3,c=Math.floor(i/3)*3;
    xyz.set(model.positions.subarray(start,start+3),i*3);
    rgba.set([gamma(model.colors[c]/255),gamma(model.colors[c+1]/255),gamma(model.colors[c+2]/255),255],i*4);
  }
  const mesh=new pc.Mesh(device);
  mesh.setPositions(xyz);
  mesh.setNormals(pc.calculateNormals(xyz,Uint16Array.from({length:model.indices.length},(_,i)=>i)));
  mesh.setColors32(rgba);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** Preview only: the caller must supply authorized herds. The scene does not
 * infer horses from a field or invent ownership/water when none was resolved. */
export function createHorseScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Domestic fauna: horses"),device=app.graphicsDevice,material=new pc.StandardMaterial(),
    scaleValue=elevationToRenderY(1),scale=new pc.Vec3(scaleValue,scaleValue,scaleValue),
    pos=new pc.Vec3(),rot=new pc.Quat(),mat=new pc.Mat4(),
    format=pc.VertexFormat.getDefaultInstancingFormat(device);
  parent.addChild(root);root.enabled=false;
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.025,.025,.025);
  material.update();
  function part(source:AssetMesh,tier:Tier,pose:Pose){
    const mesh=meshFor(device,source),instance=new pc.MeshInstance(mesh,material),
      matrices=new Float32Array(MAX_VISIBLE*16),buffer=new pc.VertexBuffer(device,format,MAX_VISIBLE,{data:matrices,usage:pc.BUFFER_DYNAMIC}),
      entity=new pc.Entity(`Horse · ${tier} · ${pose}`);
    instance.setInstancing(buffer,false);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    root.addChild(entity);entity.enabled=false;
    return {mesh,instance,matrices,buffer,entity,tier,pose,triangles:source.triangles,count:0};
  }
  type Entry=ReturnType<typeof horseStateAt> & {code:string;ownerId:string;paddockId:string};
  let parts:ReturnType<typeof part>[]=[],entries:Entry[]=[],requested=false,disposed=false,
    lastHerds:readonly HorseHerd[]|null=null,lastX=NaN,lastZ=NaN,tick=-1,revision=-1,previousParts=0,tier:Tier="close";
  function prepare(){
    requested=true;
    void Promise.all(variants.map(async({tier,pose})=>{
      const response=await fetch(URLS[tier][pose]);
      if(!response.ok)throw new Error(`Horse mesh request failed: ${response.status}`);
      return parseGlb(await response.arrayBuffer());
    })).then(meshes=>{if(!disposed)parts=meshes.map((m,i)=>part(m,variants[i].tier,variants[i].pose));})
      .catch(error=>console.warn("Horse preview could not be displayed",error));
  }
  app.once("destroy",()=>{
    disposed=true;
    root.destroy();
    for(const p of parts){p.mesh.destroy();p.buffer.destroy();}
    material.destroy();
  });
  return {
    update(herds:readonly HorseHerd[],enabled:boolean,x:number,z:number,halfHeightM:number,fantasyTick:number){
      if(disposed)return;
      if(!enabled||halfHeightM>=85||!herds.length){root.enabled=false;entries=[];lastHerds=null;return;}
      const wanted:Tier=halfHeightM<25?"hero":"close";
      if(lastHerds===herds&&lastX===x&&lastZ===z&&tick===fantasyTick&&revision===frame.stats.rebases&&wanted===tier&&previousParts===parts.length)return;
      lastHerds=herds;lastX=x;lastZ=z;tick=fantasyTick;revision=frame.stats.rebases;tier=wanted;previousParts=parts.length;
      const focus=sourceToLonLat(x,z);
      entries=herds.flatMap(herd=>herd.members.map(member=>({herd,member,d:greatCircleDistance(member.position,focus)})))
        .filter(v=>v.d<=VISIBLE_RADIUS_M).sort((a,b)=>a.d-b.d||(a.member.code<b.member.code?-1:1)).slice(0,MAX_VISIBLE)
        .map(({herd,member})=>({...horseStateAt(member,tick),code:member.code,ownerId:herd.ownerId,paddockId:herd.paddockId}));
      if(entries.length&&!requested)prepare();
      for(const batch of parts)batch.count=0;
      for(const horse of entries){
        const batch=parts.find(p=>p.tier===tier&&p.pose===(horse.action==="graze"?"graze":"upright"));
        if(!batch)continue;
        const source=lonLatToSource(horse.position.lon,horse.position.lat),
          p=frame.sourceToRender(source.x,source.z,horse.position.elevation);
        pos.set(p.x,p.y,p.z);
        rot.setFromEulerAngles(0,horse.yaw,0);
        batch.matrices.set(mat.setTRS(pos,rot,scale).data,batch.count++*16);
      }
      for(const batch of parts){
        batch.instance.instancingCount=batch.count;
        batch.entity.enabled=batch.count>0;
        if(batch.count)batch.buffer.setData(batch.matrices);
      }
      root.enabled=entries.length>0&&parts.length>0;
    },
    evidence:()=>({tier,fantasyTick:tick,animals:entries,batches:parts.filter(p=>p.tier===tier)
      .map(p=>({pose:p.pose,triangles:p.triangles,count:root.enabled?p.count:0}))}),
  };
}
