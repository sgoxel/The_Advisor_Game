/** One surveyed Moss work-face fixture, not a generic slope permission.
 * Front faces -Z toward the entry. The custom timber underside meets the
 * stock 18% plane with level rack uprights and no floor/tread/collider edits. */
export const MOSS_GRADE_RACK=Object.freeze({
  model:"mine-tool-rack-grade18",seed:"ADVISOR-0126-ALDERWICK",
  interiorId:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE",
  x:-1.6,z:27.95,widthM:.86,depthM:.38,heightM:1.08,grade:.18,
  gradeTolerance:.001,planeToleranceM:.001,
} as const);
const PROBES=[-.5,-.25,0,.25,.5] as const;
type Contact=Readonly<{owner:string;heightM:number;slope:number}>;

/** Local art datum at the full footprint's downhill edge. Returning a grade
 * fit certifies all 25 native WORK points, and the 1mm hull tolerance catches
 * holes, kinks, transverse tilt and locally-relabelled grades. */
export function fitMossGradeRack(sectionId:string,read:(x:number,z:number)=>Contact|undefined){
  const d=MOSS_GRADE_RACK;
  const rows=PROBES.map(dx=>PROBES.map(dz=>read(d.x+dx*d.widthM,d.z+dz*d.depthM)));
  if(rows.some(r=>r.some(f=>!f||f.owner!==sectionId||!Number.isFinite(f.heightM)||f.heightM>-.40||
    !Number.isFinite(f.slope)||Math.abs(f.slope-d.grade)>d.gradeTolerance)))return;
  const low=rows[2][4]!.heightM,high=rows[2][0]!.heightM,measuredGrade=(high-low)/d.depthM;
  if(Math.abs(measuredGrade-d.grade)>d.gradeTolerance)return;
  for(const row of rows)for(const [i,f] of row.entries()){
    const expected=low+d.grade*(.5-PROBES[i])*d.depthM;
    if(Math.abs(f!.heightM-expected)>d.planeToleranceM)return;
  }
  return {floorYM:low,grade:measuredGrade};
}

/** Normalised y at the art's inclined underside. The existing renderer
 * positions y=0 at the datum plus half the display height. */
export function mossGradeRackBottom(z:number){
  const r=MOSS_GRADE_RACK;
  return -.5+r.grade*(.5-z)*r.depthM/r.heightM;
}
