import type {InspectionKeys} from "./inspection-locomotion.ts";
export type TvMode="menu"|"move"|"look";
type Direction="ArrowUp"|"ArrowDown"|"ArrowLeft"|"ArrowRight";
const directions:readonly Direction[]=["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"];
export function detectTvRemote(ua:string){
  // Do not infer TV from screen size, coarse pointers or Android alone.
  return /Android TV|Google TV|\bAFT[A-Z0-9]*\b|\bBRAVIA\b|\bSHIELD Android TV\b|\bSmartTV\b|\bSMART-TV\b|\bHbbTV\b/i.test(ua);
}
export function remoteKey(key:string,keyCode=0):Direction|"ok"|"back"|undefined{
  if(directions.includes(key as Direction))return key as Direction;
  const unidentified=!key||key==="Unidentified";
  if(["Enter","Accept","Select","OK"].includes(key)||unidentified&&(keyCode===23||keyCode===66))return "ok";
  if(["Escape","BrowserBack","GoBack","Backspace"].includes(key)||unidentified&&[4,461,10009].includes(keyCode))return "back";
  return unidentified?({19:"ArrowUp",20:"ArrowDown",21:"ArrowLeft",22:"ArrowRight"} as const)[keyCode as 19|20|21|22]:undefined;
}
/** Explicit OK activation replaces the browser's default Enter click. */
export function commitRemoteOk(event:Pick<KeyboardEvent,"preventDefault"|"stopPropagation"|"repeat">,target:{click():void}){
  event.preventDefault();event.stopPropagation();if(!event.repeat)target.click();
}
/** A visible but disabled status (locked, preparing, unavailable) is not
 * an actionable prompt. OK must remain available for the camera mode switch.
 * An enabled attempt still consumes OK once, even if native authority
 * changes or an upload is deferred during that attempt. */
