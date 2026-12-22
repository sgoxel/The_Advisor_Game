import {buildMedievalVesselVariant} from "./medieval-prop-vessel-variants.ts";
import {buildMedievalWoodVariant} from "./medieval-prop-wood-variants.ts";
import * as pc from "playcanvas";

export type MedievalPropKind="crate"|"loadedCrate"|"barrel"|"vase"|"bowl"|"plate"|"table"|"chair"|"stool";
type Colour=readonly [number,number,number];
type XYZ=readonly [number,number,number];


export function makeMedievalPropGeometry(kind:MedievalPropKind,variant=0){
 const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[];
 function quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,colour:Colour, tex:number=0){
  const [dx,dy,dz]=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], [ex,ey,ez]=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
  const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex,l=Math.hypot(nx,ny,nz)||1;
  if(!nx&&!ny&&!nz){
   if(a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2])quad(d,a,c,c,colour,tex);
   return;
  }
  const span=.315, u0=tex*.333+0.009,u1=u0+span;
  const uv=[[u0,.025],[u1,.025],[u1,.975],[u0,.975]];
  const ps=[a,b,c,d];
  const emitted=c.every((v,i)=>v===d[i])?[0,1,2]:[0,1,2,0,2,3];
  for(const i of emitted){positions.push(...ps[i]);normals.push(nx/l,ny/l,nz/l);uvs.push(...uv[i]);colors.push(...colour,255);}
 }
 function box(cx:number,cy:number,cz:number,w:number,h:number,d:number,k:Colour,tex=0){
  const x=cx-w/2,X=cx+w/2,y=cy-h/2,Y=cy+h/2,z=cz-d/2,Z=cz+d/2;
  quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],k,tex);quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z],k,tex);
  quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],k,tex);quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],k,tex);
  quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],k,tex);quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],k,tex);
 }
 function pot(rings:readonly (readonly [number,number])[],segments:number,material:(side:number,ring:number)=>[Colour,number]){
  const p=(r:number,i:number):XYZ=>{const t=2*Math.PI*i/segments;return [rings[r][1]*Math.cos(t),rings[r][0],rings[r][1]*Math.sin(t)];};
  for(let r=0;r<rings.length-1;r++)for(let i=0;i<segments;i++){
   const [k,t]=material(i,r);quad(p(r,i+1),p(r,i),p(r+1,i),p(r+1,i+1),k,t);
  }
 }
 if(kind==="crate"||kind==="loadedCrate"||kind==="chair"||kind==="table"||kind==="stool"){
  buildMedievalWoodVariant({box,pot},kind==="stool"?"chair":kind,kind==="stool"?1:variant);
 } else {
  buildMedievalVesselVariant({box,pot},kind,variant);
 }
 return {positions,normals,uvs,colors};
}
export function createMedievalPropMesh(device:pc.GraphicsDevice,kind:MedievalPropKind,variant=0){
 const {positions,normals,uvs,colors}=makeMedievalPropGeometry(kind,variant),mesh=new pc.Mesh(device);
 mesh.setPositions(positions);mesh.setNormals(normals);mesh.setUvs(0,uvs);mesh.setColors32(colors);mesh.update(pc.PRIMITIVE_TRIANGLES);
 return mesh;
}

/** Shared 96x32 maps: wood, metal and ceramic; tangent-space RGB normals.
 * No fetch, separate texture per item, or per-frame update. */
export function createMedievalPropSurface(device:pc.GraphicsDevice){
 const w=96,h=32;
 const make=(name:string,srgb:boolean)=>new pc.Texture(device,{name,width:w,height:h,
  format:srgb?pc.PIXELFORMAT_SRGBA8:pc.PIXELFORMAT_RGBA8,mipmaps:true,
  minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,magFilter:pc.FILTER_LINEAR,
  addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
 const albedo=make("Shared prop albedo",true),normal=make("Shared prop surface normal",false),
  a=albedo.lock() as Uint8Array,n=normal.lock() as Uint8Array;
 function height(x:number,y:number,t:number){
  const u=x/32,v=y/32,tau=Math.PI*2;
  if(t===0)return .48*Math.sin(tau*(u*7+.14*Math.sin(v*tau)))+.24*Math.sin(tau*(u*13+v*.75));
  if(t===1)return .18*Math.sin(tau*(u*9+v*3))+.17*Math.sin(tau*(u*3-v*9));
  return .24*Math.sin(tau*v*8)+.08*Math.sin(tau*(u*3+v*5));
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const t=Math.floor(x/32),u=x%32,i=(y*w+x)*4,z=height(u,y,t);
  const shade=Math.round(225+23*z);
  a.set([shade,shade,shade,255],i);
  const dx=(height(u-1,y,t)-height(u+1,y,t))*.24,
   dy=(height(u,y-1,t)-height(u,y+1,t))*.24,len=Math.hypot(dx,dy,1);
  n.set([Math.round(127.5+dx*127.5/len),Math.round(127.5+dy*127.5/len),Math.round(127.5+127.5/len),255],i);
 }
 albedo.unlock();normal.unlock();
 const material=new pc.StandardMaterial();
 material.diffuseVertexColor=true;material.diffuseMap=albedo;material.normalMap=normal;material.bumpiness=.7;
 material.shininess=36;material.update();
 return {material,dispose(){material.destroy();albedo.destroy();normal.destroy();}};
}
