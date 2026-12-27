// Original low-poly controller-grip silhouette. One mesh per side:
// wrist, palm, four bent fingers and a thumb. No finger pose estimation.
type V=readonly[number,number,number];
export function gripHandGeometry(side:"left"|"right"){
 const positions:number[]=[],normals:number[]=[];
 const sign=side==="left"?-1:1;
 const quad=(a:V,b:V,c:V,d:V)=>{
  for(const [u,v,w] of [[a,b,c],[a,c,d]]){const A=v.map((x,i)=>x-u[i]),B=w.map((x,i)=>x-u[i]),n=[A[1]*B[2]-A[2]*B[1],A[2]*B[0]-A[0]*B[2],A[0]*B[1]-A[1]*B[0]],L=Math.hypot(...n);if(L<1e-9)continue;
   for(const p of [u,v,w]){positions.push(...p);normals.push(...n.map(x=>x/L));}
  }
 };
 // Eight-sided rounded-square cross-section, three rings along local -Z.
 // Ends are capped; outward winding and explicit normals for shared material.
 function digit(x:number,y:number,z:number,w:number,h:number,d:number,bend=0){
  const ring=(j:number,i:number):V=>{const a=i*Math.PI/4,c=Math.cos(a),s=Math.sin(a),t=j===0?.76:j===2?.70:1;
   return [x+c*w*.5*t,y+s*h*.5*t+(j===2?bend:0),z+(j-1)*d/2];};
  for(let j=0;j<2;j++)for(let i=0;i<8;i++)quad(ring(j,i),ring(j,(i+1)%8),ring(j+1,(i+1)%8),ring(j+1,i));
  for(let i=1;i<7;i++){const A=ring(0,0),B=ring(0,i+1),C=ring(0,i);quad(A,B,C,C);
   const X=ring(2,0),Y=ring(2,i),Z=ring(2,i+1);quad(X,Y,Z,Z);}
 }
 digit(0,-.004,.012,.080,.043,.095);
 digit(0,-.006,.072,.052,.036,.045);
 for(const [i,x] of [-.029,-.011,.008,.026].entries())digit(x,-.006,-.042,.020,.026,i===1||i===2?.068:.056,.016);
 digit(sign*.043,-.005,-.015,.026,.035,.054,.009);
 return {positions,normals,triangles:positions.length/9};
}
