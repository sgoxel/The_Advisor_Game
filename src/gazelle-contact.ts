import * as pc from "playcanvas";
import { GAZELLE_VISIBLE_LIMIT } from "./gazelle-scene-query.ts";

export const GAZELLE_CONTACT_TEXTURE_SIZE=32;
/** Soft ambient contact, no per-animal shadow map or dynamic light. */
export function gazelleContactMask() {
  const size=GAZELLE_CONTACT_TEXTURE_SIZE, pixels=new Uint8Array(size*size*4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=2*(x+.5)/size-1,v=2*(y+.5)/size-1;
    const falloff=Math.max(0,1-Math.hypot(u,v));
    pixels[4*(x+y*size)+3]=Math.round(255*falloff*falloff*(3-2*falloff));
  }
  return pixels;
}

export function createGazelleContact(device:pc.GraphicsDevice,parent:pc.Entity) {
  const dim=GAZELLE_CONTACT_TEXTURE_SIZE,texture=new pc.Texture(device,{name:"Gazelle shared contact",
    width:dim,height:dim,format:pc.PIXELFORMAT_RGBA8,mipmaps:false,minFilter:pc.FILTER_LINEAR,
    magFilter:pc.FILTER_LINEAR,addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
  (texture.lock() as Uint8Array).set(gazelleContactMask());texture.unlock();
  const material=new pc.StandardMaterial(), mesh=new pc.Mesh(device);
  material.useLighting=false;
  material.diffuse=new pc.Color(.025,.019,.011);
  material.opacity=.45;
  material.opacityMap=texture;
  material.opacityMapChannel="a";
  material.blendType=pc.BLEND_NORMAL;
  material.depthWrite=false;
  material.cull=pc.CULLFACE_NONE;
  material.update();
  // Same world scale and origin as the proven hoof datum. This plane is a
  // soft environmental cue only, and never moves or creates the animal.
  const x=.36,z=.67,y=.018;
  mesh.setPositions([-x,y,-z,x,y,-z,x,y,z,-x,y,z]);
  mesh.setNormals([0,1,0,0,1,0,0,1,0,0,1,0]);
  mesh.setUvs(0,[0,0,1,0,1,1,0,1]);
  mesh.setIndices([0,2,1,0,3,2]);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  const matrix=new Float32Array(GAZELLE_VISIBLE_LIMIT*16);
  const buffer=new pc.VertexBuffer(device,pc.VertexFormat.getDefaultInstancingFormat(device),GAZELLE_VISIBLE_LIMIT,
    {data:matrix,usage:pc.BUFFER_DYNAMIC});
  const instance=new pc.MeshInstance(mesh,material),entity=new pc.Entity("Gazelle hoof contact");
  instance.setInstancing(buffer,false);
  entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});
  entity.enabled=false;
  parent.addChild(entity);
  let count=0;
  return {
    get count(){return count;},
    begin(){count=0;},
    add(transform:pc.Mat4){if(count<GAZELLE_VISIBLE_LIMIT)matrix.set(transform.data,16*count++);},
    flush(){instance.instancingCount=count;entity.enabled=count>0;if(count)buffer.setData(matrix);},
    destroy(){entity.destroy();mesh.destroy();buffer.destroy();material.destroy();texture.destroy();},
  };
}
