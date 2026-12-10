import * as pc from "playcanvas";
import { domesticDogModel, dogPoseForAction, type DogPose, type DogTier } from "./domestic-dog-model.ts";
import { domesticDogPresentationAt } from "./domestic-dog.ts";
import { trackDogWalk } from "./domestic-dog-focus.ts";
import { inFocusAdmissionArea, type FocusFootprint } from "./focus-locomotion.ts";
import type { DogPresentationLane } from "./dog-owned-lane.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX, enuToPosition, greatCircleDistance, lonLatToSource, sourceToLonLat, type CanonicalPosition } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

export const DOG_SCENE_LIMIT=4;
const maxInputs=32, detailRadiusM=62, strideDegrees=180/Math.PI;
type Observation = Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
type Carry = {origin:{x:number;z:number};walk:NonNullable<ReturnType<typeof trackDogWalk>>};
const projectFocus=(p:{x:number;z:number},o:{x:number;z:number})=>({
  eastM:wrapSourceX(p.x-o.x)*CANONICAL_METRES_PER_SOURCE_UNIT,northM:(o.z-p.z)*CANONICAL_METRES_PER_SOURCE_UNIT,
});
function areaFor(camera:Observation|undefined,carry:Carry) {
  if(!camera)return;
  const area={...camera.shape,origin:projectFocus(camera,carry.origin)};
  return inFocusAdmissionArea({eastM:0,northM:0},area,area.exitBufferM-area.entryBufferM+carry.walk.extentM)?area:undefined;
}
type Projection = ReturnType<LocalRenderFrame["sourceToRender"]>;
type PresentedDog = ReturnType<typeof domesticDogPresentationAt>["state"] & {
  pose:DogPose; yaw:number; projected:Projection; travelM:number;
};

/** Present already certified Simulation routes. This module has no access to
 * workers, actor creation, campaign receipts or terrain geometry requests. */
