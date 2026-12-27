/** Coherent first terrain and the timeout dismissal are deliberately not
 * substitutes for the authoritative initial-world-ready contract. */
export type BootGameplayState=Readonly<{
 genuineReady:boolean;rendererReady:boolean;shellHealthy:boolean;pageAvailable:boolean;
 overlayHidden:boolean;overlayDone:boolean;overlayOpacity:number;overlayPointerEvents:string;
}>;
export function bootGameplayReady(s:BootGameplayState):boolean {
 return s.genuineReady&&s.rendererReady&&s.shellHealthy&&s.pageAvailable&&
  (s.overlayHidden||s.overlayDone&&s.overlayOpacity===0&&s.overlayPointerEvents==="none");
}
/** A held key from the blocked boot cannot spring into gameplay on a repeat.
 * A fresh ordinary keydown after reopening is always a new gesture. */
export function createBootInputGate(){
 const blockedKeys=new Set<string>();
 return {blocks(ready:boolean,eventType:string,code?:string,repeat=false){
  if(eventType==="keyup"&&code){blockedKeys.delete(code);return !ready;}
  if(eventType==="keydown"&&code){
   if(!ready){blockedKeys.add(code);return true;}
   if(!repeat){blockedKeys.delete(code);return false;}
   return blockedKeys.has(code);
  }
  return !ready;
 }};
}

/** Unsupported idle VR controls remain absent. An existing session or pending
 * cancellation must still expose its exit when the world becomes unavailable. */
export function bootVrControlVisible(gameplayReady:boolean,xrAvailable:boolean,sessionExit:boolean):boolean{
 return sessionExit||gameplayReady&&xrAvailable;
}
