import * as pc from "playcanvas";

// The PlayCanvas runtime accepts ImageBitmap (including the WebGPU uploader).
declare module "playcanvas" {
 interface Texture { setSource(source:ImageBitmap,mipLevel?:number):void; }
}
const mapUrl = new URL("./assets/nasa-stars-2k.webp",import.meta.url).href;
type Cache = { promise:Promise<pc.Texture|undefined> };
const byApp = new WeakMap<pc.AppBase,Cache>();

/** One NASA SVS 3895 decode and GPU texture shared by the FPS and Globe skies.
 * Retain the source for device recovery; disposal is owned by the app. */
export function nasaStarTexture(app:pc.AppBase):Promise<pc.Texture|undefined> {
 const previous = byApp.get(app);
 if(previous)return previous.promise;
 let disposed=false, bitmap:ImageBitmap|undefined, texture:pc.Texture|undefined;
 app.once("destroy",()=>{disposed=true;texture?.destroy();bitmap?.close();});
 const promise = (async()=>{
  try {
   const image=new Image();
   image.src=mapUrl;
   await image.decode();
   if(disposed||image.naturalWidth!==2048||image.naturalHeight!==1024)return;
   if(app.graphicsDevice.isWebGPU) {
    bitmap=await createImageBitmap(image);
    if(disposed){bitmap.close();return;}
   }
   texture=new pc.Texture(app.graphicsDevice,{
    name:"NASA SVS 3895 celestial star map",width:2048,height:1024,mipmaps:true,flipY:false,
    addressU:pc.ADDRESS_REPEAT,addressV:pc.ADDRESS_CLAMP_TO_EDGE,
    minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,magFilter:pc.FILTER_LINEAR});
   if(bitmap)texture.setSource(bitmap);else texture.setSource(image);
   return texture;
  } catch(error) {
   if(!disposed)console.warn("NASA star texture unavailable",error);
  }
 })();
 byApp.set(app,{promise});
 return promise;
}
