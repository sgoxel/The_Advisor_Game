import test from "node:test";
import assert from "node:assert/strict";
import {matchFailedResidentialFrontages,roadFrontageSearchWindows,type FailedFrontageOwner,type SpareFrontageParcel,type FrontageEvidence} from "../src/residential-frontage-repair.ts";
const owner=(i:number,overrides:Partial<FailedFrontageOwner>={}):FailedFrontageOwner=>({ownerId:`synthetic/RESIDENT/${i}`,homeId:`synthetic/RESIDENCE/${i}`,index:i,status:"native-refused",protected:false,gardenResolved:false,...overrides});
const parcel=(i:number,reserved=false):SpareFrontageParcel=>({ordinal:i,id:`synthetic/SPARE/${i}`,reserved});
const proof=(o:FailedFrontageOwner,p:SpareFrontageParcel,overrides:Partial<FrontageEvidence>={}):FrontageEvidence=>({ownerId:o.ownerId,homeId:o.homeId,parcelId:p.id,centre:{x:p.ordinal+1,z:1},door:{x:p.ordinal+1,z:2},yaw:0,publicClear:true,guardClear:true,baselineClear:true,footprintClear:true,groundClear:true,localTangent:true,approachClear:true,...overrides});
test("synthetic failed-only repair is order-independent and uses only explicitly validated unclaimed frontage",()=>{
 const os=[owner(75),owner(33)], ps=[parcel(2),parcel(0,true),parcel(1)];
 const validate=(o:FailedFrontageOwner,p:SpareFrontageParcel)=>proof(o,p);
 const a= matchFailedResidentialFrontages(os,ps,validate),b=matchFailedResidentialFrontages([...os].reverse(),[...ps].reverse(),validate);
 assert.deepEqual(a,b);assert.deepEqual(a.map(r=>r.kind==="admitted"?[r.owner.index,r.parcel.ordinal]:null),[[33,1],[75,2]]);
});
test("synthetic existing lawful, unknown, protected, garden and reserved never get a replacement",()=>{
 const os=[owner(1,{status:"lawful"}),owner(2,{status:"unknown"}),owner(3,{protected:true}),owner(4,{gardenResolved:true}),owner(5)];
 const result=matchFailedResidentialFrontages(os,[parcel(0,true)],()=>assert.fail("no eligible parcel"));
 assert.deepEqual(result.map(r=>r.kind==="unresolved"?r.reason:null),["incompatible-owner","incompatible-owner","incompatible-owner","incompatible-owner","no-legal-parcel"]);
});
test("synthetic false, foreign, degenerate proof and duplicate coordinate rejected",()=>{
 const os=[owner(1),owner(2)],ps=[parcel(0),parcel(1),parcel(2),parcel(3),parcel(4)];
 const result=matchFailedResidentialFrontages(os,ps,(o,p,prior)=>{
  if(p.ordinal===0)return proof(o,p,{ownerId:"foreign"});
  if(p.ordinal===1)return proof(o,p,{door:{x:2,z:1}});
  // Malformed runtime evidence must fail even when all other facts are true.
  if(p.ordinal===2)return {...proof(o,p),approachClear:false} as unknown as FrontageEvidence;
  if(o.index===2)return proof(o,p,{centre:prior[0].centre});
  return proof(o,p);
 });
 assert.deepEqual(result.map(r=>r.kind==="admitted"?[r.owner.index,r.parcel.ordinal]:[r.owner.index,r.reason]),[[1,3],[2,"no-legal-parcel"]]);
});
test("synthetic malformed or duplicate roster fails closed",()=>{
 assert.throws(()=>matchFailedResidentialFrontages([owner(1),owner(1)],[parcel(0)],()=>undefined));
 assert.throws(()=>matchFailedResidentialFrontages([owner(1)],[parcel(0),parcel(0)],()=>undefined));
});
test("synthetic second pass never consumes first-pass reserved ordinal",()=>{
 const os=[owner(2),owner(4)],ps=[parcel(0,true),parcel(1,true),parcel(2)];
 const r=matchFailedResidentialFrontages(os,ps,(o,p)=>proof(o,p));
 assert.deepEqual(r.map(x=>x.kind==="admitted"?x.parcel.ordinal:x.reason),[2,"no-legal-parcel"]);
});
test("synthetic macro segment clipping limits a long diagonal to local corridor windows",()=>{
 const bounds={minX:-10,maxX:10,minZ:-10,maxZ:10},rows=roadFrontageSearchWindows({x:-1000,z:-1000},{x:1000,z:1000},bounds,1,3);
 assert(rows.length>1&&rows.length<15);
 for(const r of rows){assert(r.minX>=-10&&r.maxX<=10&&r.minZ>=-10&&r.maxZ<=10);assert(r.maxX-r.minX<=5&&r.maxZ-r.minZ<=5);}
 assert(rows.some(r=>r.minX<=0&&r.maxX>=0&&r.minZ<=0&&r.maxZ>=0));
 assert.deepEqual(roadFrontageSearchWindows({x:-1000,z:30},{x:1000,z:30},bounds,1,3),[]);
 assert.throws(()=>roadFrontageSearchWindows({x:0,z:0},{x:1,z:1},bounds,1,0));
});
