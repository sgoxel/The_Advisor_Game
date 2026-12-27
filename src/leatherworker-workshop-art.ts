import {WORKSHOP_SIZE,WORKSHOP_TRIANGLES} from "./leatherworker-workshop-placement.ts";
import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
import type {WorkshopSlot} from "./leatherworker-workshop-placement.ts";
import * as pc from "playcanvas";
export const WORKSHOP_GLB_SHA="b133bf4b5b0f8db51e5768fdd336d90e87ca04aa2b3115464f57e1091d556451";
const bytesExpected=57872;
const assert=(ok:unknown)=>{if(!ok)throw Error("Invalid workshop art");};
export function decodeWorkshopGlb(buffer:ArrayBuffer){
 assert(buffer.byteLength===bytesExpected);
 const dv=new DataView(buffer),jsonLen=dv.getUint32(12,true),bin=28+jsonLen;
 assert(dv.getUint32(0,true)===0x46546c67&&dv.getUint32(4,true)===2&&dv.getUint32(8,true)===bytesExpected&&dv.getUint32(16,true)===0x4e4f534a&&dv.getUint32(bin-4,true)===0x004e4942&&dv.getUint32(bin-8,true)===bytesExpected-bin);
 // Pinned exact asset is validated before this narrow decoder runs. It accepts
 // only the two expected closed meshes, their indexed primitives and two maps.
 type Accessor={bufferView:number;count:number;componentType:number;type:string};
 type View={buffer:number;byteOffset:number;byteLength:number};
 const j=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLen))) as {accessors:Accessor[];bufferViews:View[];meshes:{primitives:{attributes:Record<string,number>;indices:number;material:number;mode:number}[]}[];images:{bufferView:number;mimeType:string}[]};
 assert(j.meshes.length===2&&j.images.length===2&&j.accessors.length===10&&j.bufferViews.length===12);
 const view=(i:number)=>{const v=j.bufferViews[i];assert(v?.buffer===0&&v.byteOffset>=0&&v.byteLength>0&&bin+v.byteOffset+v.byteLength<=buffer.byteLength);return new Uint8Array(buffer,bin+v.byteOffset,v.byteLength);};
 const accessor=(i:number,count:number,type:string,componentType:number,width:number)=>{
  const a=j.accessors[i],v=view(a.bufferView);assert(a.count===count&&a.type===type&&a.componentType===componentType&&v.byteLength===count*width*(componentType===5126?4:2));return new DataView(v.buffer,v.byteOffset,v.byteLength);
 };
 const positions:number[]=[],normals:number[]=[],tangents:number[]=[],uvs:number[]=[],colors:number[]=[];
 const center=[.0155,.0725,0],normalize=(v:number[])=>{const l=Math.hypot(...v);assert(l>.00001);return v.map(n=>n/l);};
 for(const [i,mesh] of j.meshes.entries()){
  const n=i===0?312:192,p=mesh.primitives[0],a=p.attributes;
  assert(mesh.primitives.length===1&&p.material===0&&p.mode===4);
  const po=accessor(a.POSITION,n,"VEC3",5126,3),no=accessor(a.NORMAL,n,"VEC3",5126,3),ta=accessor(a.TANGENT,n,"VEC4",5126,4),uv=accessor(a.TEXCOORD_0,n,"VEC2",5126,2),ix=accessor(p.indices,n,"SCALAR",5123,1);
  for(let k=0;k<n;k++){
   const idx=ix.getUint16(k*2,true);assert(idx<n);
   const point=WORKSHOP_SIZE.map((s,q)=>(po.getFloat32(idx*12+q*4,true)-center[q])/s);
   const normal=normalize(WORKSHOP_SIZE.map((s,q)=>no.getFloat32(idx*12+q*4,true)*s));
   const rawT=WORKSHOP_SIZE.map((s,q)=>ta.getFloat32(idx*16+q*4,true)/s),dot=rawT.reduce((sum,v,q)=>sum+v*normal[q],0),tangent=normalize(rawT.map((v,q)=>v-dot*normal[q]));
   const hand=ta.getFloat32(idx*16+12,true),u=uv.getFloat32(idx*8,true),v=uv.getFloat32(idx*8+4,true);
   assert(point.every(q=>Number.isFinite(q)&&Math.abs(q)<=.50001)&&[...normal,...tangent].every(Number.isFinite)&&Math.abs(hand)===1&&u>=0&&u<=1&&v>=0&&v<=1);
   positions.push(...point);normals.push(...normal);tangents.push(...tangent,hand);uvs.push(u,v);colors.push(255,255,255,255);
  }
 }
 assert(positions.length===WORKSHOP_TRIANGLES*9);
 const png=j.images.map((image,i)=>{assert(image.mimeType==="image/png"&&image.bufferView===10+i);const v=view(image.bufferView);assert(v.byteLength===(i===0?15516:14201));return new Uint8Array(v);});
 return {positions,normals,tangents,uvs,colors,triangles:WORKSHOP_TRIANGLES,sizeM:WORKSHOP_SIZE,png};
}
async function load(){
 const response=await fetch(new URL("./generated/leatherworker/cobbler-last-tray.glb",import.meta.url));
 assert(response.ok);
 const data=await response.arrayBuffer();assert(data.byteLength===bytesExpected);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),b=>b.toString(16).padStart(2,"0")).join("");
 assert(hash===WORKSHOP_GLB_SHA);
 const geometry=decodeWorkshopGlb(data);
 const pixels=await Promise.all(geometry.png.map(async png=>{
  const bitmap=await createImageBitmap(new Blob([png],{type:"image/png"}),{colorSpaceConversion:"none",premultiplyAlpha:"none"});
  try{assert(bitmap.width===128&&bitmap.height===128);const canvas=new OffscreenCanvas(128,128),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("No workshop texture decoder");ctx.drawImage(bitmap,0,0);return new Uint8Array(ctx.getImageData(0,0,128,128).data);}finally{bitmap.close();}
 }));
 return {geometry,pixels};
}
type State="idle"|"loading"|"ready"|"failed"|"disposed";
export function createWorkshopLoader(onReady:()=>void,onFailure:(error:unknown)=>void){
 let state:State="idle",body:Awaited<ReturnType<typeof load>>|undefined;
 return {ensure(){if(state!=="idle")return;state="loading";void load().then(result=>{if(state==="disposed")return;body=result;state="ready";onReady();}).catch(e=>{if(state==="disposed")return;state="failed";onFailure(e);});},get state(){return state;},get body(){return body;},dispose(){state="disposed";body=undefined;}};
}
export function createWorkshopSurface(device:pc.GraphicsDevice,pixels:Uint8Array[]){
 assert(pixels.length===2&&pixels.every(p=>p.byteLength===65536));
 const maps=pixels.map((p,i)=>{const tex=new pc.Texture(device,{name:"Workshop "+(i?"normal":"albedo"),width:128,height:128,format:i?pc.PIXELFORMAT_RGBA8:pc.PIXELFORMAT_SRGBA8,mipmaps:true,minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,magFilter:pc.FILTER_LINEAR,addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});(tex.lock() as Uint8Array).set(p);tex.unlock();return tex;});
 const material=new pc.StandardMaterial();material.diffuseVertexColor=true;material.diffuseMap=maps[0];material.normalMap=maps[1];material.bumpiness=.7;material.shininess=36;material.update();
 return {material,dispose(){material.destroy();maps.forEach(t=>t.destroy());}};
}
export function selectWorkshopCandidates<T extends ThemedRenderCandidate & {workshop?:WorkshopSlot}>(rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:Pick<ReturnType<typeof createWorkshopLoader>,"state"|"body"|"ensure">,make:(row:T)=>T,already:(row:T)=>boolean,admit:(row:T)=>boolean){
 const stock=selectThemedRenderProps(rows,quality,active).selected,eligible=stock.filter(r=>r.workshop&&(r.workshop.nearRoom&&r.distanceM<=12||already(r))&&rows.filter(q=>q.group===r.group).length===1);
 if(!loader.body){if(loader.state==="idle"&&eligible.length)loader.ensure();return {rows,retry:false};}
 // At most one alternate batch, same selected IDs, no extra groups.
 if(eligible.length!==1)return {rows,retry:false};
 const old=eligible[0],next=make(old),proposed=rows.map(q=>q===old?next:q),selection=selectThemedRenderProps(proposed,quality,active),ids=new Set(stock.map(r=>r.id));
 if(next.triangles>old.triangles||selection.selected.length!==ids.size||selection.selected.some(r=>!ids.has(r.id))||!selection.selected.includes(next)||!admit(next))return {rows,retry:true};
 return {rows:proposed,retry:false};
}
