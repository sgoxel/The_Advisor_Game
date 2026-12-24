/** One surveyed Moss work-face fixture, not a generic slope permission.
 * Front faces -Z toward the entry. The custom timber underside meets the
 * stock 18% plane with level rack uprights and no floor/tread/collider edits. */
export const MOSS_GRADE_RACK=Object.freeze({
  model:"mine-tool-rack-grade18",seed:"ADVISOR-0126-ALDERWICK",
  interiorId:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE",
  x:-1.6,z:27.95,widthM:.86,depthM:.38,heightM:1.08,grade:.18,
  gradeTolerance:.001,planeToleranceM:.001,
} as const);
export const SHALLOW_ORE_TUB=Object.freeze({
  model:"mine-sample-tub-grade18",seed:"ADVISOR-0126-ALDERWICK",
  interiorId:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-194/30/0/ENTRANCE",
  x:-1.4,z:24.35,widthM:.36,depthM:.30,heightM:.27,grade:.18,
  gradeTolerance:.001,planeToleranceM:.001,
} as const);
/** Surveyed shallow WORK rim slot. The existing sample tub stays untouched. */
export const SHALLOW_WATER_PAIL=Object.freeze({
  model:"mine-water-pail-grade18",seed:SHALLOW_ORE_TUB.seed,interiorId:SHALLOW_ORE_TUB.interiorId,
  x:.8,z:24.7,widthM:.38,depthM:.36,heightM:.522,grade:.18,gradeTolerance:.001,planeToleranceM:.001,
} as const);
const PROBES=[-.5,-.25,0,.25,.5] as const;
type Contact=Readonly<{owner:string;heightM:number;slope:number}>;
type GradeProbe=Readonly<{x:number;z:number;widthM:number;depthM:number;grade:number;gradeTolerance:number;planeToleranceM:number}>;

/** Local art datum at the full footprint's downhill edge. Returning a grade
 * fit certifies all 25 native WORK points, and the 1mm hull tolerance catches
 * holes, kinks, transverse tilt and locally-relabelled grades. */
export function fitMossGradeRack(sectionId:string,read:(x:number,z:number)=>Contact|undefined){
  return fitMineGradePlane(MOSS_GRADE_RACK,sectionId,read);
}
export function fitMineGradePlane(d:GradeProbe,sectionId:string,read:(x:number,z:number)=>Contact|undefined){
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
  return mineGradeBottom(MOSS_GRADE_RACK,z);
}
export const mineGradeBottom=(r:Pick<GradeProbe,"grade"|"depthM">&{heightM:number},z:number)=>-.5+r.grade*(.5-z)*r.depthM/r.heightM;
