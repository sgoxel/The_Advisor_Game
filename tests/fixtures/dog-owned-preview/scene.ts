import * as pc from "playcanvas";
import {createCampaign} from "../../../src/campaign.ts";
import {localDayIndex,tickAtLocalTime} from "../../../src/clock.ts";
import {dogCampaignRegistry} from "../../../src/dog-campaign-registry.ts";
import {resolveOwnedDogPresentationLane} from "../../../src/dog-owned-lane.ts";
import {requiredDogSceneTiles} from "../../../src/dog-scene-occupancy.ts";
import {dogSurveyHalo,type DogTileSurvey} from "../../../src/dog-stream-survey.ts";
import {surveyWarmDogTile} from "../../../src/dog-warm-survey.ts";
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
const surveyed:{tile:Tile;geometry:TileGeometry}[]=[], packed=new Map<string,DogTileSurvey>();
try {
  for(const tile of requiredDogSceneTiles(home.home)){
    const reply=await new Promise<{data:TileGeometry;dogSurvey:DogTileSurvey}>((resolve,reject)=>{
      worker.onmessage=({data:reply}:MessageEvent<{tile:Tile;data?:TileGeometry;dogSurvey?:DogTileSurvey;error?:string}>)=>{
        if(reply.tile.key!==tile.key||!reply.data||!reply.dogSurvey)reject(new Error(reply.error??"wrong or incomplete worker result"));
        else resolve({data:reply.data,dogSurvey:reply.dogSurvey});
      };
      worker.onerror=event=>reject(new Error(event.message));
      worker.postMessage({tile,kind:"detail",dogSurveyHomes:[home.home]});
    });
    surveyed.push({tile,geometry:reply.data});
    packed.set(tile.key,reply.dogSurvey);
  }
} finally {worker.terminate();}

const campaign=createCampaign(Date.UTC(2026,0,1)), registry=dogCampaignRegistry({
  current:()=>({record:campaign}),storage:()=>({getItem:()=>null,setItem:()=>{throw Error("fixture must not write");}}),
  lock:async()=>{throw Error("fixture must not register a dog");},
});
const features=featuresFor(tileForPosition(home.home.x,home.home.z,13));
const halo=dogSurveyHalo(home.home,packed);
if(!halo)throw new Error("compact native survey halo rejected");
const supported=resolveOwnedDogPresentationLane(campaign,place.id,index,100000,features,halo,registry);
if(!supported)throw new Error("actual seeded dog route or visible support rejected");
const {dog}=supported;
const routes=[supported],localTick=(s:number)=>tickAtLocalTime(3,s,dog.lon),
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
const terrain: {g:Geometry;patch:pc.Entity;kind:string}[]=[],warm=new Map<string,DogTileSurvey>();
for(const {tile, geometry:g} of surveyed){
  const patch=new pc.Entity(tile.key), transform=frame.patchTransform(tile);
  patch.setLocalPosition(transform.x,0,transform.z);patch.setLocalEulerAngles(0,transform.yawDegrees,0);
  app.root.addChild(patch);
  const meshes:pc.Mesh[]=[];
  for(const [key,data] of Object.entries({terrain:g.terrain,structures:g.structures,
    detail:g.detail,closeDetail:g.closeDetail,nature:g.nature,streetTrees:g.streetTrees})){
    if(!data?.indices.length)continue;
    const mesh=new pc.Mesh(device);mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors32(data.colors);mesh.setIndices(data.indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);meshes.push(mesh);
    const element=new pc.Entity(key);
    element.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,mat)],castShadows:false});
    patch.addChild(element);
    if(key==="terrain"||key==="structures"||key==="detail"||key==="closeDetail")terrain.push({g:data,patch,kind:key});
  }
  const existing={tile,kind:"detail",serial:warm.size+1,entity:patch,meshes};
  if(surveyWarmDogTile({...existing,kind:"coverage"},[home.home]))
    throw new Error("coarse cached tile was treated as native");
  const recovered=surveyWarmDogTile(existing,[home.home]);
  if(!recovered||recovered.bytes!==packed.get(tile.key)?.bytes)throw new Error("real mesh cache differs from worker survey");
  warm.set(tile.key,recovered);
}
const warmHalo=dogSurveyHalo(home.home,warm);
if(!warmHalo||JSON.stringify(resolveOwnedDogPresentationLane(campaign,place.id,index,100000,features,warmHalo,registry))
  !==JSON.stringify(supported))throw new Error("cached real mesh survey changed the certified route");
