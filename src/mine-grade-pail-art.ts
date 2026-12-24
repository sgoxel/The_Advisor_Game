import type {MedievalWorldPropBuilder} from './medieval-world-prop-recipes.ts';
import {SHALLOW_WATER_PAIL as pail,mineGradeBottom} from './mine-grade-rack.ts';
type P=readonly [number,number,number];type Band=0|1|2;
// One integral barrel-like timber hull with hollow top/floor and one closed
// arch handle. Only the sole conforms to the surveyed plane; all upper rings
// remain level and upright. No ground, collider or route is modified.
const STOCK_HEIGHT=.46,level=pail.grade*pail.depthM*(.5+.33)+.008;
const above=(y:number)=>-.5+(level+(y+.5)*STOCK_HEIGHT)/pail.heightM;
const rings=[[-.5,.33],[-.44,.341],[-.38,.352],[.18,.433],[.25,.445],[.25,.37],[-.39,.30]] as const;
export function buildMineGradePail(b:MedievalWorldPropBuilder,v:number){
 const timber:P=v===0?[151,111,70]:[126,91,57],grain:P=[121,84,52],inner:P=[113,82,51],iron:P=[78,82,79],rim:P=[91,94,86];
 const at=(j:number,k:number):P=>{const [y,r]=rings[j],theta=(k%8)*Math.PI/4,x=r*Math.cos(theta),z=r*Math.sin(theta);return [x,j===0?mineGradeBottom(pail,z):above(y),z];};
 const tri=(a:P,c:P,d:P,t:P,band:Band)=>b.quad(a,c,d,d,t,band);
 for(let j=0;j<6;j++)for(let k=0;k<8;k++){
  const color=j===1||j===3?iron:j===4?rim:j===5?inner:j===2&&k%3===0?grain:timber;
  b.quad(at(j,k),at(j+1,k),at(j+1,k+1),at(j,k+1),color,j===1||j===3||j===4?1:0);
 }
 for(let k=0;k<8;k++){tri([0,mineGradeBottom(pail,0),0],at(0,k),at(0,k+1),inner,0);tri([0,above(-.39),0],at(6,k+1),at(6,k),inner,0);}
 const offsets=[[-.013,-.018],[.013,-.018],[.013,.018],[-.013,.018]] as const;
 const arch=(j:number,k:number):P=>{const [dr,z]=offsets[k%4],theta=j*Math.PI/8;return [(.415+dr)*Math.cos(theta),above(.14+(.345+dr)*Math.sin(theta)),z];};
 for(let j=0;j<8;j++)for(let k=0;k<4;k++)b.quad(arch(j,k),arch(j+1,k),arch(j+1,k+1),arch(j,k+1),iron,1);
 tri(arch(0,0),arch(0,1),arch(0,2),iron,1);tri(arch(0,0),arch(0,2),arch(0,3),iron,1);
 tri(arch(8,0),arch(8,2),arch(8,1),iron,1);tri(arch(8,0),arch(8,3),arch(8,2),iron,1);
}
