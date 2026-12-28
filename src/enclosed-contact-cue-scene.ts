import * as pc from "playcanvas";
import type {LocalRenderFrame} from "./render-frame.ts";
import {CONTACT_LIMIT,CONTACT_SECTORS,type InteriorContactPatch} from "./enclosed-contact-cues.ts";
/** One depth-tested, non-casting transparent mesh. Black alpha only attenuates
 * existing visible light; no sky, sun, extra lamp, scene-wide SSAO or readback.
 * The owner calls this only on an exact changed admitted contact receipt. */
export function createEnclosedContactScene(app:pc.AppBase,root:pc.Entity,admit:(bytes:number)=>boolean,charge:(delta:number)=>void=()=>{}){
 const material=new pc.StandardMaterial();material.name="Native interior contact cues";
 material.diffuse.set(0,0,0);material.emissive.set(0,0,0);material.specular.set(0,0,0);
 material.useLighting=false;material.useSkybox=false;material.opacity=1;
 material.opacityVertexColor=true;material.opacityVertexColorChannel="a";
 material.blendType=pc.BLEND_NORMAL;material.depthWrite=false;material.cull=pc.CULLFACE_BACK;material.update();
 const entity=new pc.Entity("Native interior contact cues");root.addChild(entity);entity.enabled=false;
 let mesh:pc.Mesh|undefined,instance:pc.MeshInstance|undefined,signature="",lastRows:readonly InteriorContactPatch[]|undefined,lastKey="",lastEpoch=-1,disposed=false,uploads=0,active=0;
 const bytes=CONTACT_LIMIT*(1+CONTACT_SECTORS*2)*16+CONTACT_LIMIT*CONTACT_SECTORS*9*4;
 function hide(){entity.enabled=false;signature="";active=0;}
 function update(rows:readonly InteriorContactPatch[],frame:LocalRenderFrame,receiptKey:string){
  if(disposed)return;
  if(rows===lastRows&&receiptKey===lastKey&&frame.stats.rebases===lastEpoch&&entity.enabled)return;
  const next=JSON.stringify([receiptKey,frame.stats.rebases,rows]);
  if(!rows.length||rows.length>CONTACT_LIMIT||!receiptKey){hide();return;}
  if(next===signature&&entity.enabled)return;
  // Never leave stale shadows for an evicted owner or new room when budget is busy.
  hide();if(!admit(bytes))return;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  for(const row of rows){
   const k=positions.length/3;
   for(const v of row.vertices){const p=frame.sourceToRender(v.x,v.z,v.y);positions.push(p.x,p.y,p.z);colors.push(0,0,0,Math.round(v.alpha*255));}
   indices.push(...row.indices.map(i=>i+k));
  }
  if(!mesh){mesh=new pc.Mesh(app.graphicsDevice);charge(bytes);}
  mesh.setPositions(positions);mesh.setColors32(colors);mesh.setIndices(indices);mesh.update(pc.PRIMITIVE_TRIANGLES);
  if(!instance){instance=new pc.MeshInstance(mesh,material);entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});}
  signature=next;lastRows=rows;lastKey=receiptKey;lastEpoch=frame.stats.rebases;uploads++;active=rows.length;entity.enabled=true;
 }
 function dispose(){if(disposed)return;disposed=true;entity.destroy();if(mesh){mesh.destroy();charge(-bytes);}material.destroy();app.off("destroy",dispose);}
 app.once("destroy",dispose);
 return {update,hide,dispose,evidence:()=>({active,uploads,draws:entity.enabled?1:0,triangles:active*CONTACT_SECTORS*3,bytes:mesh?bytes:0})};
}
