import type {ResidenceWindowPlan} from "./residence-window-plan.ts";
import type {ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";

type PaneCircuit = Readonly<{paneId:string;roomKey?:string;storey:number}>;
const INNER_PROBE_M=.03;
const FLOOR_TOLERANCE_M=.05;

/** Resolve the full authored aperture, never its centre or a house-specific
 * rule. This contains no geometry generation, route query or state mutation.
 * Bind the result to the current native shell once; callers may cache it.
 * An aperture which crosses a partition or lacks an unambiguous actual floor
 * deliberately has no circuit. Pane IDs are NOT room IDs. */
export function residencePaneCircuitPlan(plan:ResidenceWindowPlan,rooms:readonly ResidenceDressingStreamRoom[]):readonly PaneCircuit[]|undefined {
 const {width,depth,height,storeys,thickness,windows}=plan;
 if(![width,depth,height,thickness].every(Number.isFinite)||width<=2*thickness||depth<=2*thickness||height<=0||thickness<=0||
    !Number.isSafeInteger(storeys)||storeys<1||storeys>3||!windows.length||
    new Set(windows.map(w=>w.id)).size!==windows.length||
    new Set(rooms.map(r=>r.key)).size!==rooms.length||
    rooms.some(r=>!r.key||!Number.isInteger(r.storey)||r.storey<0||r.storey>=storeys||
      ![r.floorYM,...r.rect].every(Number.isFinite)||r.rect[0]>=r.rect[2]||r.rect[1]>=r.rect[3]))return;
 const stride=height/storeys,half=width/2-thickness;
 const out:PaneCircuit[]=[];
 for(const w of windows){
  if(!w.id||![0,1,2,3].includes(w.side)||![w.left,w.right,w.bottom,w.top].every(Number.isFinite)||
     w.right<=w.left||w.bottom<0||w.top>w.bottom+stride||w.top>height||w.top<=w.bottom)return;
  const storey=Math.floor(w.bottom/stride);
  if(storey<0||storey>=storeys||w.top>(storey+1)*stride){out.push({paneId:w.id,storey});continue;}
  const p=INNER_PROBE_M;
  const bounds=w.side===0?[w.left,thickness+p,w.right,thickness+p]:
    w.side===1?[half-p,depth/2+w.left,half-p,depth/2+w.right]:
    w.side===2?[-w.right,depth-thickness-p,-w.left,depth-thickness-p]:
    [-half+p,depth/2-w.right,-half+p,depth/2-w.left];
  const [l,n,r,f]=bounds;
  const actual=rooms.filter(q=>q.storey===storey&&Math.abs(q.floorYM-storey*stride)<=FLOOR_TOLERANCE_M&&
     l>=q.rect[0]&&r<=q.rect[2]&&n>=q.rect[1]&&f<=q.rect[3]);
  out.push({paneId:w.id,storey,...(actual.length===1?{roomKey:actual[0].key}:{})});
 }
 return out;
}
