import type * as pc from "playcanvas";
import { sourceToLonLat } from "./planet.ts";
import type { LocalRenderFrame } from "./render-frame.ts";
import { createWildDuckPreview } from "./wild-duck-preview.ts";
import { wildDuckRaftNearFocus } from "./world-wild-ducks.ts";

/** The scene only selects presentation; the lake registry and Fantasy Tick
 * remain the sole inputs to animal identities and live locations. */
export function createWildDuckScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const preview=createWildDuckPreview(app,parent,frame);
  let loaded=false, lastX=0,lastZ=0,lastHeight=0,raft:ReturnType<typeof wildDuckRaftNearFocus>=null,
    tier:"hero"|"close"="hero";
  return {
    update(detail:boolean,x:number,z:number,halfHeightM:number,tick:number) {
      if(!detail) {
        if(loaded) preview.update(null,false,tick,tier);
        loaded=false;
        return;
      }
      if(!loaded || x!==lastX || z!==lastZ || halfHeightM!==lastHeight) {
        raft=wildDuckRaftNearFocus(sourceToLonLat(x,z),halfHeightM);
        lastX=x;lastZ=z;lastHeight=halfHeightM;
      }
      loaded=true;
      tier=halfHeightM<=14?"hero":"close";
      preview.update(raft,raft!==null,tick,tier);
    },
    evidence:()=>({tier,animals:preview.evidence().map(({code,position,action,bearing})=>({code,position,action,bearing}))}),
  };
}
