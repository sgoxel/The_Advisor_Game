import * as pc from "playcanvas";
import { LocalRenderFrame, elevationToRenderY } from "./render-frame.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { STREETLAMP_FPS_RADIUS_M, STREETLAMP_LOCAL_BUDGET, streetlampReceiverOpacity, type StreetlampPoolAnchor } from "./streetlamp-local.ts";

const SOURCE_HEIGHT_M=2.70; // just beneath the lantern glass/box
const SOURCE_OFFSET_M=.16; // under the 40 cm box, clear of the 12 cm opaque post
const RECEIVER_OFFSET_M=.14;
const SECTORS=24;
const RINGS=8;
/** Bounded local FPS receiver, isolated from global directional shadow shading.
 * The normal world layer supplies actual object casters; terrain is not a caster
 * there and this ground-only receiver never registers as one either. */
export function createStreetlampLocalScene(app:pc.AppBase, camera:pc.CameraComponent,
  heightAt:(x:number,z:number)=>number) {
  const layer=new pc.Layer({name:"FPS lamp shadow receivers"});
  const composition=app.scene.layers;
  const transparentWorld=composition.getTransparentIndex(composition.getLayerById(pc.LAYERID_WORLD)!);
  // Blend before UI, alongside the stock transparent lamp pools.
  composition.insertTransparent(layer,transparentWorld+1);
  camera.layers=[...camera.layers,layer.id];

  const mat=new pc.StandardMaterial();
  mat.name="FPS local lamp-only ground";
  mat.diffuse.set(1,1,1);
  mat.diffuseVertexColor=true;
  mat.opacityVertexColor=true;
  mat.opacityVertexColorChannel="a";
  (mat as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  mat.ambient.set(0,0,0);
  mat.specular.set(0,0,0);
  mat.blendType=pc.BLEND_ADDITIVEALPHA;
  mat.depthWrite=false;
  mat.cull=pc.CULLFACE_NONE;
  mat.useSkybox=false;
  mat.useFog=false;
  mat.useTonemap=false;
  mat.opacity=0;
  mat.update();

  const slots=Array.from({length:STREETLAMP_LOCAL_BUDGET},(_,i)=>{
    const light=new pc.Entity("FPS streetlamp spot "+i);
    light.addComponent("light",{
      type:"spot",color:new pc.Color(1,.89,.68), intensity:1.14,
      falloffMode:pc.LIGHTFALLOFF_LINEAR, range:elevationToRenderY(7.2),
      innerConeAngle:55, outerConeAngle:60, castShadows:true,
      shadowResolution:512, shadowType:pc.SHADOW_PCF3_32F,
      shadowBias:.22,normalOffsetBias:elevationToRenderY(.024),
      layers:[pc.LAYERID_WORLD,layer.id],
    });
    // Engine light direction is local -Y with zero rotation.
    light.enabled=false;
    app.root.addChild(light);

    const mesh=new pc.Mesh(app.graphicsDevice);
    const receiver=new pc.Entity("FPS lamp ground receiver "+i);
    receiver.enabled=false;
    app.root.addChild(receiver);
    return {light,mesh,receiver,code:"",epoch:-1};
  });

  function refill(slot:typeof slots[number], a:StreetlampPoolAnchor,frame:LocalRenderFrame){
    const metric=sourceUnitsPerMetreAt(a.z);
    const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
    function add(u:number,v:number,t:number){
      const x=a.x+u*metric.x,z=a.z+v*metric.z;
      const at=frame.sourceToRender(x,z,heightAt(x,z)+RECEIVER_OFFSET_M);
      positions.push(at.x,at.y,at.z);
      normals.push(0,1,0);
      colors.push(Math.round(170*t),Math.round(116*t),Math.round(43*t),Math.round(255*streetlampReceiverOpacity(1-t)));
    }
    add(0,0,1);
    for(let ring=1;ring<=RINGS;ring++){
      const t=ring/RINGS, r=t*STREETLAMP_FPS_RADIUS_M;
      for(let i=0;i<SECTORS;i++){
        const az=i*Math.PI*2/SECTORS;
        add(r*Math.cos(az),r*Math.sin(az),1-t);
      }
    }
    for(let i=0;i<SECTORS;i++){
      const j=(i+1)%SECTORS;
      indices.push(0,1+j,1+i);
      for(let ring=1;ring<RINGS;ring++){
        const inner=1+(ring-1)*SECTORS,outer=inner+SECTORS;
        indices.push(inner+i,inner+j,outer+j,inner+i,outer+j,outer+i);
      }
    }
    slot.mesh.setPositions(positions);
    slot.mesh.setNormals(normals);
    slot.mesh.setColors32(new Uint8Array(colors));
    slot.mesh.setIndices(indices);
    slot.mesh.update(pc.PRIMITIVE_TRIANGLES);
    if(!slot.receiver.render)slot.receiver.addComponent("render",{
      meshInstances:[new pc.MeshInstance(slot.mesh,mat)],layers:[layer.id],
      castShadows:false,receiveShadows:true,
    });
    // The stock centre passes through the solid post. Starting there
    // self-shadows the whole cone. Keep the source under the fitting but
    // outside the shaft, which continues to cast its real thin shadow.
    const yaw=a.yaw??0;
    const emitter=frame.sourceToRender(a.x+Math.sin(yaw)*SOURCE_OFFSET_M*metric.x,
      a.z+Math.cos(yaw)*SOURCE_OFFSET_M*metric.z,a.y+SOURCE_HEIGHT_M);
    slot.light.setPosition(emitter.x,emitter.y,emitter.z);
    slot.code=a.code;slot.epoch=frame.stats.rebases;
  }
  return {
    layerId:layer.id,
    update(anchors:readonly StreetlampPoolAnchor[],frame:LocalRenderFrame,opacity:number) {
      if(mat.opacity!==opacity){mat.opacity=opacity;mat.update();}
      // Retain slots between rankings: moving a live light to another seed
      // invalidates its map even when that lamp is already owned by a slot.
      const remaining=anchors.slice(0,slots.length);
      const assignment=slots.map(slot=>{
        const i=remaining.findIndex(a=>a.code===slot.code);
        return i<0?undefined:remaining.splice(i,1)[0];
      });
      for(const [i,slot] of slots.entries()){
        const lamp=assignment[i]??remaining.shift();
        if(!lamp){slot.light.enabled=false;slot.receiver.enabled=false;slot.code="";continue;}
        if(slot.code!==lamp.code||slot.epoch!==frame.stats.rebases)refill(slot,lamp,frame);
        slot.light.light!.intensity=1.14*opacity;
        slot.light.enabled=true;slot.receiver.enabled=true;
      }
    },
    evidence:()=>slots.filter(s=>s.light.enabled).map(s=>({code:s.code,shadowResolution:s.light.light?.shadowResolution,receiverCastsShadows:s.receiver.render?.castShadows??false,receiver:s.receiver.enabled})),
  };
}
