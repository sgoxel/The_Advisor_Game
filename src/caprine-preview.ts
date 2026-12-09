import * as pc from "playcanvas";
import {caprineModel,type CaprinePose,type CaprineTier} from "./caprine-model.ts";
import {caprinesAt,type CaprineFlock,type CaprineSpecies} from "./domestic-caprines.ts";
import {enuToPosition,lonLatToSource} from "./planet.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";

type State=ReturnType<typeof caprinesAt>[number];
export function caprineRenderPlacement(frame:Pick<LocalRenderFrame,"sourceToRender">,s:State){
  const p=lonLatToSource(s.position.lon,s.position.lat),
    heading=enuToPosition({east:Math.sin(s.bearing),north:Math.cos(s.bearing),up:0},s.position),
    q=lonLatToSource(heading.lon,heading.lat),
    root=frame.sourceToRender(p.x,p.z,s.position.elevation),front=frame.sourceToRender(q.x,q.z,s.position.elevation);
  return {root,yaw:Math.atan2(front.x-root.x,front.z-root.z)*180/Math.PI};
}

export function createCaprinePreview(app:pc.AppBase,parent:pc.Entity,
  frame:Pick<LocalRenderFrame,"sourceToRender">,units=elevationToRenderY(1)){
  const root=new pc.Entity("Domestic livestock: caprines");
  const material=new pc.StandardMaterial();
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.update();parent.addChild(root);root.enabled=false;
  const meshes=new Map<string,pc.Mesh>(),slots=new Map<string,{entity:pc.Entity;item:pc.MeshInstance}>();
  const mesh=(species:CaprineSpecies,tier:CaprineTier,pose:CaprinePose)=>{
    const key=`${species}/${tier}/${pose}`,old=meshes.get(key);
    if(old)return old;
    const shape=caprineModel(species,tier,pose), loaded=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:shape.positions.length/3},(_,i)=>i);
    loaded.setPositions(shape.positions);loaded.setNormals(pc.calculateNormals(shape.positions,indices));
    loaded.setColors32(shape.colors);loaded.update(pc.PRIMITIVE_TRIANGLES);meshes.set(key,loaded);
    return loaded;
  };
  let disposed=false,shown:ReturnType<typeof project>[]=[];
  function project(s:State){return {...s,...caprineRenderPlacement(frame,s)};}
  app.once("destroy",()=>{disposed=true;root.destroy();for(const v of meshes.values())v.destroy();material.destroy();});
  return {
    update(flock:CaprineFlock|null,focused:boolean,tick:number,tier:CaprineTier){
      if(disposed)return;
      if(!flock||!focused){root.enabled=false;shown=[];return;}
      shown=caprinesAt(flock,tick).map(project);
      const ids=new Set(shown.map(s=>s.code));
      for(const [code,old] of slots)if(!ids.has(code)){old.entity.destroy();slots.delete(code);}
      for(const [index,s] of shown.entries()){
        const pose=s.action==="walk"?((tick+index)%2===0?"walk-a":"walk-b"):
          s.action==="rest"?"rest":"forage",
          renderMesh=mesh(flock.species,tier,pose);
        let slot=slots.get(s.code);
        if(!slot){
          const entity=new pc.Entity(s.code),item=new pc.MeshInstance(renderMesh,material);
          entity.addComponent("render",{meshInstances:[item],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          entity.setLocalScale(units,units,units);root.addChild(entity);slot={entity,item};slots.set(s.code,slot);
        }else if(slot.item.mesh!==renderMesh)slot.item.mesh=renderMesh;
        slot.entity.setLocalPosition(s.root.x,s.root.y,s.root.z);slot.entity.setLocalEulerAngles(0,s.yaw,0);
      }
      root.enabled=shown.length>0;
    },
    evidence:()=>shown.map(({code,action,bearing,position,root:projected,yaw})=>{
      const actual=slots.get(code)!.entity.getLocalPosition();
      return {code,action,bearing,position,projected,yaw,actual:{x:actual.x,y:actual.y,z:actual.z}};
    }),
  };
}
