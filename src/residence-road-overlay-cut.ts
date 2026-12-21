export type ClipVertex = Readonly<{x:number;z:number;w:readonly [number,number,number]}>;

const blend=(a:ClipVertex,b:ClipVertex,t:number):ClipVertex=>({
  x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
  w:[a.w[0]+(b.w[0]-a.w[0])*t,a.w[1]+(b.w[1]-a.w[1])*t,a.w[2]+(b.w[2]-a.w[2])*t],
});

function split(poly:readonly ClipVertex[],signed:(p:ClipVertex)=>number){
  const inside:ClipVertex[]=[],outside:ClipVertex[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i], b=poly[(i+1)%poly.length],d=signed(a),e=signed(b);
    (d>=0?inside:outside).push(a);
    if((d<0&&e>0)||(d>0&&e<0)){
      const hit=blend(a,b,d/(d-e));
      inside.push(hit);outside.push(hit);
    }else if(d<0&&e===0)outside.push(b);
    else if(d===0&&e<0)outside.push(a);
  }
  return {inside,outside};
}

/** Remove only the portion inside the bounds; retain barycentric weights to
 * reconstruct precise original height, color and UVs on the remaining faces.
 * This operates on a tagged visual triangle, never collision geometry. */
export function cutRoadInsideRoom(
  triangle:readonly [Readonly<{x:number;z:number}>,Readonly<{x:number;z:number}>,Readonly<{x:number;z:number}>],
  room:Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>,
):readonly (readonly ClipVertex[])[]|undefined{
  const {minX,maxX,minZ,maxZ}=room;
  if(![minX,maxX,minZ,maxZ,...triangle.flatMap(p=>[p.x,p.z])].every(Number.isFinite)||
     minX>=maxX||minZ>=maxZ)return;
  let candidate:ClipVertex[]=triangle.map((p,i)=>({...p,w:[i===0?1:0,i===1?1:0,i===2?1:0]}));
  const exterior:ClipVertex[][]=[];
  for(const edge of [(p:ClipVertex)=>p.x-minX,(p:ClipVertex)=>maxX-p.x,
                     (p:ClipVertex)=>p.z-minZ,(p:ClipVertex)=>maxZ-p.z]){
    const a=split(candidate,edge);
    if(a.inside.length<3)return; // No part inside all four bounds; preserve original triangle.
    if(a.outside.length>=3)exterior.push(a.outside);
    candidate=a.inside;
  }
  return exterior;
}
