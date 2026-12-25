import type {InspectionKeys} from "./inspection-locomotion.ts";

export function touchInspectionPhone(coarse: boolean, points: number, screenWidth: number, screenHeight: number, touchEvents = false) {
  const shortSide = Math.min(screenWidth, screenHeight);
  // Some WebKit touch surfaces expose Touch Events and a coarse pointer
  // while reporting zero maxTouchPoints. Primary coarse remains required.
  return coarse && (points > 0 || touchEvents) && shortSide > 0 && shortSide <= 600;
}

export type TouchObjectAction="push"|"toss";
export function createTouchObjectGesture(){
  let owner:{pointer:number;scope:object;action:TouchObjectAction}|undefined;
  return {
    start(pointer:number,scope:object,action:TouchObjectAction){
      if(owner)return false;
      owner={pointer,scope,action};return true;
    },
    release(pointer:number,scope:object|undefined,inside:boolean){
      const pressed=owner;
      if(!pressed||pressed.pointer!==pointer)return;
      owner=undefined;
      if(inside&&pressed.scope===scope)return pressed.action;
    },
    cancel(pointer?:number){if(pointer===undefined||owner?.pointer===pointer)owner=undefined;},
  };
}
type ObjectActions={scope():object|undefined;run(action:TouchObjectAction):void};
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
// controls retain their hitboxes.
/** On a narrow portrait canvas a rightward stroke must be able to reset left
 * of centre. Starting only on the right half asymmetrically discards those
 * strokes. Extend the *start* surface to both clear canvas halves in portrait;
 * keep side-edge starts outside the game's new admission area. Native UI
 * hit-testing and the OS/browser's own gesture cancellation still apply. */
export function touchLookStart(bounds:Pick<DOMRect,"left"|"width"|"height">,clientX:number){
  if(![bounds.left,bounds.width,bounds.height,clientX].every(Number.isFinite)||bounds.width<=0||bounds.height<=0)return false;
  if(bounds.height<=bounds.width)return clientX>=bounds.left+bounds.width*.5;
  const edge=Math.min(24,bounds.width*.10);
  return clientX>=bounds.left+edge&&clientX<=bounds.left+bounds.width-edge;
}
export function mountTouchInspection(canvas: HTMLCanvasElement, input: ReturnType<typeof createTouchInspectionInput>,
  canUse: () => boolean, look: (dx: number, dy: number) => void, objects?:ObjectActions) {
  const hud=document.createElement("section");
  hud.id="inspection-touch";hud.hidden=true;hud.setAttribute("aria-label","First-person touch controls");
  const pad=document.createElement("div");pad.className="inspection-touch-stick";
  pad.setAttribute("aria-label","Move");pad.setAttribute("data-touch-control","move");
  const knob=document.createElement("span");knob.textContent="✥";pad.append(knob);
  const actions=document.createElement("div");actions.className="inspection-touch-actions";
  hud.append(pad,actions);document.body.append(hud);
  let moving:number|undefined, looking:number|undefined, lastX=0,lastY=0;
  const buttonOwners=new Map<HTMLButtonElement,number>(),objectGesture=createTouchObjectGesture();
  let propGroup:HTMLDivElement|undefined,contextOwner:{button:HTMLButtonElement;pointer:number}|undefined;
  const objectScope=()=>!hud.hidden&&canUse()?objects?.scope():undefined;
  function clearContext(){
    const old=contextOwner;contextOwner=undefined;objectGesture.cancel();
    if(old){
      delete old.button.dataset.held;
      if(old.button.hasPointerCapture(old.pointer))old.button.releasePointerCapture(old.pointer);
    }
  }
  function syncContext(){
    if(!propGroup)return;
    const active=objectScope();
    if(!active)clearContext();
    propGroup.hidden=!active;
  }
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
    if(looking===undefined&&touchLookStart(bounds,e.clientX)&&capture(canvas,e)){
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
  if(objects){
    propGroup=document.createElement("div");propGroup.className="inspection-touch-actions inspection-touch-object-actions";
    propGroup.hidden=true;propGroup.setAttribute("aria-label","Nearby object actions");
    hud.append(propGroup);
    for(const [action,label] of [["push","Push"],["toss","Toss"]] as const){
      const button=document.createElement("button");button.type="button";button.textContent=label;
      button.setAttribute("data-touch-object",action);propGroup.append(button);
      button.addEventListener("pointerdown",e=>{
        const scope=objectScope();
        if(contextOwner||!scope||!capture(button,e))return;
        if(!objectGesture.start(e.pointerId,scope,action))return;
        contextOwner={button,pointer:e.pointerId};button.dataset.held="true";
      });
      for(const type of ["pointerup","pointercancel","lostpointercapture"] as const)button.addEventListener(type,e=>{
        if(contextOwner?.button!==button||contextOwner.pointer!==e.pointerId)return;
        if(type!=="pointerup"){clearContext();return;}
        const rect=button.getBoundingClientRect();
        const inside=e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom;
        const chosen=objectGesture.release(e.pointerId,objectScope(),inside);
        clearContext();
        if(chosen)objects.run(chosen);
      });
      button.addEventListener("click",e=>{if(e.detail===0&&!contextOwner&&objectScope())objects.run(action);});
    }
  }
  return {
    syncContext,
    clear(){
      clearContext();
      const captures:[HTMLElement,number|undefined][]=[[pad,moving],[canvas,looking],...buttonOwners];
      looking=undefined;clearMovement();input.clear();
      for(const button of buttonOwners.keys())delete button.dataset.held;
      buttonOwners.clear();
      for(const [el,id] of captures)if(id!==undefined&&el.hasPointerCapture(id))el.releasePointerCapture(id);
    },
    show(visible:boolean){if(!visible)this.clear();hud.hidden=!visible;syncContext();},
  };
}
