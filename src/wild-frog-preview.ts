import * as pc from "playcanvas";
import { enuToPosition, lonLatToSource } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import { wildFrogModel, type FrogPose, type FrogTier } from "./wild-frog-model.ts";
import { wildFrogsAt, type WildFrogChorus } from "./wild-frog-chorus.ts";

type FrogState=ReturnType<typeof wildFrogsAt>[number];
export function frogRenderPlacement(frame:Pick<LocalRenderFrame,"sourceToRender">,s:FrogState) {
  const p=lonLatToSource(s.position.lon,s.position.lat),
    next=enuToPosition({east:Math.sin(s.bearing),north:Math.cos(s.bearing),up:0},s.position),
    q=lonLatToSource(next.lon,next.lat),
    ground=frame.sourceToRender(p.x,p.z,s.position.elevation),
    root=frame.sourceToRender(p.x,p.z,s.position.elevation+s.liftM),
    front=frame.sourceToRender(q.x,q.z,s.position.elevation);
  return {ground,root,yaw:Math.atan2(front.x-root.x,front.z-root.z)*180/Math.PI};
}

/** Draw only the already-resolved chorus. No gameplay or sound hooks. */
export function createWildFrogPreview(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Wild fauna: frog preview"),material=new pc.StandardMaterial(),
    meshes=new Map<string,pc.Mesh>(),slots=new Map<string,{entity:pc.Entity;key:string}>(),
    unit=elevationToRenderY(1);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.update();
  parent.addChild(root);root.enabled=false;
  function model(tier:FrogTier,pose:FrogPose) {
    const key=`${tier}/${pose}`,cached=meshes.get(key);
    if(cached)return cached;
    const m=wildFrogModel(tier,pose),mesh=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:m.positions.length/3},(_,i)=>i);
    mesh.setPositions(m.positions);mesh.setNormals(pc.calculateNormals(m.positions,indices));
    mesh.setColors32(m.colors);mesh.update(pc.PRIMITIVE_TRIANGLES);meshes.set(key,mesh);return mesh;
  }
  let disposed=false,entries:ReturnType<typeof project>[]=[];
  function project(s:FrogState){return {...s,...frogRenderPlacement(frame,s)};}
  app.once("destroy",()=>{disposed=true;root.destroy();for(const mesh of meshes.values())mesh.destroy();material.destroy();});
  return {
    update(chorus:WildFrogChorus|null,focused:boolean,tick:number,tier:FrogTier,actual?:readonly FrogState[]) {
      if(disposed)return;
      if(!chorus||!focused){root.enabled=false;entries=[];return;}
      entries=(actual??wildFrogsAt(chorus,tick)).map(project);
      const ids=new Set(entries.map(e=>e.code));
      for(const [id,slot] of slots)if(!ids.has(id)){slot.entity.destroy();slots.delete(id);}
      for(const e of entries){
        const key=`${tier}/${e.action}`;
        let slot=slots.get(e.code);
        if(slot?.key!==key){
          slot?.entity.destroy();
          const entity=new pc.Entity(e.code),item=new pc.MeshInstance(model(tier,e.action),material);
          entity.addComponent("render",{meshInstances:[item],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          root.addChild(entity);entity.setLocalScale(unit,unit,unit);slot={entity,key};slots.set(e.code,slot);
        }
        const {x,y,z}=e.root;slot.entity.setLocalPosition(x,y,z);slot.entity.setLocalEulerAngles(0,e.yaw,0);
      }
      root.enabled=entries.length>0;
    },
    evidence:()=>entries,
  };
}
