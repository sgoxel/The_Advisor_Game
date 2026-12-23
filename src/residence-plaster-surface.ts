/// <reference types="vite/client" />
import * as pc from "playcanvas";
import albedoUrl from "./hearthbrook-plaster-128.png?inline";
import {createPlasterResourceCache} from "./residence-plaster-pilot.ts";
import {PLASTER_GL,PLASTER_WG,PLASTER_PC_VERSION,PLASTER_PC_REVISION,plasterStockShaderIsUnmodified} from "./residence-plaster-shader.ts";

export function createHearthbrookPlasterSurface(device:pc.GraphicsDevice,stock:pc.StandardMaterial){
 // Fail closed on an unreviewed engine update or a change to the stock material.
 if(String(pc.version)!==PLASTER_PC_VERSION||String(pc.revision)!==PLASTER_PC_REVISION||!plasterStockShaderIsUnmodified(stock)||
    stock.diffuseMap||stock.diffuseDetailMap||stock.normalMap||!stock.diffuseVertexColor||
    !["webgpu","webgl2"].includes(device.deviceType)||
    typeof globalThis.createImageBitmap!=="function"||!albedoUrl.startsWith("data:image/png;base64,"))return;
 type Resource={material:pc.StandardMaterial;texture:pc.Texture;bitmap:ImageBitmap};
 const dispose=(material:pc.StandardMaterial|undefined,texture:pc.Texture|undefined,bitmap:ImageBitmap)=>{
  // A lost graphics device must not make this optional finish stop recovery.
  try{material?.destroy();}catch{}
  try{texture?.destroy();}catch{}
  bitmap.close();
 };
 return createPlasterResourceCache<Resource>(async valid=>{
  const raw=atob(albedoUrl.slice("data:image/png;base64,".length));
  if(raw.length!==7658||raw.charCodeAt(0)!==137||raw.slice(1,4)!=="PNG")return;
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}),{
   colorSpaceConversion:"none",premultiplyAlpha:"none",
  });
  if(!valid()||bitmap.width!==128||bitmap.height!==128){bitmap.close();return;}
  let texture:pc.Texture|undefined,material:pc.StandardMaterial|undefined;
  try {
   texture=new pc.Texture(device,{
    name:"Hearthbrook baked plaster albedo",width:128,height:128,format:pc.PIXELFORMAT_SRGBA8,
    mipmaps:true,minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,magFilter:pc.FILTER_LINEAR,
    addressU:pc.ADDRESS_REPEAT,addressV:pc.ADDRESS_REPEAT,
   });
   texture.setSource(bitmap);
   if(!Object.is(texture.getSource(),bitmap)||texture.width!==128||texture.height!==128)throw new Error("plaster texture source not admitted");
   material=stock.clone();
   material.name="Hearthbrook local plaster (one existing wall shell)";
   material.diffuseMap=texture;material.diffuseMapUv=0;
   material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("diffusePS",PLASTER_GL);
   material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("diffusePS",PLASTER_WG);
   material.update();
   return {material,texture,bitmap};
  } catch(error){
   dispose(material,texture,bitmap);throw error;
  }
 },({material,texture,bitmap})=>dispose(material,texture,bitmap));
}
