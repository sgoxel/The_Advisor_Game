/** Session tooling only; no persisted capability or simulated door state. */
export function createDebugMode(){
  let enabled=false;
  const listeners=new Set<(enabled:boolean)=>void>();
  return {
    get enabled(){return enabled;},
    setEnabled(next:boolean){
      if(next===enabled)return;
      enabled=next;
      for(const receive of listeners)receive(next);
    },
    subscribe(receive:(enabled:boolean)=>void){
      listeners.add(receive);
      return ()=>listeners.delete(receive);
    },
  };
}
export const debugMode=createDebugMode();

/** Only authorization is overridden. Real portal, reach, loaded geometry
 * and ordinary collision constraints are independent of Debug Mode. */
export function inspectDoorMode(allowed:boolean,debug:boolean,realPortal:boolean){
  return !realPortal?"denied":allowed?"normal":debug?"debug":"denied";
}
/** Do not strand a camera already inside a debug-only room. The exception
 * lasts only long enough to use that same opening in the outward direction. */
export function holdTemporaryDoor(usedDebug:boolean,debug:boolean,withinRoomOrApproach:boolean,insideSide:boolean){
  return withinRoomOrApproach&&(!usedDebug||debug||insideSide);
}
