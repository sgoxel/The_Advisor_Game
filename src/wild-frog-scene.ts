import type * as pc from "playcanvas";
import {sourceToLonLat} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {createWildFrogPreview} from "./wild-frog-preview.ts";
import {wildFrogChorusNearFocus} from "./world-wild-frogs.ts";

/** Camera position only culls the presentation of an already-resolved chorus. */
export function createWildFrogScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const preview=createWildFrogPreview(app,parent,frame);
  let shown=false,lastX=NaN,lastZ=NaN,lastHeight=NaN,chorus:ReturnType<typeof wildFrogChorusNearFocus>=null,
    tier:"hero"|"close"="hero",lastTick=NaN;
  return {
    update(detail:boolean,x:number,z:number,halfHeightM:number,tick:number){
      if(!detail){
        if(shown) preview.update(null,false,tick,tier);
        shown=false;
        return;
      }
      if(shown && x===lastX && z===lastZ && halfHeightM===lastHeight && tick===lastTick) return;
      if(!shown || x!==lastX || z!==lastZ || halfHeightM!==lastHeight){
        chorus=wildFrogChorusNearFocus(sourceToLonLat(x,z),halfHeightM);
        lastX=x;lastZ=z;lastHeight=halfHeightM;
      }
      shown=true;lastTick=tick;
      tier=halfHeightM<=5?"hero":"close";
      preview.update(chorus,chorus!==null,tick,tier);
    },
    evidence:()=>({tier,animals:preview.evidence().map(({code,position,action,bearing,liftM})=>
      ({code,position,action,bearing,liftM}))}),
  };
}
