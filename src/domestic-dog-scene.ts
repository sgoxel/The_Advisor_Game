import * as pc from "playcanvas";
import { domesticDogModel, dogPoseForAction, type DogPose, type DogTier } from "./domestic-dog-model.ts";
import { domesticDogPresentationAt } from "./domestic-dog.ts";
import type { DogPresentationLane } from "./dog-owned-lane.ts";
import { enuToPosition, greatCircleDistance, lonLatToSource, sourceToLonLat, type CanonicalPosition } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

export const DOG_SCENE_LIMIT=4;
const maxInputs=32, detailRadiusM=62, strideDegrees=180/Math.PI;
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
  function clear(){root.enabled=false;visible=[];previous=null;}
  const project=(state:CanonicalPosition)=>{
    const q=lonLatToSource(state.lon,state.lat);
    return frame.sourceToRender(q.x,q.z,state.elevation);
  };
  function destroy() {
    if(disposed)return;
    disposed=true;app.off("destroy",destroy);clear();root.destroy();
    for(const b of batches.values()){b.mesh.destroy();b.buffer.destroy();}
    batches.clear();material.destroy();
  }
  app.once("destroy",destroy);
  return {
    update(routes:readonly DogPresentationLane[],focusX:number,focusZ:number,halfHeightM:number,fantasyTick:number,fraction=0) {
      if(disposed)return;
      if(!routes.length){if(previous)clear();return;}
      if(![focusX,focusZ,halfHeightM,fraction].every(Number.isFinite)||halfHeightM<=0||halfHeightM>=70||routes.length>maxInputs
        ||fraction<0||fraction>=1||!Number.isSafeInteger(fantasyTick)||fantasyTick<0){clear();return;}
      const wanted=halfHeightM<20?"hero":"close", rev=frame.stats.rebases;
      if(previous===routes&&x0===focusX&&z0===focusZ&&tick===fantasyTick&&phase===fraction&&tier===wanted&&revision===rev)return;
      const focus=sourceToLonLat(focusX,focusZ), codes=new Set<string>();
      x0=focusX;z0=focusZ;revision=rev;tick=fantasyTick;phase=fraction;tier=wanted;previous=routes;
      const gathered=routes.flatMap(({dog:route,supportOffsetM})=>{
        if(!Number.isFinite(supportOffsetM)||supportOffsetM<0||supportOffsetM>.09)return [];
        if(codes.has(route.code))return [];
        codes.add(route.code);
        const {state,travelM}=domesticDogPresentationAt(route,tick,phase),distance=greatCircleDistance(focus,state.position);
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
