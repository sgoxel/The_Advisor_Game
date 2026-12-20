import * as pc from "playcanvas";
import type {BillboardRoot} from "./ground-billboard-data.ts";
import {billboardRisingAxis,billboardCardDimensions,BILLBOARD_BASE_CARD_LIMIT,BILLBOARD_CARD_CAP,selectBillboardCards,BILLBOARD_STAGING_BYTES_PER_CARD} from "./ground-billboard-data.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";
import { windPhase } from "./wind.ts";
import {grassPreviewAngles} from "./grass-preview-angles.ts";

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
 uniform float foliagePhase;
 varying vec2 spriteUV;
 varying vec3 groundColor;
 varying float bladeV;
 void main(){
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
  float y=vertex_normal.y;
  float gust=sin(foliagePhase+vertex_normal.z)*y*y*nominalH*.105;
  // Shrubs are unchanged. The two grass cards use orthogonal fixed world axes.
  float side=sign(vertex_normal.x)*.5;
  vec3 axis=vec3(vertex_texCoord2.x,0.,vertex_texCoord2.y);
  vec3 p=shrub?vertex_position+foliageRight*(side*width+gust)+foliageUp*(y*h):
    vertex_position+axis*(side*width)+vec3(gust,y*nominalH,0.);
  gl_Position=matrix_viewProjection*vec4(p,1.0);
  spriteUV=vertex_texCoord0;groundColor=vertex_color.rgb;bladeV=y;
 }`;
const ps=/* glsl */`
 uniform sampler2D foliageAtlas;
 uniform vec3 foliageLight;
 varying vec2 spriteUV;
 varying vec3 groundColor;
 varying float bladeV;
 void main(){
  vec4 p=texture2D(foliageAtlas,spriteUV);
  if(p.a<.5)discard;
  float rise=smoothstep(.18,.86,bladeV);
  float tips=mix(.70,1.23,p.g);
  vec3 shaded=clamp(groundColor*foliageLight*mix(1.0,tips,rise),0.0,1.0);
  gl_FragColor=vec4(shaded,1.0);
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
 uniform foliagePhase: f32;
 varying spriteUV: vec2f;
 varying groundColor: vec3f;
 varying bladeV: f32;
 @vertex fn vertexMain(i:VertexInput)->VertexOutput{
  var o:VertexOutput;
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
  let width=select(grassW*select(1.0,2.0,i.vertex_texCoord1.x>0.),i.vertex_texCoord1.x,shrub);
  let y=i.vertex_normal.y;
  let gust=sin(uniform.foliagePhase+i.vertex_normal.z)*y*y*nominalH*.105;
  let side=sign(i.vertex_normal.x)*.5;
  let axis=vec3f(i.vertex_texCoord2.x,0.,i.vertex_texCoord2.y);
  let p=select(i.vertex_position+axis*(side*width)+vec3f(gust,y*nominalH,0.),
    i.vertex_position+uniform.foliageRight*(side*width+gust)+uniform.foliageUp*(y*h),shrub);
  o.position=uniform.matrix_viewProjection*vec4f(p,1.0);o.spriteUV=i.vertex_texCoord0;
  o.groundColor=i.vertex_color.rgb;o.bladeV=y;return o;
 }`;
const pwg=/* wgsl */`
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
  let rise=smoothstep(.18,.86,i.bladeV);
  let tips=mix(.70,1.23,p.g);
  let shaded=clamp(i.groundColor*uniform.foliageLight*mix(1.0,tips,rise),vec3f(0.0),vec3f(1.0));
  o.color=vec4f(shaded,1.0);
  return o;
 }`;
export function createGroundBillboards(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
 const tex=atlas(app.graphicsDevice), entity=new pc.Entity("ground-billboards");
 const mat=new pc.ShaderMaterial({uniqueName:"GroundBillboardsFixedXPrototype",vertexGLSL:vs,fragmentGLSL:ps,
  vertexWGSL:vwg,fragmentWGSL:pwg,attributes:{vertex_position:pc.SEMANTIC_POSITION,vertex_normal:pc.SEMANTIC_NORMAL,
  vertex_color:pc.SEMANTIC_COLOR,vertex_texCoord0:pc.SEMANTIC_TEXCOORD0,vertex_texCoord1:pc.SEMANTIC_TEXCOORD1,vertex_texCoord2:pc.SEMANTIC_TEXCOORD2}});
 mat.setParameter("grassNaturalBounds",Float32Array.from([.90,1.25,.20,.35].map(elevationToRenderY)));
 mat.cull=pc.CULLFACE_NONE;mat.depthWrite=true;mat.setParameter("foliageAtlas",tex);mat.update();
 parent.addChild(entity);
 let mesh:pc.Mesh|undefined,key="",count=0,shrubCount=0,wideGrassCount=0,sampled=0,batches=0,over=0,indexBytes=2;
 // Evidence-only synthetic phase (radians) so a capture can inspect an exact wind
 // angle; ordinary play always uses the continuous real-time phase.
 let syntheticPhase:number|null=null,currentPhase=0;
 const rightUniform=new Float32Array(3),upUniform=new Float32Array(3),lightUniform=new Float32Array(3);
 mat.setParameter("foliageRight",rightUniform);mat.setParameter("foliageUp",upUniform);mat.setParameter("foliageLight",lightUniform);
 app.once("destroy",()=>{entity.destroy();mesh?.destroy();mat.destroy();tex.destroy();});
 return {
  update(parts:readonly {serial:number;rootSprites:{roots:readonly BillboardRoot[];sampled:number}}[],camera:pc.Entity,time:number,light:ArrayLike<number>,shown:boolean,focus:{x:number;z:number}){
    entity.enabled=shown&&parts.length>0;if(!entity.enabled)return;
    const now=frame.stats.rebases+"/"+parts.map(p=>p.serial).sort((a,b)=>a-b).join("/");
    if(now!==key){
      key=now;batches++;
      const slots=parts.flatMap(p=>[...p.rootSprites.roots]);
      if(slots.length>BILLBOARD_BASE_CARD_LIMIT)slots.sort((a,b)=>Math.hypot(a.x-focus.x,a.z-focus.z)-Math.hypot(b.x-focus.x,b.z-focus.z));
      const roots=selectBillboardCards(slots);
      count=roots.length;shrubCount=roots.filter(r=>r.kind==="shrub").length;
      wideGrassCount=roots.filter(r=>r.wideGrassSafe).length;
      sampled=parts.reduce((n,p)=>n+p.rootSprites.sampled,0);
      const cards=count*2-shrubCount;
      const p=new Float32Array(cards*12),n=new Float32Array(cards*12),c=new Uint8Array(cards*16),
        uv=new Float32Array(cards*8),dims=new Float32Array(cards*8),axes=new Float32Array(cards*8),idx=cards*4<=65536?new Uint16Array(cards*6):new Uint32Array(cards*6);
      indexBytes=idx.BYTES_PER_ELEMENT;
      let k=0;
      for(let i=0;i<count;i++){
        const r=roots[i],root=frame.sourceToRender(r.x,r.z,r.y+.012),
          row=r.kind==="shrub"?1:0, col=r.variant&3,
          physical=billboardCardDimensions(r),width=elevationToRenderY(physical.width),height=elevationToRenderY(physical.height),
          phase=((r.variant>>>6)&255)*.024;
        const angles=row===0?grassPreviewAngles(r.variant):null;
        for(let plane=0;plane<(row===0?2:1);plane++,k++){
        const angle=angles?.[plane]??0, ax=Math.cos(angle),az=Math.sin(angle);
        for(let j=0;j<4;j++){
          const xx=j===0||j===3?0:1, yy=j<2?0:1,v=k*4+j;
          p.set([root.x,root.y,root.z],v*3);n.set([(xx-.5)*(plane===0?1:3),yy,phase],v*3);
          c.set([...r.rgb,255],v*4);
          const sx=(r.variant&64)?1-xx:xx;
          uv.set([(col*side+3+sx*(side-6))/(side*columns),(row*side+3+(1-yy)*(side-6))/(side*rows)],v*2);
          dims.set([row===0&&!r.wideGrassSafe?-width:width,height],v*2);axes.set([ax,az],v*2);
        }
        const v=k*4;idx.set([v,v+1,v+2,v,v+2,v+3],k*6);
        }
      }
      if(entity.render)entity.removeComponent("render");mesh?.destroy();mesh=undefined;
      if(count){
        mesh=new pc.Mesh(app.graphicsDevice);
        mesh.setPositions(p);mesh.setNormals(n);mesh.setColors32(c);mesh.setUvs(0,uv);mesh.setUvs(1,dims);mesh.setUvs(2,axes);mesh.setIndices(idx);
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        const extent=elevationToRenderY(2.4);
        mesh.aabb.halfExtents.addScalar(extent);
        const instance=new pc.MeshInstance(mesh,mat);instance.cull=false;
        entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});
      }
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
  },
  evidence(){return {count:entity.enabled?count:0,shrubCount:entity.enabled?shrubCount:0,grassCount:entity.enabled?count-shrubCount:0,triangles:entity.enabled?(count*2-shrubCount)*2:0,sampled,batches,draws:entity.enabled&&mesh?1:0,wideGrassCount,grassWidthMultiplier:2,grassTiltDegrees:0,grassFixedCross:true,cardCap:BILLBOARD_CARD_CAP,stagingBytes:entity.enabled?(count*2-shrubCount)*(BILLBOARD_STAGING_BYTES_PER_CARD+32+(indexBytes-2)*6):0,
    overhead:over,right:[...rightUniform],up:[...upUniform],windPhase:currentPhase};},
   /** Evidence only: pin the breeze to an exact phase, or null to return to real time. */
   setSyntheticPhase(phase:number|null){syntheticPhase=typeof phase==="number"&&Number.isFinite(phase)?phase:null;}
  };
}
