import * as pc from "playcanvas";
import {eaglePoseForAction,highlandEagleModel,type EagleTier,type EaglePose} from "./highland-eagle-model.ts";
import {highlandEagleAt} from "./highland-eagle.ts";
import {enuToPosition,lonLatToSource} from "./planet.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";
import {resolveFixedNativeAtlasEagle} from "./eagle-native-atlas.ts";
import {trackEagleFlight,type EagleObservation} from "./eagle-flight-focus.ts";
export {resolveFixedNativeAtlasEagle} from "./eagle-native-atlas.ts";

type AtlasEagle=NonNullable<ReturnType<typeof resolveFixedNativeAtlasEagle>>;
export function createHighlandEagleScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame,authority:AtlasEagle){
  const entity=new pc.Entity(authority.eagle.code), material=new pc.StandardMaterial(),
    meshes=new Map<string,pc.Mesh>(), scale=elevationToRenderY(1);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.update();entity.setLocalScale(scale,scale,scale);entity.enabled=false;parent.addChild(entity);
  let item:pc.MeshInstance|undefined, formerTick=-1, counterRebases=-1, tier:EagleTier|undefined,
    truth:ReturnType<typeof highlandEagleAt>|undefined, pose:EaglePose|undefined, tick=-1;
  let carrier:ReturnType<typeof trackEagleFlight>|undefined,observed:EagleObservation|undefined,movementTick=-1;
  function advance(now:number,focus?:EagleObservation){
    if(!authority.bufferedFlight)return;
    if(!carrier||now<movementTick){
      carrier=trackEagleFlight(authority.eagle,now);
      observed=undefined;
    }
    carrier.step(now,carrier.footprint(observed));
    movementTick=now;observed=focus;
  }
  app.once("destroy",()=>{entity.destroy();for(const m of meshes.values())m.destroy();material.destroy();});
  function project(lon:number,lat:number,alt:number){
    const p=lonLatToSource(lon,lat);
    return frame.sourceToRender(p.x,p.z,alt);
  }
  function mesh(quality:EagleTier,shape:EaglePose){
    const key=quality+"/"+shape, cached=meshes.get(key);
    if(cached)return cached;
    const m=highlandEagleModel(quality,shape),geo=new pc.Mesh(app.graphicsDevice),
      indices=Uint16Array.from({length:m.positions.length/3},(_,i)=>i);
    geo.setPositions(m.positions);geo.setNormals(pc.calculateNormals(m.positions,indices));
    geo.setColors32(m.colors);geo.update(pc.PRIMITIVE_TRIANGLES);meshes.set(key,geo);
    return geo;
  }
  return {
    clearFocus(now:number){advance(now);},
    update(visible:boolean,quality:EagleTier,now:number,focus?:EagleObservation){
      advance(now,focus);
      tick=now;
      if(!truth||formerTick!==tick)truth=carrier?.read()??highlandEagleAt(authority.eagle,tick);
      const changed=formerTick!==tick||quality!==tier||frame.stats.rebases!==counterRebases||!entity.enabled;
      formerTick=tick;
      if(!visible){entity.enabled=false;return;}
      if(!changed)return;
      tier=quality;counterRebases=frame.stats.rebases;
      pose=eaglePoseForAction(truth.action,tick);
      const visual=mesh(quality,pose);
      if(!item){
        item=new pc.MeshInstance(visual,material);
        entity.addComponent("render",{meshInstances:[item],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
      }else if(item.mesh!==visual)item.mesh=visual;
      const {lon,lat,elevation}=truth.position,next=enuToPosition({east:Math.sin(truth.bearing),north:Math.cos(truth.bearing),up:0},truth.position),
        p=project(lon,lat,elevation),q=project(next.lon,next.lat,elevation);
      entity.setLocalPosition(p.x,p.y,p.z);entity.setLocalEulerAngles(0,Math.atan2(q.x-p.x,q.z-p.z)*180/Math.PI,0);
      entity.enabled=true;
    },
    evidence(){
      return {tick,truth,movement:carrier?.evidence(),pose:entity.enabled?pose:null,tier:entity.enabled?tier:null,rendered:entity.enabled,
        cliffId:authority.cliff.cliffId,supportKey:authority.supportKey,
        rootY:entity.enabled?entity.getLocalPosition().y:null};
    }
  };
}
