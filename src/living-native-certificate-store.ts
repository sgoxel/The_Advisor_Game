/** Local immutable native route certificates share the existing foundation cache.
 * This is an optimization, not a second authority or live actor store. */
import { foundationBytes, foundationDigest, foundationCache, type FoundationCache, type FoundationKey, type FoundationCodec } from "./foundation-cache.ts";
export type NativeCertificateStore<T,Owner> = Readonly<{
  load(owner:Owner):Promise<T|undefined>;
  save(owner:Owner,certificate:T):Promise<boolean>;
}>;
const MAX_CERTIFICATE_BYTES=16*1024;
export function createNativeCertificateStore<T,Owner>(
  seed:string, family:string, revision:string,
  ownerKey:(owner:Owner)=>string, validate:(value:unknown,owner:Owner)=>value is T,
  cache:FoundationCache=foundationCache(),
):NativeCertificateStore<T,Owner>|undefined {
  if(!cache.durable||!revision||!seed||!family)return undefined;
  const key=(owner:Owner):FoundationKey=>({seed, family:`${family}/${encodeURIComponent(ownerKey(owner))}`,version:revision});
  // Validate bounded schema before canonical serialization/digest. The same
  // JSON bytes and digest are preserved, and the ledger verifies byte count.
  function codec(owner:Owner):FoundationCodec<T>{return {measure(value){
    if(!validate(value,owner))throw Error("Invalid immutable native certificate");
    const bytes=foundationBytes(value);if(bytes<=0||bytes>MAX_CERTIFICATE_BYTES)throw Error("Certificate size limit");
    return {bytes,digest:foundationDigest(value)};
  }};}
  return {
    async load(owner){try{return await cache.load<T>(key(owner),undefined,codec(owner));}catch{return undefined;}},
    async save(owner,certificate){try{return await cache.save(key(owner),certificate,codec(owner));}catch{return false;}},
  };
}
