import type {InspectionKeys} from "./inspection-locomotion.ts";

export function touchInspectionPhone(coarse: boolean, points: number, screenWidth: number, screenHeight: number, touchEvents = false) {
  const shortSide = Math.min(screenWidth, screenHeight);
  // Some WebKit touch surfaces expose Touch Events and a coarse pointer
  // while reporting zero maxTouchPoints. Primary coarse remains required.
  return coarse && (points > 0 || touchEvents) && shortSide > 0 && shortSide <= 600;
}

type Action = "sprint" | "jump" | "crouch";
export function createTouchInspectionInput() {
  let strafe = 0, forward = 0, jumpPressed = false;
  const held = new Map<number, Action>();
  return {
    get active() { return !!(strafe || forward || jumpPressed || held.size); },
    stick(x: number, y: number) {
      const r = Math.hypot(x, y);
      const gain = Number.isFinite(r) && r > .14 ? Math.min(1, (r - .14) / .86) / r : 0;
      strafe = gain ? x * gain : 0; forward = gain ? -y * gain : 0;
    },
    down(id: number, action: Action) {
      if (held.has(id)) return;
      if (action === "jump" && ![...held.values()].includes("jump")) jumpPressed = true;
      held.set(id, action);
    },
    up(id: number) { held.delete(id); },
    clear() { strafe=forward=0; held.clear(); jumpPressed=false; },
    sample(): InspectionKeys {
      const actions = [...held.values()];
      const keys = {forward:forward>0,back:forward<0,left:strafe<0,right:strafe>0,
        analog:{forward,strafe},sprint:actions.includes("sprint"),crouch:actions.includes("crouch"),jumpPressed};
      jumpPressed=false;
      return keys;
    },
  };
}

// This HUD is not a full-screen input shield: native dialogs and other
// controls retain their hitboxes, and only right-half canvas drags look.
export function mountTouchInspection(canvas: HTMLCanvasElement, input: ReturnType<typeof createTouchInspectionInput>,
  canUse: () => boolean, look: (dx: number, dy: number) => void) {
  const hud=document.createElement("section");
  hud.id="inspection-touch";hud.hidden=true;hud.setAttribute("aria-label","First-person touch controls");
  const pad=document.createElement("div");pad.className="inspection-touch-stick";
  pad.setAttribute("aria-label","Move");pad.setAttribute("data-touch-control","move");
  const knob=document.createElement("span");knob.textContent="✥";pad.append(knob);
  const actions=document.createElement("div");actions.className="inspection-touch-actions";
  hud.append(pad,actions);document.body.append(hud);
  let moving:number|undefined, looking:number|undefined, lastX=0,lastY=0;
  const buttonOwners=new Map<HTMLButtonElement,number>();
  function capture(element:HTMLElement,event:PointerEvent){
    if(event.pointerType!=="touch"||hud.hidden||!canUse())return false;
    try{element.setPointerCapture(event.pointerId);}catch{return false;}
    event.preventDefault();return true;
  }
  function place(event:PointerEvent){
    const r=pad.getBoundingClientRect(),rad=Math.min(r.width,r.height)*.4;
    const x=(event.clientX-r.left-r.width*.5)/rad,y=(event.clientY-r.top-r.height*.5)/rad;
    input.stick(x,y);
    const div=Math.max(1,Math.hypot(x,y));
    knob.style.transform=`translate(${x*rad/div}px,${y*rad/div}px)`;
  }
  function clearMovement(){moving=undefined;input.stick(0,0);knob.style.transform="";}
  pad.addEventListener("pointerdown",e=>{if(moving===undefined&&capture(pad,e)){moving=e.pointerId;place(e);}});
  pad.addEventListener("pointermove",e=>{if(e.pointerId===moving&&canUse())place(e);});
  canvas.addEventListener("pointerdown",e=>{
    const bounds=canvas.getBoundingClientRect();
    if(looking===undefined&&e.clientX>=bounds.left+bounds.width*.5&&capture(canvas,e)){
      looking=e.pointerId;lastX=e.clientX;lastY=e.clientY;
    }
  });
  canvas.addEventListener("pointermove",e=>{
    if(looking!==e.pointerId||!canUse())return;
    look(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY;
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"] as const){
    canvas.addEventListener(event,e=>{if(e.pointerId===looking)looking=undefined;});
    pad.addEventListener(event,e=>{if(e.pointerId===moving)clearMovement();});
  }
  for(const [action,label] of [["sprint","Run"],["jump","Jump"],["crouch","Crouch"]] as const){
    const button=document.createElement("button");button.type="button";button.textContent=label;
    button.setAttribute("data-touch-control",action);actions.append(button);
    button.addEventListener("pointerdown",e=>{
      if(!buttonOwners.has(button)&&capture(button,e)){
        buttonOwners.set(button,e.pointerId);input.down(e.pointerId,action);button.dataset.held="true";
      }
    });
    for(const event of ["pointerup","pointercancel","lostpointercapture"] as const)button.addEventListener(event,e=>{
      if(buttonOwners.get(button)!==e.pointerId)return;
      buttonOwners.delete(button);input.up(e.pointerId);delete button.dataset.held;
    });
  }
  return {
    clear(){
      const captures:[HTMLElement,number|undefined][]=[[pad,moving],[canvas,looking],...buttonOwners];
      looking=undefined;clearMovement();input.clear();
      for(const button of buttonOwners.keys())delete button.dataset.held;
      buttonOwners.clear();
      for(const [el,id] of captures)if(id!==undefined&&el.hasPointerCapture(id))el.releasePointerCapture(id);
    },
    show(visible:boolean){if(!visible)this.clear();hud.hidden=!visible;},
  };
}
