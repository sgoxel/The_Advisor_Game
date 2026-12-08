import * as pc from "playcanvas";
import {createCampaign} from "../../../src/campaign.ts";
import {localDayIndex,tickAtLocalTime} from "../../../src/clock.ts";
import {dogCampaignRegistry} from "../../../src/dog-campaign-registry.ts";
import {resolveOwnedDogLane} from "../../../src/dog-owned-lane.ts";
import {requiredDogSceneTiles,type DogSceneTile} from "../../../src/dog-scene-occupancy.ts";
import {domesticDogModel} from "../../../src/domestic-dog-model.ts";
import {dogWalkStart,domesticDogAt} from "../../../src/domestic-dog.ts";
import {createDomesticDogScene} from "../../../src/domestic-dog-scene.ts";
import type {Geometry,TileGeometry} from "../../../src/geometry-core.ts";
import {villages} from "../../../src/geography.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,lonLatToSource} from "../../../src/planet.ts";
import {LocalRenderFrame} from "../../../src/render-frame.ts";
import {featuresFor,tileForPosition,type Tile} from "../../../src/world.ts";
import {seededDogHousehold} from "../../../src/world-domestic-dog.ts";

const place=villages[0],index=11, home=seededDogHousehold(place,index)!;
const frame=new LocalRenderFrame(home.home.x,home.home.z);
const worker=new Worker(new URL("./worker.ts",import.meta.url),{type:"module"});
const surveyed:DogSceneTile[]=[];
try {
  for(const tile of requiredDogSceneTiles(home.home)){
    const data=await new Promise<TileGeometry>((resolve,reject)=>{
      worker.onmessage=({data:reply}:MessageEvent<{tile:Tile;data?:TileGeometry;error?:string}>)=>{
        if(reply.tile.key!==tile.key||!reply.data)reject(new Error(reply.error??"wrong or empty worker tile"));
        else resolve(reply.data);
      };
      worker.onerror=event=>reject(new Error(event.message));
      worker.postMessage({tile,kind:"detail"});
    });
    surveyed.push({tile,geometry:data});
  }
} finally {worker.terminate();}

const campaign=createCampaign(Date.UTC(2026,0,1)), registry=dogCampaignRegistry({
  current:()=>({record:campaign}),storage:()=>({getItem:()=>null,setItem:()=>{throw Error("fixture must not write");}}),
  lock:async()=>{throw Error("fixture must not register a dog");},
});
const features=featuresFor(tileForPosition(home.home.x,home.home.z,13));
const dog=resolveOwnedDogLane(campaign,place.id,index,100000,features,surveyed,registry);
if(!dog)throw new Error("actual seeded dog route rejected");
const routes=[dog],localTick=(s:number)=>tickAtLocalTime(3,s,dog.lon),
  start=dogWalkStart(dog,localDayIndex(localTick(43200),dog.lon),"morning");

const canvas=document.querySelector<HTMLCanvasElement>("#stage")!, caption=document.querySelector("#state")!;
const device=await pc.createGraphicsDevice(canvas,{deviceTypes:["webgl2"],antialias:true});
const opts=new pc.AppOptions();opts.graphicsDevice=device;
opts.componentSystems=[pc.RenderComponentSystem,pc.LightComponentSystem,pc.CameraComponentSystem];
const app=new pc.AppBase(canvas);app.init(opts);
app.setCanvasFillMode(pc.FILLMODE_NONE);app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.resizeCanvas(innerWidth,innerHeight);
app.scene.ambientLight=new pc.Color(.56,.60,.58);
const camera=new pc.Entity("Fixed route viewer"),light=new pc.Entity("Review daylight");
camera.addComponent("camera",{clearColor:new pc.Color(.40,.51,.59),fov:36,nearClip:.002,farClip:24});
light.addComponent("light",{type:"directional",intensity:1.35,castShadows:false});
light.setEulerAngles(54,29,0);app.root.addChild(camera);app.root.addChild(light);