export function offerTvPrompt(prompt:Pick<HTMLButtonElement,"hidden"|"disabled">|undefined,offer:()=>unknown):boolean{
  if(!prompt||prompt.hidden||prompt.disabled)return false;
  offer();return true;
}
export function createTvRemoteInput(now=()=>performance.now()){
  let mode:TvMode="menu";
  const held=new Map<Direction,number>();
  function active(key:Direction){const expiry=held.get(key);if(expiry===undefined)return false;if(expiry<now()){held.delete(key);return false;}return true;}
  function vector(){return{x:Number(active("ArrowRight"))-Number(active("ArrowLeft")),y:Number(active("ArrowDown"))-Number(active("ArrowUp"))};}
  return {
    get mode(){return mode;},setMode(next:TvMode){held.clear();mode=next;},
    down(key:Direction,repeat:boolean){if(mode==="menu"||(repeat&&!active(key)))return;held.set(key,now()+700);},
    up(key:Direction){held.delete(key);},clear(){held.clear();},
    get active(){return mode==="move"&&directions.some(active);},
    look(){return mode==="look"?vector():{x:0,y:0};},
    sample():InspectionKeys{const v=mode==="move"?vector():{x:0,y:0};return{forward:v.y<0,back:v.y>0,left:v.x<0,right:v.x>0,sprint:false,crouch:false,jumpPressed:false};}
  };
}
type Adapter={enabled():boolean;canUse?():boolean;inFps():boolean;enter():void;interact():boolean;pan(key:Direction,down:boolean):void;clear():void;setEnabled(enabled:boolean):void};
const focusable='button:not([disabled]),a[href],select:not([disabled]),input:not([disabled]),textarea:not([disabled]),[contenteditable=true],[tabindex]:not([tabindex="-1"])';
function visible(el:HTMLElement){return !el.closest("[hidden],[inert],[aria-hidden=true]")&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden"&&getComputedStyle(el).display!=="none";}
export function mountTvRemote(canvas:HTMLCanvasElement,input:ReturnType<typeof createTvRemoteInput>,adapter:Adapter){
  const toggle=document.querySelector<HTMLButtonElement>("#tv-remote-toggle")!;
  const bar=document.createElement("nav");bar.id="tv-remote-bar";bar.hidden=true;bar.setAttribute("aria-label","TV remote controls");
  const play=document.createElement("button");play.type="button";play.textContent="Play / map";
  const status=document.createElement("span");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  const exit=document.createElement("button");exit.type="button";exit.textContent="Exit TV mode";
  bar.append(play,status,exit);document.body.append(bar);
  let mapTimer:ReturnType<typeof setTimeout>|undefined;
  let selectEdit:HTMLElement|undefined;
  const modal=()=>{
    const active=document.activeElement;
    const opened=Array.from(document.querySelectorAll<HTMLElement>('dialog[open],[aria-modal="true"]:not([hidden])')).filter(visible);
    return opened.find(el=>el instanceof HTMLDialogElement)||opened.find(el=>active&&el.contains(active))||opened.at(-1);
  };
  function clear(){selectEdit?.removeAttribute("data-tv-edit");selectEdit=undefined;input.clear();adapter.clear();if(mapTimer!==undefined)clearTimeout(mapTimer);mapTimer=undefined;}
  function sync(){
    document.body.classList.toggle("tv-remote-mode",adapter.enabled());bar.hidden=!adapter.enabled();
    toggle.setAttribute("aria-pressed",String(adapter.enabled()));toggle.textContent="TV remote mode: "+(adapter.enabled()?"On":"Off");
    status.textContent=input.mode==="menu"?"D-pad: focus · OK: select · Back: exit TV":input.mode==="move"?"D-pad: move · OK: interact / look · Back: menu":"D-pad: look · OK: interact / move · Back: menu";
    play.textContent=input.mode==="menu"?"Play / map":"Menu";
  }
  function mode(next:TvMode){clear();input.setMode(next);sync();if(next==="menu")play.focus({preventScroll:true});else canvas.focus({preventScroll:true});}
  function enabled(on:boolean){clear();adapter.setEnabled(on);input.setMode("menu");sync();if(on&&!modal())play.focus({preventScroll:true});else if(!on&&!modal())document.querySelector<HTMLElement>("#graphics-settings-button")?.focus({preventScroll:true});}
  toggle.onclick=()=>enabled(!adapter.enabled());exit.onclick=()=>enabled(false);
  play.onclick=()=>mode(input.mode==="menu"?"move":"menu");
  function candidatesIn(scope:HTMLElement){return Array.from(scope.querySelectorAll<HTMLElement>(focusable)).filter(visible);}
  function focusDirection(key:Direction){
    clear();const scope=modal()??document.body,candidates=candidatesIn(scope);
    if(!candidates.length)return;
    const current=document.activeElement as HTMLElement|null,i=candidates.indexOf(current!);
    if(i<0){candidates[0].focus();return;}
    const r=current!.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,vertical=key==="ArrowUp"||key==="ArrowDown",sign=key==="ArrowDown"||key==="ArrowRight"?1:-1;
    const nearest=candidates.filter(el=>el!==current).map(el=>{const r=el.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y;return{el,along:sign*(vertical?dy:dx),across:Math.abs(vertical?dx:dy)};}).filter(v=>v.along>2).sort((a,b)=>(a.along+2*a.across)-(b.along+2*b.across))[0];
    (nearest?.el??candidates[(i+sign+candidates.length)%candidates.length]).focus();
  }
  window.addEventListener("keydown",event=>{
    if(!adapter.enabled()||adapter.canUse?.()===false||event.ctrlKey||event.metaKey||event.altKey)return;
    const consume=()=>{event.preventDefault();event.stopPropagation();};
    const key=remoteKey(event.key,event.keyCode);if(!key)return;
    const target=document.activeElement as HTMLElement|null,dialog=modal();
    const text=target?.matches('input:not([type]),input[type=text],input[type=search],input[type=email],input[type=url],input[type=tel],input[type=password],textarea,[contenteditable=true]');
    const slider=target instanceof HTMLInputElement&&(target.type==="range"||target.type==="number");
    // Native typing, caret and editing Backspace are never intercepted.
    if(text&&event.key==="Backspace")return;
    if(text&&selectEdit===target&&key!=="back")return;
    if(key==="back"){
      if(event.repeat){consume();return;}if(selectEdit){consume();clear();return;}clear();
      if(dialog){const close=dialog.querySelector<HTMLElement>('button[id$="-close"],button[aria-label^="Close"],.npc-close');if(close){consume();close.click();}else if(dialog instanceof HTMLDialogElement){consume();dialog.close();}return;}
      const popup=document.getElementById("npc-popup"),panel=target?.closest<HTMLElement>(".panel");
      const close=(popup&&!popup.hidden?popup:panel)?.querySelector<HTMLElement>('button[id^="close-"],button[id$="-close"],button[aria-label^="Close"],.npc-close');
      if(close&&visible(close)){consume();close.click();return;}
      consume();
      if(input.mode!=="menu"){mode("menu");return;}enabled(false);return;
    }
    if(dialog&&(!target||!dialog.contains(target)||!visible(target))){
      consume();candidatesIn(dialog)[0]?.focus({preventScroll:true});return;
    }
    if(dialog||input.mode==="menu"||target!==canvas){
      if(target&&(target instanceof HTMLSelectElement||slider||text)){
        // A D-pad must be able to leave a focused select as well as change
        // its value. OK explicitly enters/exits editing; no native popup
        // whose dismissal might be swallowed by a television browser.
        if(key==="ok"){consume();if(!event.repeat){if(selectEdit===target)clear();else{clear();selectEdit=target;target.dataset.tvEdit="true";}}return;}
        if(selectEdit===target){
          consume();
          if(text)return;
          const delta=key==="ArrowUp"||key==="ArrowLeft"?-1:1;
          if(target instanceof HTMLSelectElement){
            let next=target.selectedIndex+delta;
            while(next>=0&&next<target.options.length&&target.options[next].disabled)next+=delta;
            if(next>=0&&next<target.options.length){target.selectedIndex=next;target.dispatchEvent(new Event("change",{bubbles:true}));}
          }else if(slider){
            const before=target.value;
            try{delta>0?target.stepUp():target.stepDown();}catch{}
            if(target.value!==before){target.dispatchEvent(new Event("input",{bubbles:true}));target.dispatchEvent(new Event("change",{bubbles:true}));}
          }
          return;
        }
      }
      if(key==="ok"){if(target===canvas){consume();if(!event.repeat)mode("move");}else if(target?.matches(focusable)){commitRemoteOk(event,target);}return;}
      consume();focusDirection(key);return;
    }
    consume();
    if(key==="ok"){if(event.repeat)return;clear();if(!adapter.inFps()){adapter.enter();return;}if(adapter.interact())return;mode(input.mode==="move"?"look":"move");return;}
    if(adapter.inFps()){input.down(key,event.repeat);return;}
    // Existing map held-key path, with a release watchdog for remotes whose
    // browser occasionally drops keyup.
    adapter.pan(key,true);if(mapTimer!==undefined)clearTimeout(mapTimer);mapTimer=setTimeout(clear,700);
  },true);
  window.addEventListener("keyup",event=>{if(!adapter.enabled())return;const key=remoteKey(event.key,event.keyCode);if(key&&key!=="ok"&&key!=="back"){input.up(key);adapter.pan(key,false);}},true);
  window.addEventListener("blur",clear);document.addEventListener("focusin",()=>{if(selectEdit&&document.activeElement!==selectEdit)clear();});document.addEventListener("visibilitychange",()=>{if(document.hidden)clear();});canvas.addEventListener("blur",clear);
  sync();if(adapter.enabled())mode("move");
  return{sync};
}
