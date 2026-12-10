import {TIME_SCALE} from "./clock.ts";
import {DOG_SNIFF_TICKS,DOG_WALK_MPS,dogNativeWalkAt,dogPresentationAtDistance,dogWalkStart,dogWalkTicks,
  type DogAction,type DomesticDog} from "./domestic-dog.ts";
import {advanceFocusRoute,metricCursorAt,prepareMetricRoute,type FocusFootprint,type MetricRouteCursor,
  type MetricRoutePoint} from "./focus-locomotion.ts";

/** Carries the presentation of an existing certified dog walk. Nothing here
 * decides which dogs exist, changes the clock, or writes to the campaign. */
export function trackDogWalk(dog:DomesticDog,start:number,project:(v:{x:number;z:number})=>MetricRoutePoint) {
  const nativeTicks=dogWalkTicks(dog), nodes=dog.lane, last=nodes.length-1, length=nodes[last].distance;
  const points=nodes.map(project);
  const paths=[prepareMetricRoute(points),prepareMetricRoute(points.slice().reverse())] as const;
  if(paths[0].segmentLengthsM.length!==last) return null;
  const rates=paths.map((route,dir)=>route.segmentLengthsM.map((m,i)=>{
    const a=dir?last-i-1:i, native=nodes[a+1].distance-nodes[a].distance, ratio=m/native;
    return {nearMps:DOG_WALK_MPS*ratio,farMps:length/nativeTicks*TIME_SCALE*ratio};
  }));
  let tick=start, native=dogNativeWalkAt(dog,start), action=native.action, distance=native.distance, inside=false;
  let sniffUntil=action==="sniff"?start+nativeTicks+DOG_SNIFF_TICKS-native.t:0;
  let nextWalk=nextDeparture();
  function nextDeparture(){
    const {second,day}=native;
    const morning=dogWalkStart(dog,day,"morning"), afternoon=dogWalkStart(dog,day,"afternoon");
    return tick+((second<morning?morning:second<afternoon?afternoon:86400+dogWalkStart(dog,day+1,"morning"))-second);
  }
  function atDistance(dir:0|1,d:number){
    if(d===0) return metricCursorAt(paths[dir],0,inside);
    if(d>=length) return metricCursorAt(paths[dir],paths[dir].lengthM,inside);
    let a=0,b=last;
    const along=(i:number)=>dir?length-nodes[last-i].distance:nodes[i].distance;
    while(b-a>1){const mid=(a+b)>>>1;if(along(mid)<=d)a=mid;else b=mid;}
    const at=(d-along(a))/(along(b)-along(a));
    return metricCursorAt(paths[dir],paths[dir].prefixM[a]+paths[dir].segmentLengthsM[a]*at,inside);
  }
  function move(out:DogAction,d:number,seconds:number,area?:FocusFootprint) {
    const dir=out==="returning"?1:0, route=paths[dir];
    const cursor=advanceFocusRoute(route,atDistance(dir,dir?length-d:d),seconds,i=>rates[dir][i],area);
    return {cursor,distance:toDistance(dir,cursor)};
  }
  function toDistance(dir:0|1,c:MetricRouteCursor) {
    if(c.segment===last)return dir?0:length;
    const i=dir?last-c.segment:c.segment;
    const t=c.segmentDistanceM/paths[dir].segmentLengthsM[c.segment];
    return nodes[i].distance+(nodes[i+(dir?-1:1)].distance-nodes[i].distance)*t;
  }
  const read=()=>dogPresentationAtDistance(dog,distance,action);
  function matchesNative(){
    return action===native.action&&Math.abs(distance-native.distance)<1e-7&&
      (action!=="sniff"||sniffUntil===tick+nativeTicks+DOG_SNIFF_TICKS-native.t);
  }
  return {
    read,matchesNative,
    extentM:Math.max(...points.map(p=>Math.hypot(p.eastM,p.northM))),
    step(nextTick:number,area?:FocusFootprint){
      if(!Number.isSafeInteger(nextTick)||nextTick<tick)throw new RangeError("Dog walk cannot rewind");
      while(tick<nextTick) {
        if(!area&&matchesNative()){
          native=dogNativeWalkAt(dog,tick=nextTick);
          action=native.action;distance=native.distance;inside=false;nextWalk=nextDeparture();
          if(action==="sniff")sniffUntil=tick+nativeTicks+DOG_SNIFF_TICKS-native.t;
          break;
        }
        if(action==="home"&&nextWalk>tick) {
          tick=Math.min(nextTick,nextWalk);
        } else {
          if(action==="outbound"||action==="returning"){
            const moved=move(action,distance,1/TIME_SCALE,area);
            inside=moved.cursor.insideFocus;distance=moved.distance;
          }
          tick++;
        }
        native=dogNativeWalkAt(dog,tick);
        if(action==="outbound"&&distance===length){
          action="sniff";sniffUntil=tick+DOG_SNIFF_TICKS;
        } else if(action==="sniff"&&tick>=sniffUntil){
          action="returning";
        } else if(action==="returning"&&distance===0){
          action="home";nextWalk=nextDeparture();
        } else if(action==="home"&&tick===nextWalk) {
          action="outbound";nextWalk=nextDeparture();
        }
      }
    },
  };
}
