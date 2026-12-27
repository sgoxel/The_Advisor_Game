import * as pc from "playcanvas";
import {physicalPickDeclarations,physicalPickOrForwardGLSL,physicalPickOrForwardWGSL} from "./resident-pick-shader.ts";
import type {BillboardRoot} from "./ground-billboard-data.ts";
import {billboardRisingAxis,billboardCardDimensions,BILLBOARD_BASE_CARD_LIMIT,BILLBOARD_CARD_CAP,selectBillboardCards} from "./ground-billboard-data.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";
import { windPhase } from "./wind.ts";
import {grassPreviewAngles} from "./grass-preview-angles.ts";
import {StableGrassSlots,uploadGrassRanges} from "./grass-preview-slots.ts";
import {grassHorizontalDistanceFrom,selectDistanceGrass,GRASS_DENSITY_REFRESH_M,GRASS_DISTANCE_KEEP_M,
  GRASS_DISTANCE_WIDTH_FULL_M,GRASS_DISTANCE_WIDTH_GAIN} from "./grass-distance-density.ts";

import {VisibleGrassFill} from "./grass-preview-density.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";

const side=128,columns=4,rows=2;
function atlas(device:pc.GraphicsDevice){
 const w=side*columns,h=side*rows,canvas=typeof OffscreenCanvas!=="undefined"?new OffscreenCanvas(w,h):document.createElement("canvas");
 canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext("2d") as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null;
 if(!ctx)throw new Error("Cannot allocate billboard atlas surface");
 const H=(i:number)=>{let n=Math.imul(i^0x53e7c4af,0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296;};
 for(let kind=0;kind<2;kind++)for(let style=0;style<columns;style++){
  ctx.save();ctx.translate(style*side,kind*side);
  const id=kind*2237+style*569;
  if(kind===0){
   // Smaller local bunches with individually narrow blades. Stagger rear/mid
   // bases and vary whole tuft heights, so foliage has holes above the roots.
   const bunches=5+(style&1);
   for(let j=0;j<bunches;j++){
    const group=id+j*1103;
    const c=12+104*j/(bunches-1)+(H(group+5)-.5)*15;
    const base=109+(H(group+6)-.5)*19;
    const baseLean=(H(group+27)-.5)*.84;
    const tall=.72+H(group+9)*.34;
    const count=25+Math.round(H(group+8)*8);
    for(let i=0;i<count;i++){
     const k=group+i*71;
     const cell=(i+.5)/count;
     const side=(cell<.45?-1:1);
     const spread=Math.abs(cell-.45)*39;
     const dx=(H(k+1)-.5)*15,x=c+dx;
     const y=base+dx*baseLean+(H(k+4)-.5)*15-Math.abs(dx)*.30;
     const height=(16+H(k+5)*87)*tall;
     const tipX=Math.max(5,Math.min(123,x+side*(4+spread+H(k+2)*9))), tipY=Math.max(8,y-height);
     const t=1.05+H(k+7)*1.15, grey=Math.round(194+61*H(k+6));
     ctx.fillStyle=`rgb(${grey} ${grey} ${grey})`;
     ctx.beginPath();ctx.moveTo(x-t,y);
     ctx.quadraticCurveTo(x+(tipX-x)*.12,tipY+height*.44,tipX,tipY);
     ctx.quadraticCurveTo(x+(tipX-x)*.54,tipY+height*.51,x+t,y);
     ctx.quadraticCurveTo(x+t*.65,y+2,x+(H(k+31)-.5)*t,y+2.2+H(k+18)*2.8);
     ctx.closePath();ctx.fill();
    }
   }
  }else{
   for(let j=0;j<7;j++){
    const k=id+j*37, root=62+(H(k+2)-.5)*13,end=22+83*H(k+3), y=14+46*H(k+4);
    ctx.strokeStyle="#998c76";ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(root,121);
    ctx.quadraticCurveTo(root,65,end,y);ctx.stroke();
    for(let i=1;i<=6;i++)for(const s of [-1,1]){
     const q=k+i*17+(s+1)*131,f=i/7,x=root*(1-f)+end*f+14*(H(q)-.5),yy=121*(1-f)+y*f,
       L=8+11*H(q+2),a=s*(.63+H(q+5)*.95),size=165+Math.round(72*H(q+3));
     ctx.save();ctx.translate(x,yy);ctx.rotate(a);ctx.fillStyle=`rgb(${size} ${size} ${size})`;
     ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(-L*.69,-L*.6,0,-L);
     ctx.quadraticCurveTo(L*.72,-L*.55,0,0);ctx.fill();ctx.restore();
    }
   }
  }
  ctx.restore();
 }
 const tex=new pc.Texture(device,{name:"Fixed four-style grass/shrub sprite atlas",width:w,height:h,format:pc.PIXELFORMAT_RGBA8,
   mipmaps:false,minFilter:pc.FILTER_LINEAR,magFilter:pc.FILTER_LINEAR,
   addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
 (tex.lock() as Uint8Array).set(ctx.getImageData(0,0,w,h).data);tex.unlock();return tex;
}
const grassModelGLSL=/* glsl */`
  bool shrub=vertex_texCoord0.y>.5;
  float grassScale=shrub?1.:.62;
  float grassW=abs(vertex_texCoord1.x)*grassScale;
  float grassH=vertex_texCoord1.y*grassScale;
  if(!shrub){
   grassW=clamp(grassW,grassNaturalBounds.x,grassNaturalBounds.y);
   grassH=clamp(vertex_texCoord1.y*.5,grassNaturalBounds.z,grassNaturalBounds.w);
  }
  float nominalH=shrub?vertex_texCoord1.y:grassH;
  float depth=shrub?vertex_texCoord1.x*1.04:grassW*.78;
  float h=mix(nominalH,depth,foliageOverhead);
  float width=shrub?vertex_texCoord1.x:grassW*(vertex_texCoord1.x>0.?2.:1.);
  if(!shrub && vertex_texCoord1.x>0. && grassRange.z>0.) {
   float d=length(vertex_position.xz-grassEye.xz);
   // Wide-safe roots already reserve the old conservative diagonal; the wider fixed axis fits inside it.
   width *= 1. + grassRange.z*smoothstep(grassRange.x,grassRange.y,d);
  }
  float y=vertex_normal.y;
  float gust=sin(foliagePhase+vertex_normal.z)*y*y*nominalH*.105;
  // Shrubs are unchanged. The two grass cards use orthogonal fixed world axes.
  float side=sign(vertex_normal.x)*.5;
  vec3 axis=vec3(vertex_texCoord2.x,0.,vertex_texCoord2.y);
  vec3 p=shrub?grassRoot+foliageRight*(side*width+gust)+foliageUp*(y*h):
    grassRoot+axis*(side*width)+vec3(gust,y*nominalH,0.);
`;
const grassModelWGSL=/* wgsl */`
  let shrub=i.vertex_texCoord0.y>.5;
  let grassScale=select(.62,1.0,shrub);
  var grassW=abs(i.vertex_texCoord1.x)*grassScale;
  var grassH=i.vertex_texCoord1.y*grassScale;
  if(!shrub){
   grassW=clamp(grassW,uniform.grassNaturalBounds.x,uniform.grassNaturalBounds.y);
   grassH=clamp(i.vertex_texCoord1.y*.5,uniform.grassNaturalBounds.z,uniform.grassNaturalBounds.w);
  }
  let nominalH=select(grassH,i.vertex_texCoord1.y,shrub);
  let depth=select(grassW*.78,i.vertex_texCoord1.x*1.04,shrub);
  let h=mix(nominalH,depth,uniform.foliageOverhead);
  var width=select(grassW*select(1.0,2.0,i.vertex_texCoord1.x>0.),i.vertex_texCoord1.x,shrub);
  if(!shrub && i.vertex_texCoord1.x>0. && uniform.grassRange.z>0.) {
   let d=length(i.vertex_position.xz-uniform.grassEye.xz);
   width *= 1. + uniform.grassRange.z*smoothstep(uniform.grassRange.x,uniform.grassRange.y,d);
  }
  let y=i.vertex_normal.y;
  let gust=sin(uniform.foliagePhase+i.vertex_normal.z)*y*y*nominalH*.105;
  let side=sign(i.vertex_normal.x)*.5;
  let axis=vec3f(i.vertex_texCoord2.x,0.,i.vertex_texCoord2.y);
  let p=select(grassRoot+axis*(side*width)+vec3f(gust,y*nominalH,0.),
    grassRoot+uniform.foliageRight*(side*width+gust)+uniform.foliageUp*(y*h),shrub);
`;
const vs=/* glsl */`
 attribute vec3 vertex_position;
 attribute vec3 vertex_normal;
 attribute vec4 vertex_color;
 attribute vec2 vertex_texCoord0;
 attribute vec2 vertex_texCoord1;
 attribute vec2 vertex_texCoord2;
 uniform mat4 matrix_viewProjection;
 uniform vec3 foliageRight;
 uniform vec3 foliageUp;
 uniform float foliageOverhead;
 uniform vec4 grassNaturalBounds;
 uniform vec3 grassRange;
 uniform vec3 grassEye;
 uniform float foliagePhase;
 varying vec2 spriteUV;
 varying vec3 groundColor;
 varying float bladeV;
 void main(){
  vec3 grassRoot=vertex_position;
${grassModelGLSL}  gl_Position=matrix_viewProjection*vec4(p,1.0);
  spriteUV=vertex_texCoord0;groundColor=vertex_color.rgb;bladeV=y;
 }`;
const ps=/* glsl */`
${physicalPickDeclarations}
 uniform sampler2D foliageAtlas;
 uniform vec3 foliageLight;
 varying vec2 spriteUV;
 varying vec3 groundColor;
 varying float bladeV;
 void main(){
  vec4 p=texture2D(foliageAtlas,spriteUV);
  if(p.a<.5)discard;
  ${physicalPickOrForwardGLSL(`
  float rise=smoothstep(.18,.86,bladeV);
  float tips=mix(.70,1.23,p.g);
  vec3 shaded=clamp(groundColor*foliageLight*mix(1.0,tips,rise),0.0,1.0);
  gl_FragColor=vec4(shaded,1.0);`)}
 }`;
const vwg=/* wgsl */`
 attribute vertex_position: vec3f;
 attribute vertex_normal: vec3f;
 attribute vertex_color: vec4f;
 attribute vertex_texCoord0: vec2f;
 attribute vertex_texCoord1: vec2f;
 attribute vertex_texCoord2: vec2f;
 uniform matrix_viewProjection: mat4x4f;
 uniform foliageRight: vec3f;
 uniform foliageUp: vec3f;
 uniform foliageOverhead: f32;
 uniform grassNaturalBounds: vec4f;
 uniform grassRange: vec3f;
 uniform grassEye: vec3f;
 uniform foliagePhase: f32;
 varying spriteUV: vec2f;
 varying groundColor: vec3f;
 varying bladeV: f32;
 @vertex fn vertexMain(i:VertexInput)->VertexOutput{
  var o:VertexOutput;
  let grassRoot=i.vertex_position;
${grassModelWGSL}  o.position=uniform.matrix_viewProjection*vec4f(p,1.0);o.spriteUV=i.vertex_texCoord0;
  o.groundColor=i.vertex_color.rgb;o.bladeV=y;return o;
 }`;
const pwg=/* wgsl */`
${physicalPickDeclarations}
 var foliageAtlas: texture_2d<f32>;
 var foliageAtlasSampler: sampler;
 uniform foliageLight: vec3f;
 varying spriteUV: vec2f;
 varying groundColor: vec3f;
 varying bladeV: f32;
 @fragment fn fragmentMain(i:FragmentInput)->FragmentOutput{
  var o:FragmentOutput;
  let p=textureSample(foliageAtlas,foliageAtlasSampler,i.spriteUV);
  if(p.a<.5){discard;}
  ${physicalPickOrForwardWGSL(`
  let rise=smoothstep(.18,.86,i.bladeV);
  let tips=mix(.70,1.23,p.g);
  let shaded=clamp(i.groundColor*uniform.foliageLight*mix(1.0,tips,rise),vec3f(0.0),vec3f(1.0));
  o.color=vec4f(shaded,1.0);`)}
  return o;
 }`;
export const physicalPickFragments = Object.freeze({glsl: ps, wgsl: pwg});
// Match the terrain's directional shadow receiver without adding a draw or
// sampling a private shadow texture. Sample each blade across its horizontal
// footprint at ground height so its root cannot light the whole card across a shadow edge.
function createMoonGrassMaterial(){
 const mat=new pc.StandardMaterial();
 mat.name="FPS grass: existing moon shadow receiver";
 mat.useLighting=true;mat.shadowCatcher=true;
 mat.useFog=false;mat.useTonemap=false;mat.useSkybox=false;
 mat.cull=pc.CULLFACE_NONE;mat.depthWrite=true;
 const g=mat.getShaderChunks(pc.SHADERLANGUAGE_GLSL);
 const w=mat.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
 g.set("litUserDeclarationVS",`
  #ifndef VERTEX_COLOR
    attribute vec4 vertex_color;
  #endif
  #ifndef UV0
    attribute vec2 vertex_texCoord0;
  #endif
  #ifndef UV1
    attribute vec2 vertex_texCoord1;
  #endif
  #ifndef UV2
    attribute vec2 vertex_texCoord2;
  #endif
  uniform vec3 foliageRight;
  uniform vec3 foliageUp;
  uniform vec3 grassRange;
  uniform vec3 grassEye;
  uniform vec4 grassNaturalBounds;
  uniform float foliageOverhead;
  uniform float foliagePhase;
  varying vec2 grassSprite;
  varying vec4 grassTintAndRise;
 `);
 w.set("litUserDeclarationVS",`
  #ifndef VERTEX_COLOR
    attribute vertex_color: vec4f;
  #endif
  #ifndef UV0
    attribute vertex_texCoord0: vec2f;
  #endif
  #ifndef UV1
    attribute vertex_texCoord1: vec2f;
  #endif
  #ifndef UV2
    attribute vertex_texCoord2: vec2f;
  #endif
  uniform foliageRight: vec3f;
  uniform foliageUp: vec3f;
  uniform grassRange: vec3f;
  uniform grassEye: vec3f;
  uniform grassNaturalBounds: vec4f;
  uniform foliageOverhead: f32;
  uniform foliagePhase: f32;
  varying grassSprite: vec2f;
  varying grassTintAndRise: vec4f;
 `);
 g.set("litUserMainEndVS",`
  vec3 grassRoot=vertex_position.xyz;
  ${grassModelGLSL}
  gl_Position=matrix_viewProjection*vec4(p,1.0);
  grassSprite=vertex_texCoord0;
  grassTintAndRise=vec4(vertex_color.rgb,y);
  vPositionW=vec3(p.x,grassRoot.y,p.z);
  #ifdef NORMALS
    vNormalW=vec3(0.0,1.0,0.0);
  #endif
 `);
 w.set("litUserMainEndVS",`
  let grassRoot=input.vertex_position.xyz;
  ${grassModelWGSL.replaceAll("i.","input.")}
  output.position=uniform.matrix_viewProjection*vec4f(p,1.0);
  output.grassSprite=input.vertex_texCoord0;
  output.grassTintAndRise=vec4f(input.vertex_color.rgb,y);
  output.vPositionW=vec3f(p.x,grassRoot.y,p.z);
  #ifdef NORMALS
    output.vNormalW=vec3f(0.0,1.0,0.0);
  #endif
 `);
 g.set("litUserDeclarationPS",`
  uniform sampler2D foliageAtlas;
  uniform vec3 foliageLight;
  uniform vec3 foliageMoon;
  varying vec2 grassSprite;
  varying vec4 grassTintAndRise;
 `);
 w.set("litUserDeclarationPS",`
  var foliageAtlas: texture_2d<f32>;
  var foliageAtlasSampler: sampler;
  uniform foliageLight: vec3f;
  uniform foliageMoon: vec3f;
  varying grassSprite: vec2f;
  varying grassTintAndRise: vec4f;
  var<private> receiverSprite: vec2f;
  var<private> receiverTintAndRise: vec4f;
 `);
 w.set("litUserMainStartPS",`
  receiverSprite=input.grassSprite;
  receiverTintAndRise=input.grassTintAndRise;
 `);
 g.set("outlineOutputPS",`
  vec4 texel=texture2D(foliageAtlas,grassSprite);
  if(texel.a<.5)discard;
  float rise=smoothstep(.18,.86,grassTintAndRise.a);
  vec3 color=grassTintAndRise.rgb*foliageLight*mix(1.0,mix(.70,1.23,texel.g),rise);
  #ifdef LIT_SHADOW_CATCHER
    if(grassSprite.y<=.5)color*=1.0+foliageMoon*clamp(gl_FragColor.r,0.0,1.0);
  #endif
  gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
 `);
 w.set("outlineOutputPS",`
  let texel=textureSample(foliageAtlas,foliageAtlasSampler,receiverSprite);
  if(texel.a<.5){discard;}
  let rise=smoothstep(.18,.86,receiverTintAndRise.a);
  var color=receiverTintAndRise.rgb*uniform.foliageLight*mix(1.0,mix(.70,1.23,texel.g),rise);
  #ifdef LIT_SHADOW_CATCHER
    if(receiverSprite.y<=.5){color*=vec3f(1.0)+uniform.foliageMoon*clamp(output.color.r,0.0,1.0);}
  #endif
  output.color=vec4f(clamp(color,vec3f(0.0),vec3f(1.0)),1.0);
 `);
 mat.update();
 return mat;
}
export function createGroundBillboards(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
 const tex=atlas(app.graphicsDevice), entity=new pc.Entity("ground-billboards");
 const mat=new pc.ShaderMaterial({uniqueName:"GroundBillboardsFixedXPrototype",vertexGLSL:vs,fragmentGLSL:ps,
  vertexWGSL:vwg,fragmentWGSL:pwg,attributes:{vertex_position:pc.SEMANTIC_POSITION,vertex_normal:pc.SEMANTIC_NORMAL,
  vertex_color:pc.SEMANTIC_COLOR,vertex_texCoord0:pc.SEMANTIC_TEXCOORD0,vertex_texCoord1:pc.SEMANTIC_TEXCOORD1,vertex_texCoord2:pc.SEMANTIC_TEXCOORD2}});
 const naturalBounds=Float32Array.from([.90,1.25,.20,.35].map(elevationToRenderY));
 mat.setParameter("grassNaturalBounds",naturalBounds);
 let moonMat:pc.StandardMaterial|undefined;
 const moonUniform=new Float32Array(3);
 mat.cull=pc.CULLFACE_NONE;mat.depthWrite=true;mat.setParameter("foliageAtlas",tex);mat.update();
 parent.addChild(entity);
 const pool=new StableGrassSlots<BillboardRoot>([
   {key:"shrub",maxRoots:BILLBOARD_BASE_CARD_LIMIT,planes:1},
   {key:"narrow",maxRoots:BILLBOARD_BASE_CARD_LIMIT,planes:2},
   {key:"wide",maxRoots:BILLBOARD_CARD_CAP,planes:2},
 ]);
 let key="",lastRebase=-1,count=0,shrubCount=0,wideGrassCount=0,sampled=0,batches=0,over=0;
 let meshCreates=0,positionUploadBytes=0,styleUploadBytes=0,indexUploadBytes=0;
 let densityFocus:ReturnType<typeof grassHorizontalDistanceFrom>|undefined;
 let density:Omit<ReturnType<typeof selectDistanceGrass>,"roots">|undefined;
 const grassRange=Float32Array.from([elevationToRenderY(GRASS_DISTANCE_KEEP_M),elevationToRenderY(GRASS_DISTANCE_WIDTH_FULL_M),0]);
 const grassEye=new Float32Array(3);
 mat.setParameter("grassRange",grassRange);mat.setParameter("grassEye",grassEye);
 function allocate(){
   const vertexCount=pool.capacity*4;
   const format=new pc.VertexFormat(app.graphicsDevice,[
     {semantic:pc.SEMANTIC_POSITION,components:3,type:pc.TYPE_FLOAT32},
     {semantic:pc.SEMANTIC_NORMAL,components:3,type:pc.TYPE_FLOAT32},
     {semantic:pc.SEMANTIC_COLOR,components:4,type:pc.TYPE_UINT8,normalize:true},
     {semantic:pc.SEMANTIC_TEXCOORD0,components:2,type:pc.TYPE_FLOAT32},
     {semantic:pc.SEMANTIC_TEXCOORD1,components:2,type:pc.TYPE_FLOAT32},
     {semantic:pc.SEMANTIC_TEXCOORD2,components:2,type:pc.TYPE_FLOAT32},
   ],vertexCount);
   const vb=new pc.VertexBuffer(app.graphicsDevice,format,vertexCount,{usage:pc.BUFFER_DYNAMIC});
   const ib=new pc.IndexBuffer(app.graphicsDevice,pc.INDEXFORMAT_UINT32,pool.capacity*6,pc.BUFFER_DYNAMIC);
   const storage=vb.lock(),indexStorage=ib.lock();
   const bytes=ArrayBuffer.isView(storage)?storage.buffer:storage;
   const start=ArrayBuffer.isView(storage)?storage.byteOffset:0;
   const indexBytes=ArrayBuffer.isView(indexStorage)?indexStorage.buffer:indexStorage;
   const indexStart=ArrayBuffer.isView(indexStorage)?indexStorage.byteOffset:0;
   const offset=(name:string)=>format.elements.find(e=>e.name===name)!.offset;
   const floats=(name:string,n:number)=>new Float32Array(bytes,start+offset(name),vertexCount*n);
   const mesh=new pc.Mesh(app.graphicsDevice);
   mesh.vertexBuffer=vb;mesh.indexBuffer[pc.RENDERSTYLE_SOLID]=ib;
   mesh.primitive[pc.RENDERSTYLE_SOLID]={type:pc.PRIMITIVE_TRIANGLES,base:0,baseVertex:0,count:0,indexed:true};
   const instance=new pc.MeshInstance(mesh,mat);instance.cull=false;
   entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});
   meshCreates++;
   return {mesh,instance,vb,ib,xyz:floats(pc.SEMANTIC_POSITION,3),normal:floats(pc.SEMANTIC_NORMAL,3),
     color:new Uint8Array(bytes,start+offset(pc.SEMANTIC_COLOR),vertexCount*4),
     uv:floats(pc.SEMANTIC_TEXCOORD0,2),dims:floats(pc.SEMANTIC_TEXCOORD1,2),axes:floats(pc.SEMANTIC_TEXCOORD2,2),
     indices:new Uint32Array(indexBytes,indexStart,pool.capacity*6)};
 }
 let geometry:ReturnType<typeof allocate>|undefined;
 const staged=new VisibleGrassFill<BillboardRoot>(12/CANONICAL_METRES_PER_SOURCE_UNIT);
 let selected:readonly BillboardRoot[]=[];
 let stageTargetGrass=0;
 // Evidence-only synthetic phase (radians) so a capture can inspect an exact wind
 // angle; ordinary play always uses the continuous real-time phase.
 let syntheticPhase:number|null=null,currentPhase=0;
 const rightUniform=new Float32Array(3),upUniform=new Float32Array(3),lightUniform=new Float32Array(3);
 mat.setParameter("foliageRight",rightUniform);mat.setParameter("foliageUp",upUniform);mat.setParameter("foliageLight",lightUniform);
 app.once("destroy",()=>{entity.destroy();geometry?.mesh.destroy();mat.destroy();moonMat?.destroy();tex.destroy();});
 return {
  update(parts:readonly {serial:number;rootSprites:{roots:readonly BillboardRoot[];sampled:number}}[],camera:pc.Entity,time:number,light:ArrayLike<number>,shown:boolean,focus:{x:number;z:number},distanceLod=false,moon?:readonly [number,number,number]){
    entity.enabled=shown&&parts.length>0;if(!entity.enabled)return;
    const now=frame.stats.rebases+"/"+Number(distanceLod)+"/"+parts.map(p=>p.serial).sort((a,b)=>a-b).join("/");
    const densityMoved=distanceLod&&(!densityFocus||densityFocus(focus)>=GRASS_DENSITY_REFRESH_M);
    const eye=camera.getPosition();
    grassEye.set([eye.x,eye.y,eye.z]);
    grassRange[2]=distanceLod?GRASS_DISTANCE_WIDTH_GAIN:0;
    const selectionChanged=now!==key||densityMoved;
    if(selectionChanged){
      key=now;
      const slots=parts.flatMap(p=>[...p.rootSprites.roots]);
      if(slots.length>BILLBOARD_BASE_CARD_LIMIT)slots.sort((a,b)=>Math.hypot(a.x-focus.x,a.z-focus.z)-Math.hypot(b.x-focus.x,b.z-focus.z));
      const baseline=selectBillboardCards(slots);
      let roots:readonly BillboardRoot[]=baseline;
      if(distanceLod){
        densityFocus=grassHorizontalDistanceFrom(focus);
        const {roots:retained,...audit}=selectDistanceGrass(baseline,densityFocus);
        roots=retained;density=audit;
      }else{densityFocus=undefined;density=undefined;}
      selected=roots;
      if(distanceLod&&staged){
        staged.select(selected,time);
        stageTargetGrass=selected.reduce((n,r)=>n+Number(r.kind==="grass"),0);
      }else if(staged){
        staged.select([],time);stageTargetGrass=0;
      }
      sampled=parts.reduce((n,p)=>n+p.rootSprites.sampled,0);
    }
    const admitted=distanceLod?(staged?.advance(time)??0):0;
    if(selectionChanged||admitted){
      batches++;
      const roots=distanceLod&&staged?staged.roots():selected;
      count=roots.length;shrubCount=roots.filter(r=>r.kind==="shrub").length;
      wideGrassCount=roots.filter(r=>r.wideGrassSafe).length;
      const rebased=lastRebase!==frame.stats.rebases;
      lastRebase=frame.stats.rebases;
      if(!geometry && count)geometry=allocate();
      if(geometry){
        const {vb,ib,xyz,normal,color,uv,dims,axes,indices}=geometry;
        const styleDirty=new Set<number>(),positionDirty=new Set<number>(),indexDirty=new Set<number>();
        pool.sync(roots,r=>r.kind==="shrub"?"shrub":r.wideGrassSafe?"wide":"narrow",rebased,{
          initialize(r,card,plane){
            const shrub=r.kind==="shrub",row=shrub?1:0,col=r.variant&3;
            const physical=billboardCardDimensions(r),width=elevationToRenderY(physical.width),height=elevationToRenderY(physical.height);
            const phase=((r.variant>>>6)&255)*.024;
            const angle=shrub?0:grassPreviewAngles(r.variant)[plane],ax=Math.cos(angle),az=Math.sin(angle);
            for(let j=0;j<4;j++){
              const xx=j===0||j===3?0:1,yy=j<2?0:1,v=card*4+j,sx=(r.variant&64)?1-xx:xx;
              normal.set([(xx-.5)*(plane===0?1:3),yy,phase],v*3);
              color.set([r.rgb[0],r.rgb[1],r.rgb[2],255],v*4);
              uv.set([(col*side+3+sx*(side-6))/(side*columns),(row*side+3+(1-yy)*(side-6))/(side*rows)],v*2);
              dims.set([!shrub&&!r.wideGrassSafe?-width:width,height],v*2);
              axes.set([ax,az],v*2);
            }
            styleDirty.add(card);
          },
          position(r,first,planes){
            const root=frame.sourceToRender(r.x,r.z,r.y+.012);
            for(let i=first;i<first+planes;i++){
              for(let j=0;j<4;j++){
                const v=(i*4+j)*3;
                xyz[v]=root.x;xyz[v+1]=root.y;xyz[v+2]=root.z;
              }
              positionDirty.add(i);
            }
          },
          draw(drawIndex,card){
            const v=card*4,k=drawIndex*6;
            indices[k]=v;indices[k+1]=v+1;indices[k+2]=v+2;indices[k+3]=v;indices[k+4]=v+2;indices[k+5]=v+3;
            indexDirty.add(drawIndex);
          },
        });
        const offset=(semantic:string)=>vb.format.elements.find(e=>e.name===semantic)!.offset;
        const flush=(items:ReadonlySet<number>,bytes:number,semantic:string)=>uploadGrassRanges(items,bytes,offset(semantic),(p,n)=>vb.unlock(p,n));
        positionUploadBytes+=flush(positionDirty,48,pc.SEMANTIC_POSITION);
        styleUploadBytes+=flush(styleDirty,48,pc.SEMANTIC_NORMAL)+flush(styleDirty,16,pc.SEMANTIC_COLOR)+
          flush(styleDirty,32,pc.SEMANTIC_TEXCOORD0)+flush(styleDirty,32,pc.SEMANTIC_TEXCOORD1)+flush(styleDirty,32,pc.SEMANTIC_TEXCOORD2);
        indexUploadBytes+=uploadGrassRanges(indexDirty,24,0,(p,n)=>ib.unlock(p,n));
        geometry.mesh.primitive[pc.RENDERSTYLE_SOLID].count=pool.count*6;
      }
      entity.enabled=pool.count>0;
    }
    const right=camera.right,up=camera.up,rise=billboardRisingAxis([up.x,up.y,up.z]);
    rightUniform.set([right.x,right.y,right.z]);upUniform.set(rise);lightUniform.set(light);
    over=Math.max(0,Math.min(1,(1.0-Math.abs(up.y))/.74));over=over*over*(3-2*over);
    mat.setParameter("foliageOverhead",over);
    // Continuous phase in [0, 2pi). Wrapping the angle rather than the time removes
    // the ten-minute snap the old `time % 600` produced (600 s * 1.24 = 744 rad, and
    // 744 mod 2pi = 2.58 rad, i.e. every blade jumped ~148 degrees in one frame).
    currentPhase=syntheticPhase??windPhase(time);
    mat.setParameter("foliagePhase",currentPhase);
    const receivesMoon=distanceLod&&moon&&moon[2]>0;
    let active:pc.Material=mat;
    if(receivesMoon){
      if(!moonMat){
        moonMat=createMoonGrassMaterial();
        moonMat.setParameter("grassNaturalBounds",naturalBounds);
        moonMat.setParameter("grassRange",grassRange);moonMat.setParameter("grassEye",grassEye);
        moonMat.setParameter("foliageAtlas",tex);moonMat.setParameter("foliageRight",rightUniform);
        moonMat.setParameter("foliageUp",upUniform);moonMat.setParameter("foliageLight",lightUniform);
        moonMat.setParameter("foliageMoon",moonUniform);
      }
      moonUniform.set(moon);
      moonMat.setParameter("foliageOverhead",over);moonMat.setParameter("foliagePhase",currentPhase);
      active=moonMat;
    }
    if(geometry&&geometry.instance.material!==active){
      geometry.instance.receiveShadow=Boolean(receivesMoon);
      geometry.instance.material=active;
    }
  },
  evidence(){return {moonReceiver:Boolean(entity.enabled&&moonMat&&geometry?.instance.material===moonMat),count:entity.enabled?count:0,shrubCount:entity.enabled?shrubCount:0,grassCount:entity.enabled?count-shrubCount:0,triangles:entity.enabled?(count*2-shrubCount)*2:0,sampled,batches,draws:entity.enabled&&geometry&&pool.count?1:0,wideGrassCount,grassWidthMultiplier:2,grassTiltDegrees:0,grassFixedCross:true,cardCap:BILLBOARD_CARD_CAP,stagingBytes:geometry?geometry.vb.numBytes+geometry.ib.numBytes:0,meshCreates,initializedSlots:pool.initialized,positionUploadBytes,styleUploadBytes,indexUploadBytes,
    density,stageMode:staged&&stageTargetGrass>0?"staged":"immediate",stageTargetGrass,stageAdmittedGrass:entity.enabled?count-shrubCount:0,grassFarWidthMultiplier:1+grassRange[2],overhead:over,right:[...rightUniform],up:[...upUniform],windPhase:currentPhase};},
   /** Evidence only: pin the breeze to an exact phase, or null to return to real time. */
   setSyntheticPhase(phase:number|null){syntheticPhase=typeof phase==="number"&&Number.isFinite(phase)?phase:null;}
  };
}
