import * as pc from "playcanvas";
import { wildDuckModel, type DuckTier } from "./wild-duck-model.ts";
import { duckFacingPoint, wildDucksAt, type WildDuckRaft, type WildDuckState } from "./wild-duck-raft.ts";
import { lonLatToSource } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

export function duckRenderPlacement(frame:Pick<LocalRenderFrame,"sourceToRender">,state:WildDuckState) {
  const {x,z}=lonLatToSource(state.position.lon,state.position.lat), target=duckFacingPoint(state),
    t=lonLatToSource(target.lon,target.lat), y=state.position.elevation,
    root=frame.sourceToRender(x,z,y), ahead=frame.sourceToRender(t.x,t.z,y),
    yaw=Math.atan2(ahead.x-root.x,ahead.z-root.z)*180/Math.PI;
  return {root,yaw};
}

/** Draw supplied resolved facts; no lake discovery, occupancy, or gameplay hooks. */
export function createWildDuckPreview(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Wild fauna: duck preview"), material=new pc.StandardMaterial(),
    models=new Map<string,pc.Mesh>(), instances=new Map<string,{entity:pc.Entity;key:string}>(),
    size=elevationToRenderY(1);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.035,.035,.035);
  material.update();
  parent.addChild(root);
  root.enabled=false;
  function meshFor(tier:DuckTier, pose:WildDuckState["action"]) {
    const key=`${tier}/${pose}`, found=models.get(key);
    if(found) return found;
    const data=wildDuckModel(tier,pose), mesh=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:data.positions.length/3},(_,i)=>i);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions,indices));
    mesh.setColors32(data.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    models.set(key,mesh);
    return mesh;
  }
  let entries:ReturnType<typeof project>[]=[], disposed=false, last:WildDuckRaft|null=null,
    lastTick=-1,lastRebase=-1,lastTier:DuckTier="hero";
  function project(state:WildDuckState) { return {...state,...duckRenderPlacement(frame,state)}; }
  app.once("destroy",()=>{
    disposed=true;
    root.destroy();
    for(const model of models.values()) model.destroy();
    material.destroy();
  });
  return {
    update(raft:WildDuckRaft|null, focused:boolean,tick:number,tier:DuckTier,
      actual?:readonly WildDuckState[]) {
      if(disposed) return;
      if(!raft || !focused) {root.enabled=false; entries=[]; last=null; return;}
      if(raft===last && tick===lastTick && tier===lastTier && frame.stats.rebases===lastRebase) return;
      last=raft;lastTick=tick;lastTier=tier;lastRebase=frame.stats.rebases;
      entries=(actual??wildDucksAt(raft,tick)).map(project);
      const live=new Set(entries.map(e=>e.code));
      for(const [code,slot] of instances) if(!live.has(code)) {slot.entity.destroy(); instances.delete(code);}
      for(const e of entries) {
        const key=`${tier}/${e.action}`;
        let slot=instances.get(e.code);
        if(slot?.key!==key) {
          slot?.entity.destroy();
          const entity=new pc.Entity(e.code), mesh=new pc.MeshInstance(meshFor(tier,e.action),material);
          entity.addComponent("render",{meshInstances:[mesh],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          root.addChild(entity);
          entity.setLocalScale(size,size,size);
          slot={entity,key};
          instances.set(e.code,slot);
        }
        slot.entity.setLocalPosition(e.root.x,e.root.y,e.root.z);
        slot.entity.setLocalEulerAngles(0,e.yaw,0);
      }
      root.enabled=entries.length>0;
    },
    evidence:()=>entries,
  };
}
