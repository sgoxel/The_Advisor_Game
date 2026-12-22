// Shared game authoring contract. These profiles contain no renderer, engine,
// network, or scene work. Values are pilot tuning, not real material limits.
export type PropVec3=readonly [number,number,number];
type BodyMode="dynamic"|"hinged"|"fixed";
type Profile=Readonly<{
  body:BodyMode; shape:"box"|"cylinder"; sizeM:PropVec3; massKg:number;
  centerOfMassM:PropVec3; friction:number; restitution:number;
  durability:Readonly<{crack:number;break:number;pieces:number}>|null;
}>;
export const PROP_PHYSICS_PROFILES={
  crate:{body:"dynamic",shape:"box",sizeM:[.64,.52,.56],massKg:11,centerOfMassM:[0,-.08,0],friction:.62,restitution:.12,durability:null},
  loadedCrate:{body:"dynamic",shape:"box",sizeM:[.64,.52,.56],massKg:30,centerOfMassM:[.17,.15,0],friction:.62,restitution:.12,durability:null},
  barrel:{body:"dynamic",shape:"cylinder",sizeM:[.56,.84,.56],massKg:18,centerOfMassM:[0,-.12,0],friction:.50,restitution:.18,durability:null},
  vase:{body:"dynamic",shape:"cylinder",sizeM:[.22,.38,.22],massKg:1.5,centerOfMassM:[0,-.09,0],friction:.46,restitution:.06,durability:{crack:4,break:10,pieces:3}},
  bowl:{body:"dynamic",shape:"cylinder",sizeM:[.25,.11,.25],massKg:.48,centerOfMassM:[0,-.026,0],friction:.42,restitution:.05,durability:{crack:2,break:6,pieces:3}},
  plate:{body:"dynamic",shape:"cylinder",sizeM:[.27,.032,.27],massKg:.35,centerOfMassM:[0,-.004,0],friction:.40,restitution:.04,durability:{crack:1.5,break:4,pieces:3}},
  planter:{body:"dynamic",shape:"cylinder",sizeM:[.40,.46,.40],massKg:6,centerOfMassM:[0,-.10,0],friction:.70,restitution:.07,durability:{crack:9,break:24,pieces:4}},
  table:{body:"dynamic",shape:"box",sizeM:[1.2,.76,.75],massKg:22,centerOfMassM:[0,.10,0],friction:.59,restitution:.09,durability:null},
  chair:{body:"dynamic",shape:"box",sizeM:[.48,.90,.48],massKg:5.4,centerOfMassM:[0,-.10,-.08],friction:.56,restitution:.09,durability:null},
  stool:{body:"dynamic",shape:"box",sizeM:[.40,.44,.41],massKg:3.1,centerOfMassM:[0,-.035,0],friction:.6,restitution:.07,durability:null},
  woodDoor:{body:"hinged",shape:"box",sizeM:[1,2.1,.08],massKg:26,centerOfMassM:[0,-.05,0],friction:.63,restitution:.05,durability:{crack:28,break:90,pieces:3}},
  weakWallPanel:{body:"fixed",shape:"box",sizeM:[1.25,2,.24],massKg:98,centerOfMassM:[0,0,0],friction:.82,restitution:.04,durability:{crack:45,break:180,pieces:4}},
  bearingWall:{body:"fixed",shape:"box",sizeM:[1.25,2,.30],massKg:165,centerOfMassM:[0,0,0],friction:.82,restitution:.04,durability:null},
} as const satisfies Readonly<Record<string,Profile>>;
export type PropPhysicsProfileId=keyof typeof PROP_PHYSICS_PROFILES;
export type PropPhysicsProfile=Profile;
const unit=(x:number)=>Number.isFinite(x)&&x>=0&&x<=1;
const positive=(x:number)=>Number.isFinite(x)&&x>0;
export function validPropProfile(p:Profile):boolean{
  const d=p.durability;
  return ["dynamic","hinged","fixed"].includes(p.body)&&["box","cylinder"].includes(p.shape)&&
    p.sizeM.length===3&&p.centerOfMassM.length===3&&positive(p.massKg)&&
    unit(p.friction)&&unit(p.restitution)&&p.sizeM.every(positive)&&
    p.centerOfMassM.every((x,i)=>Number.isFinite(x)&&Math.abs(x)<=p.sizeM[i]/2)&&
    (!d||positive(d.crack)&&positive(d.break)&&d.break>=d.crack&&
      Number.isInteger(d.pieces)&&d.pieces>=2&&d.pieces<=4);
}

export type PropDamageState="intact"|"cracked"|"broken";
/** damage is normalized in-game impact magnitude from a verified gameplay
 * event. This helper never grants interaction, opens a locked door, spawns
 * fragments, or edits collisions; it requests one change from the owner. */
export function propDamageFromImpact(profile:Profile,state:PropDamageState,impact:number):
  Readonly<{state:PropDamageState;pieces:0|number}>{
  const d=profile.durability;
  if(!d||state==="broken"||!positive(impact))return {state,pieces:0};
  if(impact>=d.break)return {state:"broken",pieces:d.pieces};
  if(state==="intact"&&impact>=d.crack)return {state:"cracked",pieces:0};
  return {state,pieces:0};
}
/** Unseen sectors may hold state without allocating solver bodies. Nearby
 * undisturbed props may keep a static shape or shared sleeping representation.
 * Collision owners decide admission; this is only the request classifier. */
export function propPhysicsTier(profile:Profile,withinPhysicsSector:boolean,wake:boolean,active:boolean):
  "dormant"|"static"|"awake"{
  if(!withinPhysicsSector)return "dormant";
  if(profile.body==="fixed")return "static";
  return wake||active?"awake":"static";
}