const mat=new pc.StandardMaterial();mat.diffuseVertexColor=true;
(mat as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;mat.update();
const terrain: {g:Geometry;patch:pc.Entity}[]=[];
for(const {tile, geometry:g} of surveyed){
  const patch=new pc.Entity(tile.key), transform=frame.patchTransform(tile);
  patch.setLocalPosition(transform.x,0,transform.z);patch.setLocalEulerAngles(0,transform.yawDegrees,0);
  app.root.addChild(patch);
  for(const [key,data] of Object.entries({terrain:g.terrain,structures:g.structures,
    detail:g.detail,closeDetail:g.closeDetail,nature:g.nature,streetTrees:g.streetTrees})){
    if(!data?.indices.length)continue;
    const mesh=new pc.Mesh(device);mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors32(data.colors);mesh.setIndices(data.indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const element=new pc.Entity(key);
    element.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,mat)],castShadows:false});
    patch.addChild(element);
    if(key==="terrain")terrain.push({g:data,patch});
  }
}
const presented=createDomesticDogScene(app,app.root,frame);
// Fixture-only physical check against the same displayed mesh buffer. Clip to
// likely tile extents first; use all triangle heights at the exact paw spot.
function surfaceAt(x:number,z:number){
  let floor=-Infinity;
  const v=new pc.Vec3();
  for(const {g,patch} of terrain){
    const m=patch.getWorldTransform(), p=g.positions;
    if(Math.abs(x-patch.getPosition().x)>25||Math.abs(z-patch.getPosition().z)>25)continue;
    const at=(id:number)=>m.transformPoint(v.set(p[id*3],p[id*3+1],p[id*3+2]));
    for(let i=0;i<g.indices.length;i+=3){
      const a=at(g.indices[i]),b=at(g.indices[i+1]),c=at(g.indices[i+2]),
        u=b.x-a.x,w=b.z-a.z,s=c.x-a.x,t=c.z-a.z,det=u*t-w*s;
      if(Math.abs(det)<1e-13)continue;
      const f=((x-a.x)*t-(z-a.z)*s)/det,h=(u*(z-a.z)-w*(x-a.x))/det;
      if(f>=-1e-7&&h>=-1e-7&&f+h<=1+1e-7)floor=Math.max(floor,a.y+f*(b.y-a.y)+h*(c.y-a.y));
    }
  }
  return floor;
}

const offsets={home:-1,out:2,step:3,sniff:8,back:25,returned:35};
function show(name:keyof typeof offsets="out",band:"hero"|"close"|"wide"|"far"="hero",side=1){
  const tick=localTick(start+offsets[name]),state=domesticDogAt(dog!,tick), source=lonLatToSource(state.position.lon,state.position.lat);
  const focus=frame.sourceToRender(source.x,source.z,state.position.elevation);
  const halfHeight=band==="wide"?80:band==="close"?22:5;
  const shift=band==="far"?12:0;
  presented.update(routes,source.x+shift,source.z,halfHeight,tick);
  const review=presented.evidence(), r=review.visible[0];
  const d=band==="close"?7.5:3.5;
  const theta=(r?.yaw??0)*Math.PI/180, cosine=Math.cos(theta),sine=Math.sin(theta),
    cx=(side*d*cosine-1.2*sine)/SCALE,cz=(-side*d*sine-1.2*cosine)/SCALE;
  camera.setLocalPosition(focus.x+cx,focus.y+(band==="close"?2.2:1.42)/SCALE,focus.z+cz);
  camera.lookAt(focus.x,focus.y+.34/SCALE,focus.z);
  caption.textContent=`${place.name} • ${band} • tick ${tick} • ${r?.action??"no dog mesh"}`;
  const contact=r?domesticDogModel(review.tier,r.pose).paws.map(([x,y,z])=>{
    const px=focus.x+(x*cosine+z*sine)/SCALE,pz=focus.z+(z*cosine-x*sine)/SCALE,
      floor=surfaceAt(px,pz);
    return {modelLiftM:y,actualGapM:Number.isFinite(floor)?(focus.y-floor)*SCALE+y:null};
  }):[];
  return { device:device.deviceType,tick,nativeTiles:surveyed.length,laneM:dog!.lane.at(-1)!.distance,
    state,...review,contact };
}
Object.assign(window,{showOwnedDog:show,dogFixtureResize:(w:number,h:number)=>app.resizeCanvas(w,h)});
app.start();show();
