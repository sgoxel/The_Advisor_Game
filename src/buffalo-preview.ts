import * as pc from "playcanvas";
import { buffaloModel, type BuffaloPose, type BuffaloTier } from "./buffalo-model.ts";
import { buffaloStatesAt, type BuffaloHerd } from "./domestic-buffalo.ts";
import { lonLatToSource } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

type State=ReturnType<typeof buffaloStatesAt>[number];
const MAX_PREVIEW=8;

/** Wet animals stand on the bed, not on the elevation that mouse picking
 * uses for a water hit. Water remains independent of this model root. */
export function buffaloRenderPlacement(frame:Pick<LocalRenderFrame,"sourceToRender">,state:State) {
  const {x,z}=lonLatToSource(state.position.lon,state.position.lat), bed=state.position.elevation;
  return {root:frame.sourceToRender(x,z,bed),
    water:state.depthM>0?frame.sourceToRender(x,z,bed+state.depthM):null};
}

/** Draw only caller-authorized herd state; no water or occupancy is invented.
 * This preview module has no main-game entry point until a real registry exists. */
export function createBuffaloPreview(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Domestic fauna: buffalo preview"), material=new pc.StandardMaterial(),
    meshes=new Map<string,pc.Mesh>(), instances=new Map<string,{entity:pc.Entity;key:string}>(),
    size=elevationToRenderY(1);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.03,.03,.03);
  material.update();
  parent.addChild(root);root.enabled=false;
  function meshFor(tier:BuffaloTier,pose:BuffaloPose) {
    const key=`${tier}/${pose}`,found=meshes.get(key);
    if(found)return found;
    const data=buffaloModel(tier,pose),mesh=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:data.positions.length/3},(_,i)=>i);
    mesh.setPositions(data.positions);mesh.setNormals(pc.calculateNormals(data.positions,indices));mesh.setColors32(data.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);meshes.set(key,mesh);
    return mesh;
  }
  let entries:ReturnType<typeof projection>[]=[], last:BuffaloHerd|null=null,lastTick=-1,lastTier:BuffaloTier="hero",lastRebase=-1,disposed=false;
  function projection(state:State) {
    return {...state,...buffaloRenderPlacement(frame,state)};
  }
  app.once("destroy",()=>{
    disposed=true;
    root.destroy();
    for(const mesh of meshes.values())mesh.destroy();
    material.destroy();
  });
  return {
    update(herd:BuffaloHerd|null,enabled:boolean,tick:number,tier:BuffaloTier) {
      if(disposed)return;
      if(!herd||!enabled){root.enabled=false;entries=[];last=null;return;}
      if(herd===last&&lastTick===tick&&lastTier===tier&&lastRebase===frame.stats.rebases)return;
      last=herd;lastTick=tick;lastTier=tier;lastRebase=frame.stats.rebases;
      entries=buffaloStatesAt(herd,tick).slice(0,MAX_PREVIEW).map(projection);
      const live=new Set(entries.map(e=>e.code));
      for(const [code,slot] of instances)if(!live.has(code)){slot.entity.destroy();instances.delete(code);}
      for(const state of entries){
        const pose:BuffaloPose=state.action==="wallow"?"wallow":"upright",key=`${tier}/${pose}`;
        let slot=instances.get(state.code);
        if(slot?.key!==key){
          slot?.entity.destroy();
          const entity=new pc.Entity(state.code),mesh=new pc.MeshInstance(meshFor(tier,pose),material);
          entity.addComponent("render",{meshInstances:[mesh],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          root.addChild(entity);entity.setLocalScale(size,size,size);
          slot={entity,key};instances.set(state.code,slot);
        }
        const p=state.root;
        slot.entity.setLocalPosition(p.x,p.y,p.z);
        slot.entity.setLocalEulerAngles(0,state.yaw,0);
      }
      root.enabled=entries.length>0;
    },
    evidence:()=>({tier:lastTier,tick:lastTick,entries}),
  };
}
