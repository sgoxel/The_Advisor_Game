import * as pc from "playcanvas";
import {PROP_PHYSICS_PROFILES as profiles,type PropVec3} from "./prop-physics-profile.ts";
import {PROP_SCALE_PROFILES,type PropScaleInstance,type PropScaleProfile} from "./prop-scale-fixture.ts";

const colour:Record<PropScaleProfile,string>={crate:"#b17a44",loadedCrate:"#795133",barrel:"#91634d",vase:"#6ba095"};
type Batch={entity:pc.Entity;material:pc.StandardMaterial;buffer:pc.VertexBuffer;data:Float32Array;count:number};
type Slot={batch:Batch;offset:number;size:PropVec3};

/** Private fixture graphics. Two meshes, four opaque render batches, one
 * transform per stable ID. Rendering does not know or initialize a solver. */
export function mountPropScaleFixture(app:pc.AppBase,parent:pc.Entity,rows:readonly PropScaleInstance[],unit=1){
 const device=app.graphicsDevice;
 const meshes={box:pc.Mesh.fromGeometry(device,new pc.BoxGeometry()),
  cylinder:pc.Mesh.fromGeometry(device,new pc.CylinderGeometry({heightSegments:1,capSegments:10}))};
 const format=pc.VertexFormat.getDefaultInstancingFormat(device);
 const batches=new Map<PropScaleProfile,Batch>(),slots=new Map<string,Slot>(),dirty=new Set<Batch>();
 const transform=new pc.Mat4(),rotation=new pc.Quat(),position=new pc.Vec3(),scale=new pc.Vec3();
 let disposed=false,uploads=0;
 function write(slot:Slot,[x,y,z]:PropVec3,yaw:number){
  position.set(x*unit,y*unit,z*unit);
  rotation.setFromEulerAngles(0,yaw*180/Math.PI,0);
  scale.set(slot.size[0]*unit,slot.size[1]*unit,slot.size[2]*unit);
  slot.batch.data.set(transform.setTRS(position,rotation,scale).data,slot.offset);
 }
 for(const profile of PROP_SCALE_PROFILES){
  const members=rows.filter(row=>row.profile===profile);
  if(!members.length)continue;
  const spec=profiles[profile],data=new Float32Array(members.length*16);
  const material=new pc.StandardMaterial();
  material.diffuse.fromString(colour[profile]);material.update();
  const buffer=new pc.VertexBuffer(device,format,members.length,{usage:pc.BUFFER_DYNAMIC});
  const instance=new pc.MeshInstance(meshes[spec.shape],material);
  instance.setInstancing(buffer,false);instance.instancingCount=members.length;
  const entity=new pc.Entity("Scale prop group "+profile),batch={entity,material,buffer,data,count:members.length};
  entity.addComponent("render",{meshInstances:[instance],castShadows:false,receiveShadows:true});
  parent.addChild(entity);
  batches.set(profile,batch);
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
  for(const batch of batches.values()){batch.entity.destroy();batch.buffer.destroy();batch.material.destroy();}
  meshes.box.destroy();meshes.cylinder.destroy();
  batches.clear();slots.clear();dirty.clear();
 }
 app.once("destroy",dispose);
 return {setPose(id:string,centreM:PropVec3,yawRad:number){
   const slot=slots.get(id);if(!slot||!centreM.every(Number.isFinite)||!Number.isFinite(yawRad))return false;
   write(slot,centreM,yawRad);dirty.add(slot.batch);return true;
  },flush,dispose,
  report:()=>({registered:slots.size,batches:batches.size,instanceBytes:[...batches.values()].reduce((n,b)=>n+b.data.byteLength,0),uploads})
 };
}
