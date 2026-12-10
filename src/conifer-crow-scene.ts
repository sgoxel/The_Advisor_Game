/** Unwired draft renderer. The caller must independently verify the four native
 * routes and disclose the same SEED from the canonical terrain authority. */
import * as pc from "playcanvas";
import {coniferCrowAt,type CrowAirRoute,type CrowActivity} from "./conifer-crow-activity.ts";
import {coniferCrowModel,type CrowPose} from "./conifer-crow-model.ts";
import {enuToPosition,lonLatToSource} from "./planet.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";

export function createConiferCrowScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame,
  seed:string,routes:readonly CrowAirRoute[]){
 if(!seed||routes.length!==4||new Set(routes.map(r=>r.id)).size!==4)throw Error("A crow scene needs four distinct verified members");
 const meshes=new Map<string,pc.Mesh>(), material=new pc.StandardMaterial();
 material.diffuseVertexColor=true;
 material.cull=pc.CULLFACE_NONE;
 (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
 material.update();
 const members=routes.map(route=>{
   const entity=new pc.Entity(route.id),scale=elevationToRenderY(1);
   entity.setLocalScale(scale,scale,scale);entity.enabled=false;parent.addChild(entity);
   return {route,entity,meshInstance:undefined as pc.MeshInstance|undefined};
 });
 app.once("destroy",()=>{for(const q of members)q.entity.destroy();for(const m of meshes.values())m.destroy();material.destroy();});
 let tick=-1,tier:"close"|"hero"|undefined,originRevision=-1,truth:(CrowActivity|null)[]=[];
 const point=(lon:number,lat:number,elevation:number)=>{const {x,z}=lonLatToSource(lon,lat);return frame.sourceToRender(x,z,elevation);};
 function shape(quality:"close"|"hero",pose:CrowPose){
   const key=quality+"/"+pose,cached=meshes.get(key);
   if(cached)return cached;
   const m=coniferCrowModel(pose,quality==="close"), mesh=new pc.Mesh(app.graphicsDevice);
   const indices=Uint16Array.from({length:m.positions.length/3},(_,i)=>i);
   mesh.setPositions(m.positions);mesh.setNormals(pc.calculateNormals(m.positions,indices));
   mesh.setColors32(m.colors);mesh.update(pc.PRIMITIVE_TRIANGLES);meshes.set(key,mesh);return mesh;
 }
 return {
   update(visible:boolean,quality:"close"|"hero",gameSecond:number,allowTerrain:(point:CrowActivity["position"])=>boolean){
     const changed=tick!==gameSecond||tier!==quality||originRevision!==frame.stats.rebases;
     if(tick!==gameSecond){tick=gameSecond;truth=routes.map(r=>coniferCrowAt(r,seed,tick));}
     for(let i=0;i<members.length;i++){
       const member=members[i],fact=truth[i],e=member.entity;
       if(!visible||!fact||!allowTerrain(fact.position)){e.enabled=false;continue;}
       if(!changed&&e.enabled)continue;
       const m=shape(quality,fact.pose);
       if(!member.meshInstance){
         member.meshInstance=new pc.MeshInstance(m,material);
         e.addComponent("render",{meshInstances:[member.meshInstance],layers:[pc.LAYERID_WORLD],
           castShadows:false,receiveShadows:true});
       }else if(member.meshInstance.mesh!==m)member.meshInstance.mesh=m;
       const {lon,lat,elevation}=fact.position,
         step=enuToPosition({east:Math.sin(fact.bearing),north:Math.cos(fact.bearing),up:0},fact.position),
         p=point(lon,lat,elevation),q=point(step.lon,step.lat,elevation);
       e.setLocalPosition(p.x,p.y,p.z);
       e.setLocalEulerAngles(0,Math.atan2(q.x-p.x,q.z-p.z)*180/Math.PI,0);e.enabled=true;
     }
     tier=quality;originRevision=frame.stats.rebases;
   },
   evidence(){return {seed,tick,truth,rendered:members.filter(x=>x.entity.enabled).map(x=>x.route.id)};}
 };
}
