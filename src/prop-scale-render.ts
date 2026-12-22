import * as pc from "playcanvas";
import {PROP_PHYSICS_PROFILES as profiles,type PropVec3} from "./prop-physics-profile.ts";
import {type PropScaleInstance} from "./prop-scale-fixture.ts";

import {createMedievalPropMesh,createMedievalPropSurface} from "./medieval-prop-art.ts";
type Batch={entity:pc.Entity;mesh:pc.Mesh;buffer:pc.VertexBuffer;data:Float32Array;count:number};
type Slot={batch:Batch;offset:number;size:PropVec3};

/** Bounded fixture graphics. One batch per shared material and shape, one
 * transform per stable ID. Rendering does not know or initialize a solver. */
export function mountPropScaleFixture(app:pc.AppBase,parent:pc.Entity,rows:readonly PropScaleInstance[],unit=1){
 const device=app.graphicsDevice;
 const surface=createMedievalPropSurface(device);
 const format=pc.VertexFormat.getDefaultInstancingFormat(device);
 const batches=new Map<string,Batch>(),slots=new Map<string,Slot>(),dirty=new Set<Batch>();
 const transform=new pc.Mat4(),rotation=new pc.Quat(),position=new pc.Vec3(),scale=new pc.Vec3();
 let disposed=false,uploads=0;
 function write(slot:Slot,[x,y,z]:PropVec3,yaw:number|readonly [number,number,number,number]){
  position.set(x*unit,y*unit,z*unit);
  if(typeof yaw==="number")rotation.setFromEulerAngles(0,yaw*180/Math.PI,0);else rotation.set(...yaw);
  scale.set(slot.size[0]*unit,slot.size[1]*unit,slot.size[2]*unit);
  slot.batch.data.set(transform.setTRS(position,rotation,scale).data,slot.offset);
 }
 const groups=new Map<string,PropScaleInstance[]>();
 for(const row of rows){const k=row.profile+"/"+row.variant,g=groups.get(k);if(g)g.push(row);else groups.set(k,[row]);}
 for(const [key,members] of groups){
  const {profile,variant}=members[0],spec=profiles[profile];
  const data=new Float32Array(members.length*16);
  const mesh=createMedievalPropMesh(device,profile,variant);
  const buffer=new pc.VertexBuffer(device,format,members.length,{usage:pc.BUFFER_DYNAMIC});
  const instance=new pc.MeshInstance(mesh,surface.material);
  instance.setInstancing(buffer,false);instance.instancingCount=members.length;
  const entity=new pc.Entity("Scale prop group "+profile),batch={entity,mesh,buffer,data,count:members.length};
  entity.addComponent("render",{meshInstances:[instance],castShadows:false,receiveShadows:true});
  parent.addChild(entity);
  batches.set(key,batch);
  for(let i=0;i<members.length;i++){
   const row=members[i],slot={batch,offset:i*16,size:spec.sizeM};
   slots.set(row.id,slot);write(slot,row.centreM,row.yawRad);
  }
  dirty.add(batch);
 }
 function flush(){
  for(const batch of dirty){
   if(!batch.buffer.setData(batch.data))throw new Error("Scale fixture instance upload failed");
   uploads++;
  }
  dirty.clear();
 }
 flush();
 function dispose(){
  if(disposed)return;
  disposed=true;app.off("destroy",dispose);
  for(const batch of batches.values()){batch.entity.destroy();batch.buffer.destroy();batch.mesh.destroy();}
  surface.dispose();
  batches.clear();slots.clear();dirty.clear();
 }
 app.once("destroy",dispose);
 return {setPose(id:string,centreM:PropVec3,yawRad:number|readonly [number,number,number,number]){
   const slot=slots.get(id);if(!slot||!centreM.every(Number.isFinite)||(typeof yawRad==="number"?!Number.isFinite(yawRad):!yawRad.every(Number.isFinite)))return false;
   write(slot,centreM,yawRad);dirty.add(slot.batch);return true;
  },flush,dispose,
  report:()=>({registered:slots.size,batches:batches.size,instanceBytes:[...batches.values()].reduce((n,b)=>n+b.data.byteLength,0),uploads})
 };
}
