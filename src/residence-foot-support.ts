import type {planResidenceShell} from "./residence-shell.ts";

type Shell = NonNullable<ReturnType<typeof planResidenceShell>>;
type FootHeightWindow = Readonly<{minYM:number;maxYM:number}>;

// Query in the residence's own coordinates, only after the caller has
// established ownership of this interior. The movement solver supplies a
// window bounded by the current feet or the actual falling sweep.
export function residenceFootSupport(
  shell:Shell,xM:number,zM:number,feet:FootHeightWindow,
):number|undefined{
  const {minYM,maxYM}=feet;
  if(![xM,zM,minYM,maxYM].every(Number.isFinite)||minYM>maxYM)return;
  let best:number|undefined;
  const consider=(yM:number,[left,near,right,far]:readonly number[])=>{
    if(yM<minYM||yM>maxYM||(best!==undefined&&yM<=best))return;
    if(xM>=left&&xM<=right&&zM>=near&&zM<=far)best=yM;
  };
  for(const floor of shell.floors)for(const panel of floor.panels)consider(floor.yM,panel);
  for(const flight of shell.stairs)for(const step of flight.steps)consider(step.yM,step.tread);
  return best;
}
