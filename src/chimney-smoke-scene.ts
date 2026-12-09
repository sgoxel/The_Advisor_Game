import * as pc from "playcanvas";
import {CHIMNEY_SMOKE_LIMITS,chimneyPuff,type ChimneyMouth} from "./chimney-smoke.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";

export function createChimneySmokeScene(app:pc.AppBase,parent:pc.Entity,camera:pc.Entity,frame:LocalRenderFrame){
  const count=CHIMNEY_SMOKE_LIMITS.chimneys*CHIMNEY_SMOKE_LIMITS.puffs,
    positions=new Float32Array(count*12),normals=new Float32Array(count*12),
    uv=new Float32Array(count*8),colors=new Uint8Array(count*16),indices=new Uint16Array(count*6);
  for(let i=0;i<count;i++){
    uv.set([0,0,1,0,1,1,0,1],i*8);
    indices.set([0,1,2,0,2,3].map(x=>x+i*4),i*6);
    for(let j=0;j<4;j++)normals[i*12+j*3+1]=1;
  }
  const size=32,puffMap=new pc.Texture(app.graphicsDevice,{width:size,height:size,format:pc.PIXELFORMAT_RGBA8,mipmaps:false,
    addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
  const pixels=puffMap.lock() as Uint8Array;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2)),a=Math.max(0,1-r*r);
    pixels.set([Math.round(255*a*a*a),255,255,255],(y*size+x)*4);
  }
  puffMap.unlock();
  const material=new pc.StandardMaterial(),mesh=new pc.Mesh(app.graphicsDevice),entity=new pc.Entity("Subtle chimney smoke");
  material.useLighting=false;material.useFog=false;
  material.diffuse.set(0,0,0);
  material.emissive.set(.72,.73,.71);
  material.opacityMap=puffMap;
  material.opacityMapChannel="r";
  material.opacityVertexColor=true;
  material.opacityVertexColorChannel="a";
  material.blendType=pc.BLEND_NORMAL;
  material.depthWrite=false;
  material.cull=pc.CULLFACE_NONE;
  material.update();
  mesh.setPositions(positions);mesh.setNormals(normals);mesh.setUvs(0,uv);mesh.setColors32(colors);mesh.setIndices(indices);mesh.update();
  const instance=new pc.MeshInstance(mesh,material);
  entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});
  entity.enabled=false;parent.addChild(entity);
  app.once("destroy",()=>{entity.destroy();mesh.destroy();material.destroy();puffMap.destroy();});
  let last=-1,drawn=0;
  const right=new pc.Vec3(),up=new pc.Vec3();
  return {
    evidence(){
      const pos=new pc.Vec3(),screen=new pc.Vec3(),puffs=[];
      if(entity.enabled)for(let i=0;i<drawn;i++){
        const v=i*12;
        pos.set((positions[v]+positions[v+6])*.5,(positions[v+1]+positions[v+7])*.5,(positions[v+2]+positions[v+8])*.5);
        camera.camera?.worldToScreen(pos,screen);
        puffs.push({x:screen.x,y:screen.y,alpha:colors[i*16+3]});
      }
      return {drawn:entity.enabled?drawn:0,puffs};
    },
    update(mouths:readonly ChimneyMouth[],seconds:number){
      if(!mouths.length){entity.enabled=false;last=-1;return;}
      const phase=Math.floor(seconds*15);
      if(phase===last && entity.enabled)return;
      last=phase;
      camera.getRotation().transformVector(pc.Vec3.RIGHT,right);
      camera.getRotation().transformVector(pc.Vec3.UP,up);
      let n=0;
      for(const m of mouths)for(let j=0;j<CHIMNEY_SMOKE_LIMITS.puffs && n<count;j++){
        const p=chimneyPuff(m.code,j,seconds),u=sourceUnitsPerMetreAt(m.z);
        const q=frame.sourceToRender(m.x+p.east*u.x,m.z+p.south*u.z,m.elevation+p.height);
        const radius=elevationToRenderY(p.radius);
        for(let k=0;k<4;k++){
          const a=(k===0||k===3?-1:1)*radius,b=(k<2?-1:1)*radius,v=n*12+k*3;
          positions[v]=q.x+right.x*a+up.x*b;positions[v+1]=q.y+right.y*a+up.y*b;positions[v+2]=q.z+right.z*a+up.z*b;
          const c=n*16+k*4;colors[c]=colors[c+1]=colors[c+2]=255;colors[c+3]=Math.round(p.opacity*255);
        }
        n++;
      }
      positions.fill(0,n*12);colors.fill(0,n*16);
      mesh.setPositions(positions);mesh.setColors32(colors);mesh.update();
      mesh.primitive[0].count=n*6;
      drawn=n;entity.enabled=n>0;
    },
  };
}
