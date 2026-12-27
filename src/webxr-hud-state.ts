// This is presentation of the already-resolved stock door prompt, not an
// interaction picker. Unknown or hidden stock text never advertises an action.
export type VrDoorPrompt=Readonly<{hidden:boolean;disabled:boolean;textContent:string|null}>;
export type VrHudMode="controls"|"available"|"waiting"|"locked"|"unavailable";
export type VrHudContent=Readonly<{mode:VrHudMode;title:string;detail:string}>;
const instructions:VrHudContent={mode:"controls",title:"Explore",detail:"Approach a nearby door to interact"};
const waiting:VrHudContent={mode:"waiting",title:"Preparing entrance",detail:"Wait for the native room"};
const pendingLabels=new Set(["Preparing door…","Preparing room…","Preparing cave.","Preparing mine.","Preparing stairway."]);
const unavailable:VrHudContent={mode:"unavailable",title:"Room unavailable",detail:"This entrance cannot open now"};
const actions=new Map<string,VrHudContent>(["door","door (retry)","cave","mine","stairway"].flatMap(name=>{
 const plain="Open "+name;
 const content:VrHudContent={mode:"available",title:plain,detail:"Trigger: nearby action"};
 return [[plain,content],[plain+" (E)",content]] as [string,VrHudContent][];
}));
const locked=new Map<string,VrHudContent>(["Barn locked","Watchhouse locked","Forge locked"].map(title=>[title,{mode:"locked",title,detail:"Access denied"}]));
export function vrHudContent(prompt:VrDoorPrompt|undefined):VrHudContent {
 if(!prompt||prompt.hidden||!prompt.textContent)return instructions;
 const text=prompt.textContent;
 if(prompt.disabled){
  if(text.startsWith("Room unavailable: "))return unavailable;
  if(pendingLabels.has(text))return waiting;
  return locked.get(text)??instructions;
 }
 return actions.get(text)??instructions;
}
/** One paint for each recognized visible state change; hidden sessions do
 * not paint and a re-shown identical state retains the same texture. */
export function createVrHudPresenter(port:{paint(content:VrHudContent,canPush:boolean):void;show(visible:boolean):void}){
 let previous:VrHudContent|undefined,previousPush=false,visible=false;
 return {update(active:boolean,prompt?:VrDoorPrompt,canPush=false){
  if(!active){if(visible){visible=false;port.show(false);}return;}
  const content=vrHudContent(prompt);
  if(content!==previous||canPush!==previousPush){port.paint(content,canPush);previous=content;previousPush=canPush;}
  if(!visible){visible=true;port.show(true);}
 }};
}
