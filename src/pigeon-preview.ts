import * as pc from "playcanvas";
import {pigeonModel,type PigeonPose,type PigeonTier} from "./pigeon-model.ts";
import {enuToPosition,lonLatToSource} from "./planet.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";
import {pigeonsAt,type PigeonFlock} from "./settlement-pigeons.ts";

type PigeonState=ReturnType<typeof pigeonsAt>[number];
const wingCycle=["up","level","down","level"] as const;
/** Visual phase only. It doesn't affect the independently resolved flight. */
export function pigeonWingPose(action:PigeonState["action"],tick:number,offset:number):PigeonPose {
  if(action==="perch")return "perch";
  if(action==="land")return "brake";
  return wingCycle[((tick+offset)%4+4)%4];
}

export function createPigeonPreview(app:pc.AppBase,parent:pc.Entity,
  frame:Pick<LocalRenderFrame,"sourceToRender">,units=elevationToRenderY(1)){
  const root=new pc.Entity("Settlement pigeons"),material=new pc.StandardMaterial(),
    cache=new Map<string,pc.Mesh>(),slots=new Map<string,{entity:pc.Entity;item:pc.MeshInstance}>();
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.update();parent.addChild(root);root.enabled=false;
  const mesh=(tier:PigeonTier,pose:PigeonPose)=>{
    const key=`${tier}/${pose}`,old=cache.get(key);
    if(old)return old;
    const m=pigeonModel(tier,pose),result=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:m.positions.length/3},(_,i)=>i);
    result.setPositions(m.positions);result.setNormals(pc.calculateNormals(m.positions,indices));
    result.setColors32(m.colors);result.update(pc.PRIMITIVE_TRIANGLES);cache.set(key,result);
    return result;
  };
  function project(s:PigeonState){
    const p=lonLatToSource(s.position.lon,s.position.lat),
      next=enuToPosition({east:Math.sin(s.bearing),north:Math.cos(s.bearing),up:0},s.position),
      q=lonLatToSource(next.lon,next.lat),
      pos=frame.sourceToRender(p.x,p.z,s.position.elevation),
      front=frame.sourceToRender(q.x,q.z,s.position.elevation);
    return {...s,projected:pos,yaw:Math.atan2(front.x-pos.x,front.z-pos.z)*180/Math.PI};
  }
  let disposed=false,shown:Array<ReturnType<typeof project>&{pose:PigeonPose}>=[];
  app.once("destroy",()=>{disposed=true;root.destroy();for(const m of cache.values())m.destroy();material.destroy();});
  return {
    update(flock:PigeonFlock|null,focused:boolean,tick:number,tier:PigeonTier,actual?:readonly PigeonState[]){
      if(disposed)return;
      if(!flock||!focused){root.enabled=false;shown=[];return;}
      shown=(actual??pigeonsAt(flock,tick)).map((s,i)=>({...project(s),pose:pigeonWingPose(s.action,tick,i)}));
      const ids=new Set(shown.map(s=>s.code));
      for(const [code,old] of slots)if(!ids.has(code)){old.entity.destroy();slots.delete(code);}
      for(const s of shown){
        const visual=mesh(tier,s.pose);
        let slot=slots.get(s.code);
        if(!slot){
          const entity=new pc.Entity(s.code),item=new pc.MeshInstance(visual,material);
          entity.addComponent("render",{meshInstances:[item],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
          entity.setLocalScale(units,units,units);root.addChild(entity);slot={entity,item};slots.set(s.code,slot);
        }else if(slot.item.mesh!==visual)slot.item.mesh=visual;
        slot.entity.setLocalPosition(s.projected.x,s.projected.y,s.projected.z);
        slot.entity.setLocalEulerAngles(0,s.yaw,0);
      }
      root.enabled=shown.length>0;
    },
    evidence:()=>shown.map(s=>{
      const {x,y,z}=slots.get(s.code)!.entity.getLocalPosition();
      return {...s,actual:{x,y,z}};
    }),
  };
}
