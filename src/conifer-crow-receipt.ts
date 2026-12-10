/** Canonical byte order for only the immutable native collision layers.
 * Bounds and layer boundaries are encoded. Mathematical signed zero is the
 * sole normalisation; no coordinate is quantised or inferred from the camera. */
const layers=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
type NativeGeometry={positions?:unknown;indices?:unknown};
type CrowReply={
 kind?:unknown;tile?:{key?:unknown;size?:unknown;level?:unknown;minX?:unknown;minZ?:unknown};
 natural?:{replaced?:unknown;leaves?:unknown;samples?:unknown};
 data?:Partial<Record<typeof layers[number],NativeGeometry>>;
};
export function crowReceiptBytes(reply:CrowReply):Uint8Array<ArrayBuffer>|null{
 const q=reply.tile,g=reply.data,n=reply.natural;
 if(reply.kind!=="detail"||!q||!g?.terrain||typeof q.key!=="string"||q.key.length>160||
   !((q.size===2&&q.level===17)||(q.size===4&&q.level===16))||!Number.isSafeInteger(q.minX)||!Number.isSafeInteger(q.minZ)||
   typeof n?.replaced!=="boolean"||!Number.isSafeInteger(n.leaves)||!Number.isSafeInteger(n.samples))return null;
 const header=new TextEncoder().encode(JSON.stringify(["corridor-native:v1",q.key,q.level,q.size,q.minX,q.minZ,n.replaced,n.leaves,n.samples]));
 let size=4+header.length;
 const captured=[];
 for(const name of layers){
  const v=g[name];
  if(!v){captured.push(null);size+=8;continue;}
  const p=v.positions,i=v.indices;
  if(!(p instanceof Float32Array)||!(i instanceof Uint32Array)||p.length%3||i.length%3||
    (name==="terrain"&&(!p.length||!i.length))||
    (size+=8+p.byteLength+i.byteLength)>1024*1024)return null;
  if(p.some(x=>!Number.isFinite(x))||i.some(x=>x>=p.length/3))return null;
  captured.push({p,i});
 }
 const bytes=new Uint8Array(size),w=new DataView(bytes.buffer);
 w.setUint32(0,header.length,true);bytes.set(header,4);let pos=4+header.length;
 for(const v of captured){
  w.setUint32(pos,v?.p.length??0,true);w.setUint32(pos+4,v?.i.length??0,true);pos+=8;
  if(!v)continue;
  for(const x of v.p){w.setFloat32(pos,x===0?0:x,true);pos+=4;}
  for(const i of v.i){w.setUint32(pos,i,true);pos+=4;}
 }
 return bytes;
}

type Status="pending"|"match"|"mismatch";
export function createCrowReceiptTracker(expected:Readonly<Record<string,string>>,digest:(bytes:Uint8Array<ArrayBuffer>)=>Promise<string>){
 const state=new Map<string,{status:Status}>();
 return {
  observes(key:string){return Object.hasOwn(expected,key);},
  observe(key:string,reply:CrowReply,sourceMatches:boolean){
    if(!Object.hasOwn(expected,key))return;
    const token:{status:Status}={status:"pending"};state.set(key,token);
    const raw=sourceMatches&&reply.tile?.key===key?crowReceiptBytes(reply):null;
    if(!raw){token.status="mismatch";return;}
    const compare=()=>digest(raw);
    void Promise.resolve().then(compare).then(hash=>{
      if(state.get(key)===token)token.status=hash===expected[key]?"match":"mismatch";
    },()=>{if(state.get(key)===token)token.status="mismatch";});
  },
  allows(key:string){return state.get(key)?.status==="match"&&![...state.values()].some(s=>s.status==="mismatch");},
  evidence(){return {matched:[...state.values()].filter(x=>x.status==="match").length,
    mismatched:[...state.entries()].filter(([,x])=>x.status==="mismatch").map(([key])=>key),required:Object.keys(expected).length};}
 };
}