const warmSurveyBytes=[...warm.values()].reduce((sum,s)=>sum+s.bytes,0);
const presented=createDomesticDogScene(app,app.root,frame);
// Precompute native triangles close to the one controlled exterior route.
// Independent of rendering, includes decorative raised geometry.
const nearbySurfaces=new Map<string,number[][]>();
const routeOrigin=frame.sourceToRender(home.home.x,home.home.z,0), range=8/SCALE;
for(const {g,patch,kind} of terrain){
  const m=patch.getWorldTransform(),p=g.positions,v=new pc.Vec3(),
    at=(id:number)=>m.transformPoint(v.set(p[id*3],p[id*3+1],p[id*3+2]));
  let triangles=nearbySurfaces.get(kind);
  if(!triangles)nearbySurfaces.set(kind,triangles=[]);
  for(let i=0;i<g.indices.length;i+=3){
    const a=at(g.indices[i]),b=at(g.indices[i+1]),c=at(g.indices[i+2]);
    if(Math.min(a.x,b.x,c.x)>routeOrigin.x+range||Math.max(a.x,b.x,c.x)<routeOrigin.x-range
      ||Math.min(a.z,b.z,c.z)>routeOrigin.z+range||Math.max(a.z,b.z,c.z)<routeOrigin.z-range)continue;
    const u=b.x-a.x,w=b.z-a.z,s=c.x-a.x,t=c.z-a.z,det=u*t-w*s;
    if(Math.abs(det)>=1e-13)triangles.push([a.x,a.y,a.z,u,w,s,t,det,b.y-a.y,c.y-a.y]);
  }
}
function surfaceAt(x:number,z:number,kind="terrain"){
  let floor=-Infinity;
  for(const [ax,ay,az,u,w,s,t,det,dy,ey] of nearbySurfaces.get(kind)??[]){
    const f=((x-ax)*t-(z-az)*s)/det,h=(u*(z-az)-w*(x-ax))/det;
    if(f>=-1e-7&&h>=-1e-7&&f+h<=1+1e-7)floor=Math.max(floor,ay+f*dy+h*ey);
  }
  return floor;
}

const offsets={home:-1,out:2,step:3,sniff:8,back:25,returned:35};
function show(name:keyof typeof offsets="out",band:"hero"|"close"|"wide"|"far"="hero",side=1,fraction=0){
  const tick=localTick(start+offsets[name]),state=domesticDogAt(dog!,tick), source=lonLatToSource(state.position.lon,state.position.lat);
  const focus=frame.sourceToRender(source.x,source.z,state.position.elevation);
  const halfHeight=band==="wide"?80:band==="close"?22:5;
  const shift=band==="far"?12:0;
  presented.update(routes,source.x+shift,source.z,halfHeight,tick,fraction);
  const review=presented.evidence(), r=review.visible[0];
  const d=band==="close"?7.5:3.5;
  const theta=(r?.yaw??0)*Math.PI/180, cosine=Math.cos(theta),sine=Math.sin(theta),
    cx=(side*d*cosine-1.2*sine)/SCALE,cz=(-side*d*sine-1.2*cosine)/SCALE;
  camera.setLocalPosition(focus.x+cx,focus.y+(band==="close"?2.2:1.42)/SCALE,focus.z+cz);
  camera.lookAt(focus.x,focus.y+.34/SCALE,focus.z);
  caption.textContent=`${place.name} • ${band} • tick ${tick} • ${r?.action??"no dog mesh"}`;
  const contact=r?domesticDogModel(review.tier,r.pose).paws.map(([x,y,z])=>{
    const px=r.projected.x+(x*cosine+z*sine)/SCALE,pz=r.projected.z+(z*cosine-x*sine)/SCALE,
      floor=surfaceAt(px,pz);
    const sole=[[0,0],[-.029,-.034],[.029,-.034],[-.029,.034],[.029,.034]].map(([dx,dz])=>{
      const sx=px+(dx*cosine+dz*sine)/SCALE,sz=pz+(dz*cosine-dx*sine)/SCALE,
        base=surfaceAt(sx,sz), structure=surfaceAt(sx,sz,"structures"),
        detail=surfaceAt(sx,sz,"detail"), closeDetail=surfaceAt(sx,sz,"closeDetail"),
        relative=(surface:number)=>Number.isFinite(surface)&&Number.isFinite(base)?(surface-base)*SCALE:null;
      return {baseGapM:Number.isFinite(base)?(focus.y-base)*SCALE+y:null,
        renderedGapM:Number.isFinite(base)?(r.projected.y-base)*SCALE+y:null,
        structureAboveBaseM:relative(structure),detailAboveBaseM:relative(detail),closeDetailAboveBaseM:relative(closeDetail)};
    });
    return {modelLiftM:y,actualGapM:Number.isFinite(floor)?(r.projected.y-floor)*SCALE+y:null,sole};
  }):[];
  return { device:device.deviceType,tick,nativeTiles:surveyed.length,surveyBytes:[...packed.values()].reduce((n,x)=>n+x.bytes,0),warmSurveyBytes,laneM:dog!.lane.at(-1)!.distance,
    state,...review,contact };
}
Object.assign(window,{showOwnedDog:show,dogFixtureResize:(w:number,h:number)=>app.resizeCanvas(w,h)});
app.start();show();