export function createDomesticDogScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Owned domestic dogs"), device=app.graphicsDevice, material=new pc.StandardMaterial();
  root.enabled=false;parent.addChild(root);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.025,.02,.015);material.update();
  function createBatch(tier:DogTier,pose:DogPose) {
    const data=domesticDogModel(tier,pose), mesh=new pc.Mesh(device);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions,Uint16Array.from({length:data.positions.length/3},(_,i)=>i)));
    mesh.setColors32(data.colors);mesh.update(pc.PRIMITIVE_TRIANGLES);
    const storage=new Float32Array(DOG_SCENE_LIMIT*16), buffer=new pc.VertexBuffer(device,
      pc.VertexFormat.getDefaultInstancingFormat(device),DOG_SCENE_LIMIT,{data:storage,usage:pc.BUFFER_DYNAMIC});
    const entity=new pc.Entity(`Dog • ${tier} • ${pose}`), instance=new pc.MeshInstance(mesh,material);
    instance.setInstancing(buffer,false);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    entity.enabled=false;root.addChild(entity);
    return {entity,instance,mesh,buffer,storage,triangles:data.triangles,count:0};
  }
  const batches=new Map<string,ReturnType<typeof createBatch>>(), matrix=new pc.Mat4(), orientation=new pc.Quat(), p=new pc.Vec3(),
    unit=elevationToRenderY(1),scale=new pc.Vec3(unit,unit,unit);
  let visible:PresentedDog[]=[], tier:DogTier="hero", previous:readonly DogPresentationLane[]|null=null, tick=-1,
    x0=NaN,z0=NaN,phase=-1,revision=-1,disposed=false;
  let previousCamera:Observation|undefined, movementTick=-1;
  const movement=new Map<string,Carry>();
  function advance(nextTick:number,focus?:Observation) {
    if(nextTick<movementTick){movement.clear();previousCamera=undefined;}
    movementTick=nextTick;
    for(const [code,carry] of movement){
      carry.walk.step(nextTick,areaFor(previousCamera,carry));
      if(!areaFor(focus,carry)&&carry.walk.matchesNative())movement.delete(code);
    }
    previousCamera=focus;
  }
  function clear(){root.enabled=false;visible=[];previous=null;}
  const project=(state:CanonicalPosition)=>{
    const q=lonLatToSource(state.lon,state.lat);
    return frame.sourceToRender(q.x,q.z,state.elevation);
  };
  function destroy() {
    if(disposed)return;
    disposed=true;app.off("destroy",destroy);clear();movement.clear();root.destroy();
    for(const b of batches.values()){b.mesh.destroy();b.buffer.destroy();}
    batches.clear();material.destroy();
  }
  app.once("destroy",destroy);
  return {
    clearFocus(fantasyTick:number){if(!disposed)advance(fantasyTick);},
    update(routes:readonly DogPresentationLane[],focusX:number,focusZ:number,halfHeightM:number,fantasyTick:number,fraction=0,
      focusArea?:Observation,enabled=true) {
      if(disposed)return;
      if(!Number.isSafeInteger(fantasyTick)||fantasyTick<0){clear();return;}
      advance(fantasyTick,focusArea);
      if(![focusX,focusZ,halfHeightM,fraction].every(Number.isFinite)||halfHeightM<=0||halfHeightM>=70||routes.length>maxInputs
        ||fraction<0||fraction>=1){clear();return;}
      if(focusArea)for(const {dog,supportOffsetM} of routes){
        if(movement.has(dog.code)||!Number.isFinite(supportOffsetM)||supportOffsetM<0||supportOffsetM>.09)continue;
        const origin=dog.lane[0],walk=trackDogWalk(dog,fantasyTick,p=>projectFocus(p,origin));
        if(walk&&areaFor(focusArea,{origin,walk}))movement.set(dog.code,{origin,walk});
      }
      if(!enabled||!routes.length){if(previous)clear();return;}
      const wanted=halfHeightM<20?"hero":"close", rev=frame.stats.rebases;
      if(previous===routes&&x0===focusX&&z0===focusZ&&tick===fantasyTick&&phase===fraction&&tier===wanted&&revision===rev)return;
      const focus=sourceToLonLat(focusX,focusZ), codes=new Set<string>();
      x0=focusX;z0=focusZ;revision=rev;tick=fantasyTick;phase=fraction;tier=wanted;previous=routes;
      const gathered=routes.flatMap(({dog:route,supportOffsetM})=>{
        if(!Number.isFinite(supportOffsetM)||supportOffsetM<0||supportOffsetM>.09)return [];
        if(codes.has(route.code))return [];
        codes.add(route.code);
        const {state,travelM}=movement.get(route.code)?.walk.read()??domesticDogPresentationAt(route,tick,phase),distance=greatCircleDistance(focus,state.position);
        return distance<=detailRadiusM?[{state,distance,supportOffsetM,travelM}]:[];
      }).sort((a,b)=>a.distance-b.distance||(a.state.code<b.state.code?-1:a.state.code>b.state.code?1:0)).slice(0,DOG_SCENE_LIMIT);
      for(const b of batches.values())b.count=0;
      visible=gathered.map(({state,supportOffsetM,travelM})=>{
        const projected=project(state.position),next=project(enuToPosition({east:Math.sin(state.bearing),
          north:Math.cos(state.bearing),up:0},state.position)),
          yaw=Math.atan2(next.x-projected.x,next.z-projected.z)*strideDegrees,pose=dogPoseForAction(state.action,travelM),key=`${tier}/${pose}`;
        let b=batches.get(key);
        if(!b){b=createBatch(tier,pose);batches.set(key,b);}
        orientation.setFromEulerAngles(0,yaw,0);
        projected.y+=elevationToRenderY(supportOffsetM);
        p.set(projected.x,projected.y,projected.z);
        b.storage.set(matrix.setTRS(p,orientation,scale).data,b.count++*16);
        return { ...state,pose,yaw,projected,travelM };
      });
      for(const b of batches.values()){
        b.instance.instancingCount=b.count;b.entity.enabled=b.count>0;
        if(b.count)b.buffer.setData(b.storage);
      }
      root.enabled=visible.length>0;
    },
    evidence:()=>({tier,visible,drawBatches:root.enabled?[...batches.values()].filter(b=>b.count).length:0,
      triangles:root.enabled?[...batches.values()].reduce((n,b)=>n+b.count*b.triangles,0):0}),
    destroy,
  };
}
