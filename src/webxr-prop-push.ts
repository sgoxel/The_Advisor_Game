import type {VrGrip} from "./webxr-inspection-input.ts";
// Verified right-layout A at index 4 in the immersive-web input profiles
// registry. Use the exact leading profile, never a generic fallback.
const rightAProfiles=new Set(["oculus-touch-v2","oculus-touch-v3","meta-quest-touch-plus","meta-quest-touch-plus-v2"]);
function rightA(grip:VrGrip|undefined):boolean|undefined {
 if(grip?.side!=="right"||grip.source.handedness!=="right"||!rightAProfiles.has(grip.source.profiles[0]))return;
 const pad=grip.source.gamepad,button=pad?.buttons[4];
 if(pad?.mapping!=="xr-standard"||!pad.connected||!button||typeof button.pressed!=="boolean")return;
 return button.pressed;
}
export const supportsVrPropPush=(grip:VrGrip|undefined)=>rightA(grip)!==undefined;
/** A fresh release then rising edge for the same admitted native input
 * source. A held button during tracking loss, menu or session entry never
 * becomes a new action. Leases also invalidate deferred impulse on loss. */
export function createVrPropPushEdge(){
 let source:XRInputSource|undefined,released=false,epoch=0;
 function reset(){source=undefined;released=false;epoch++;}
 return {reset,sample(grip:VrGrip|undefined,enabled:boolean):(()=>boolean)|undefined{
  const down=rightA(grip);
  if(!enabled||!grip||down===undefined){reset();return;}
  if(source!==grip.source){reset();source=grip.source;}
  if(!down){released=true;return;}
  if(!released)return;
  released=false;
  const current=source,issued=++epoch;
  return ()=>source===current&&epoch===issued;
 }};
}
