import type {InspectionKeys} from "./inspection-locomotion.ts";

const movementCodes=new Set(["KeyW","KeyA","KeyS","KeyD","ShiftLeft","ShiftRight","AltLeft","AltRight","Space"]);

// Session-owned, no listeners. The page calls this only for the focused canvas
// holding pointer lock; loss of either clears both held keys and queued edges.
export function createInspectionInput() {
  const held=new Set<string>();
  let jumpPressed=false;
  return {
    get active(){return held.size>0||jumpPressed;},
    down(code:string,repeat:boolean){
      if(!movementCodes.has(code))return false;
      // Repeats after a focus change cannot restart old held input.
      if(repeat)return true;
      if(code==="Space"&&!held.has(code))jumpPressed=true;
      held.add(code);
      return true;
    },
    up(code:string){held.delete(code);},
    clear(){held.clear();jumpPressed=false;},
    sample():InspectionKeys{
      const snapshot={forward:held.has("KeyW"),back:held.has("KeyS"),
        left:held.has("KeyA"),right:held.has("KeyD"),
        sprint:held.has("ShiftLeft")||held.has("ShiftRight"),
        crouch:held.has("AltLeft")||held.has("AltRight"),jumpPressed};
      jumpPressed=false;
      return snapshot;
    }
  };
}
