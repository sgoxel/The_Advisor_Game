import * as pc from "playcanvas";
import { wildDuckModel, type DuckTier, type DuckVisualKey } from "./wild-duck-model.ts";
import { duckFacingPoint, wildDucksAt, type WildDuckRaft, type WildDuckState } from "./wild-duck-raft.ts";
import { lonLatToSource } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

export const DUCK_VISUAL_SAMPLE_MS=200;
export const DUCK_VISUAL_MAX_MESHES=4;
const phaseSalt=(code:string)=>{let h=2166136261;for(let i=0;i<code.length;i++)h=Math.imul(h^code.charCodeAt(i),16777619);return(h>>>0)/4294967296;};
/** No idle/look/feeding inference from camera or swim. Native phase already
 * proves the duck is stationary on its certified water lane. */
export function duckStationaryVisualKey(tier:DuckTier,action:WildDuckState["action"],code:string,elapsedS:number):DuckVisualKey|undefined{
 if(tier!=="hero"||action==="swim"||!code||!Number.isFinite(elapsedS)||elapsedS<0)return;
 const q=elapsedS/(action==="dabble"?1.4:2.4)+phaseSalt(code),half=q-Math.floor(q)<.5;
 if(action==="dabble")return half?"dabble-dip":"dabble-lift";
 if(action==="preen")return half?"preen-nuzzle":"preen-release";
}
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
    models=new Map<string,pc.Mesh>(), instances=new Map<string,{entity:pc.Entity;draw:pc.MeshInstance;key:string;serial:number;visual?:DuckVisualKey}>(),
    size=elevationToRenderY(1);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.035,.035,.035);
  material.update();
  parent.addChild(root);
  root.enabled=false;
  function meshFor(tier:DuckTier, pose:WildDuckState["action"],visual?:DuckVisualKey) {
    const key=`${tier}/${pose}/${visual??"stock"}`, found=models.get(key);
    if(found) return found;
    const data=wildDuckModel(tier,pose,visual), mesh=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:data.positions.length/3},(_,i)=>i);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions,indices));
    mesh.setColors32(data.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    // Keep each shared mesh alive when its last actor is hidden or retired.
    mesh.incRefCount();models.set(key,mesh);
    return mesh;
  }
  let entries:ReturnType<typeof project>[]=[], disposed=false, last:WildDuckRaft|null=null,
    lastTick=-1,lastRebase=-1,lastTier:DuckTier="hero",visualSlot=-1,created=0,retired=0,meshSwaps=0;
  function project(state:WildDuckState) { return {...state,...duckRenderPlacement(frame,state)}; }
  app.once("destroy",()=>{
    disposed=true;
    root.destroy();
    for(const model of models.values()){model.decRefCount();if(model.refCount<1)model.destroy();}
    models.clear();instances.clear();
    material.destroy();
  });
  return {
    update(raft:WildDuckRaft|null, focused:boolean,tick:number,tier:DuckTier,
      actual?:readonly WildDuckState[]) {
      if(disposed) return;
      if(!raft || !focused) {root.enabled=false; entries=[]; last=null;visualSlot=-1;return;}
      const slotId=tier==="hero"?Math.floor(performance.now()/DUCK_VISUAL_SAMPLE_MS):-1;
      const baseDue=raft!==last||tick!==lastTick||tier!==lastTier||frame.stats.rebases!==lastRebase;
      const visualDue=tier==="hero"&&entries.some(e=>e.action!=="swim")&&slotId!==visualSlot;
      if(!baseDue&&!visualDue)return;
      if(baseDue){
        last=raft;lastTick=tick;lastTier=tier;lastRebase=frame.stats.rebases;
        entries=(actual??wildDucksAt(raft,tick)).map(project);
        const live=new Set(entries.map(e=>e.code));
        for(const [code,slot] of instances) if(!live.has(code)) {slot.entity.destroy();instances.delete(code);retired++;}
      }
      // A visual-only sample never re-reads movement or transforms. The same
      // actor and MeshInstance outlive every valid phase and LOD change.
      visualSlot=slotId;
      for(const e of entries) {
        const visual=duckStationaryVisualKey(tier,e.action,e.code,slotId*DUCK_VISUAL_SAMPLE_MS/1000);
        const key=`${tier}/${e.action}/${visual??"stock"}`;
        let slot=instances.get(e.code);
        if(!slot) {
          const entity=new pc.Entity(e.code), mesh=meshFor(tier,e.action,visual),draw=new pc.MeshInstance(mesh,material);
          draw.setCustomAabb(mesh.aabb);
          entity.addComponent("render",{meshInstances:[draw],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          root.addChild(entity);
          entity.setLocalScale(size,size,size);
          slot={entity,draw,key,serial:++created,visual};
          instances.set(e.code,slot);
        }else if(slot.key!==key){
          const mesh=meshFor(tier,e.action,visual);
          slot.draw.mesh=mesh;
          // MeshInstance's internally remembered mesh-bound version need not
          // differ between cached meshes. Bind the exact new local bounds.
          slot.draw.setCustomAabb(mesh.aabb);slot.key=key;slot.visual=visual;meshSwaps++;
        }
        if(baseDue){
          slot.entity.setLocalPosition(e.root.x,e.root.y,e.root.z);
          slot.entity.setLocalEulerAngles(0,e.yaw,0);
        }
      }
      root.enabled=entries.length>0;
    },
    evidence:()=>entries.map(e=>({...e,visualKey:instances.get(e.code)?.visual,entitySerial:instances.get(e.code)?.serial})),
    visualEvidence:()=>({created,retired,meshSwaps,modelsCached:models.size,live:root.enabled?instances.size:0}),
  };
}
