// Local dressing for existing landmark owners, never a landmark generator.
// Full footprint dimensions are metres. Each mesh is centred in a unit box.
import type {MedievalWorldPropBuilder} from "./medieval-world-prop-recipes.ts";

type V=readonly [number,number,number];
type Tint=readonly [number,number,number];
type Slot=0|1|2;
type Context="ruined-structure"|"used-shrine"|"fallen-fortification"|"megalithic-circle";
type Anchor="ground-foot"|"existing-offering-surface"|"existing-lantern-hook";
type Recipe=Readonly<{
  context:Context; anchor:Anchor; attachAt:V; footprintM:readonly [width:number,depth:number]; heightM:number;
  minPathBufferM:number; minLandmarkBufferM:number; maxSlopeDeg:number; weight:number; variants:2;
}>;
const FOOT=[0,-.5,0] as const,CROWN=[0,.5,0] as const;

export const MEDIEVAL_POI_DRESSING_ART={
  "broken-column": {context:"ruined-structure",anchor:"ground-foot",attachAt:FOOT,footprintM:[.65,.65],heightM:.67,minPathBufferM:.45,minLandmarkBufferM:.19,maxSlopeDeg:7,weight:2,variants:2},
  "fallen-capital": {context:"ruined-structure",anchor:"ground-foot",attachAt:FOOT,footprintM:[.72,.60],heightM:.29,minPathBufferM:.39,minLandmarkBufferM:.12,maxSlopeDeg:10,weight:2,variants:2},
  "collapsed-masonry": {context:"ruined-structure",anchor:"ground-foot",attachAt:FOOT,footprintM:[1.19,.87],heightM:.44,minPathBufferM:.53,minLandmarkBufferM:.17,maxSlopeDeg:10,weight:5,variants:2},
  "carved-fragment": {context:"ruined-structure",anchor:"ground-foot",attachAt:FOOT,footprintM:[.67,.39],heightM:.38,minPathBufferM:.32,minLandmarkBufferM:.14,maxSlopeDeg:9,weight:2,variants:2},
  "broken-lintel": {context:"ruined-structure",anchor:"ground-foot",attachAt:FOOT,footprintM:[1.05,.42],heightM:.31,minPathBufferM:.45,minLandmarkBufferM:.18,maxSlopeDeg:8,weight:1,variants:2},
  "keep-broken-parapet": {context:"fallen-fortification",anchor:"ground-foot",attachAt:FOOT,footprintM:[.93,.51],heightM:.33,minPathBufferM:.50,minLandmarkBufferM:.20,maxSlopeDeg:7,weight:2,variants:2},
  "keep-split-gate-jamb": {context:"fallen-fortification",anchor:"ground-foot",attachAt:FOOT,footprintM:[.44,.39],heightM:.69,minPathBufferM:.51,minLandmarkBufferM:.22,maxSlopeDeg:6,weight:2,variants:2},
  "circle-low-kerbstones": {context:"megalithic-circle",anchor:"ground-foot",attachAt:FOOT,footprintM:[.74,.45],heightM:.25,minPathBufferM:.53,minLandmarkBufferM:.16,maxSlopeDeg:8,weight:2,variants:2},
  "circle-split-standing-stone": {context:"megalithic-circle",anchor:"ground-foot",attachAt:FOOT,footprintM:[.56,.41],heightM:.58,minPathBufferM:.56,minLandmarkBufferM:.21,maxSlopeDeg:6,weight:2,variants:2},
  "shrine-plinth": {context:"used-shrine",anchor:"ground-foot",attachAt:FOOT,footprintM:[.61,.52],heightM:.47,minPathBufferM:.47,minLandmarkBufferM:.22,maxSlopeDeg:5,weight:1,variants:2},
  "marked-votive-stone": {context:"used-shrine",anchor:"ground-foot",attachAt:FOOT,footprintM:[.45,.31],heightM:.62,minPathBufferM:.42,minLandmarkBufferM:.17,maxSlopeDeg:5,weight:2,variants:2},
  "offering-vessel": {context:"used-shrine",anchor:"existing-offering-surface",attachAt:FOOT,footprintM:[.28,.25],heightM:.17,minPathBufferM:.26,minLandmarkBufferM:.035,maxSlopeDeg:3,weight:3,variants:2},
  "hanging-lantern": {context:"used-shrine",anchor:"existing-lantern-hook",attachAt:CROWN,footprintM:[.23,.22],heightM:.34,minPathBufferM:.46,minLandmarkBufferM:.035,maxSlopeDeg:0,weight:1,variants:2},
  "votive-incense-dish": {context:"used-shrine",anchor:"existing-offering-surface",attachAt:FOOT,footprintM:[.24,.23],heightM:.13,minPathBufferM:.23,minLandmarkBufferM:.035,maxSlopeDeg:3,weight:2,variants:2},
} as const satisfies Readonly<Record<string,Recipe>>;
export type MedievalPoiDressingKind=keyof typeof MEDIEVAL_POI_DRESSING_ART;

export const MEDIEVAL_POI_DRESSING_CONTEXT_KINDS={
  "ruined-structure":["broken-column","fallen-capital","collapsed-masonry","carved-fragment","broken-lintel"],
  "fallen-fortification":["keep-broken-parapet","keep-split-gate-jamb"],
  "megalithic-circle":["circle-low-kerbstones","circle-split-standing-stone"],
  "used-shrine":["shrine-plinth","marked-votive-stone","offering-vessel","hanging-lantern","votive-incense-dish"],
} as const satisfies Readonly<Record<Context,readonly MedievalPoiDressingKind[]>>;

export function medievalPoiDressingVariant(seed:string,ownerKey:string,stableSlot:string|number,kind:MedievalPoiDressingKind):number{
  let h=2166136261;
  const s=JSON.stringify([seed,ownerKey,stableSlot,kind]);
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return (h>>>0)%MEDIEVAL_POI_DRESSING_ART[kind].variants;
}

const old:Tint=[120,114,99], pale:Tint=[153,140,118], dark:Tint=[98,92,79],
  lime:Tint=[171,155,127], moss:Tint=[104,112,75], clay:Tint=[166,99,71],
  glaze:Tint=[73,113,114], brass:Tint=[153,124,72], iron:Tint=[77,79,73],
  amber:Tint=[203,145,80], cinder:Tint=[92,80,67];
const STONE=2, METAL=1, CERAMIC=2;

function tri(g:MedievalWorldPropBuilder,a:V,b:V,c:V,t:Tint,u:Slot){g.quad(a,b,c,c,t,u);}

// Broken parallelepiped: clipped corner bevels plus a sloped, uneven crown.
// Coordinates describe local footprint width/depth even when rotated in yaw.
function chipBlock(g:MedievalWorldPropBuilder,cx:number,cy:number,cz:number,
  w:number,h:number,d:number,yaw:number,s:number,t:Tint){
  const outline=[[-.41,-.5],[.33,-.5],[.5,-.28],[.5,.25],[.21,.5],[-.33,.5],[-.5,.25],[-.5,-.31]];
  const c=Math.cos(yaw),sine=Math.sin(yaw);
  function p(i:number,top:boolean):V{
    const [u,v]=outline[i], xx=w*u,zz=d*v;
    return [cx+c*xx-sine*zz,cy+(top?h*(.83+.046*((i*3+s)%4)):0),cz+sine*xx+c*zz];
  }
  const top:V=[cx,cy+h,cz],low:V=[cx,cy,cz];
  for(let i=0;i<outline.length;i++){
    const k=(i+1)%outline.length;
    g.quad(p(k,false),p(i,false),p(i,true),p(k,true),(i+s)%4===0?dark:t,STONE);
    tri(g,p(k,true),p(i,true),top,t,STONE);
    tri(g,p(i,false),p(k,false),low,t,STONE);
  }
}

// Profile is traced from underside to lip and back to a small centre ring.
function turned(g:MedievalWorldPropBuilder,rings:readonly (readonly [number,number])[],sides:number,phase:number,
  material:(side:number,band:number)=>readonly [Tint,Slot],fracture=0){
  const rim=rings.length-2;
  const p=(r:number,i:number):V=>{
    const a=(i%sides)*Math.PI*2/sides+phase,[y,d]=rings[r];
    const chip=r===rim&&fracture ? .085*((i*7)%4)/3:0;
    return [d*Math.cos(a),y-chip,d*Math.sin(a)];
  };
  for(let r=0;r<rings.length-1;r++)for(let i=0;i<sides;i++){
    const [t,s]=material(i,r);g.quad(p(r,i+1),p(r,i),p(r+1,i),p(r+1,i+1),t,s);
  }
}
function lin(g:MedievalWorldPropBuilder,x0:number,y0:number,x1:number,y1:number,z:number,w:number,t:Tint,u:Slot){
  const l=Math.hypot(x1-x0,y1-y0),dx=w*(y1-y0)/l/2,dy=-w*(x1-x0)/l/2;
  g.quad([x0-dx,y0-dy,z],[x0+dx,y0+dy,z],[x1+dx,y1+dy,z],[x1-dx,y1-dy,z],t,u);
}

/** A surviving curved archivolt with a genuine open cut, not a raised
 * rectangle stuck to a boulder. The stepped fracture runs around the rim,
 * and the moulded groove reads from either exterior side of the ruin. */
function carvedArchRim(g:MedievalWorldPropBuilder){
  type XY=readonly [number,number];
  // Preserve variant 1's pre-existing normalized extreme vertices, and its
  // bottom exactly at the recipe's ground contact.
  const X=-.4135324851720101,U=.3085045724658755,B=-.34934644186448666,F=.39934644186448665;
  const outer:readonly XY[]=[[X,-.50],[X,-.25],[-.37,-.023],[-.23,.174],[-.064,.28],[.107,.256],[U,.110],[.24,.015]];
  const inner:readonly XY[]=[[-.214,-.50],[-.207,-.285],[-.158,-.109],[-.079,.017],[.014,.077],[.105,.070],[.171,-.031],[.147,-.073]];
  const at=(p:XY,z:number):V=>[p[0],p[1],z];
  const between=(i:number,t:number,z:number):V=>[
    inner[i][0]+(outer[i][0]-inner[i][0])*t,inner[i][1]+(outer[i][1]-inner[i][1])*t,z,
  ];
  const front=F-.018,back=B+.018;
  for(let i=0;i+1<outer.length;i++){
    const j=i+1,t=i===outer.length-2?old:i%3===0?lime:pale;
    g.quad(at(outer[i],front),at(inner[i],front),at(inner[j],front),at(outer[j],front),t,STONE);
    g.quad(at(inner[i],back),at(outer[i],back),at(outer[j],back),at(inner[j],back),t,STONE);
    g.quad(at(outer[i],back),at(outer[i],front),at(outer[j],front),at(outer[j],back),i===5?moss:old,STONE);
    g.quad(at(inner[i],front),at(inner[i],back),at(inner[j],back),at(inner[j],front),dark,STONE);
    // A broad double-sided groove follows the surviving curve. Break the
    // rim before the exposed fracture rather than drawing a full arch.
    if(i!==outer.length-2){
      g.quad(between(i,.43,F),between(i,.25,F),between(j,.25,F),between(j,.43,F),dark,STONE);
      g.quad(between(i,.54,F),between(i,.43,F),between(j,.43,F),between(j,.54,F),lime,STONE);
      g.quad(between(i,.25,B),between(i,.43,B),between(j,.43,B),between(j,.25,B),dark,STONE);
      g.quad(between(i,.43,B),between(i,.54,B),between(j,.54,B),between(j,.43,B),lime,STONE);
    }
  }
  g.quad(at(inner[0],front),at(outer[0],front),at(outer[0],back),at(inner[0],back),old,STONE);
  const j=outer.length-1;
  const end:V=[.22,-.035,.021];
  tri(g,at(outer[j],front),at(inner[j],front),end,lime,STONE);
  tri(g,at(inner[j],front),at(inner[j],back),end,dark,STONE);
  tri(g,at(inner[j],back),at(outer[j],back),end,pale,STONE);
  tri(g,at(outer[j],back),at(outer[j],front),end,old,STONE);
}

/** A low beam with long straight moulding edges and a jagged break across
 * its section. The separated wedge makes the snap legible from ground
 * level; no circular cross-section or replacement column. */
function snappedLintel(g:MedievalWorldPropBuilder){
  const X=-.46624750007502613,U=.4845075634620687,B=-.3509862294253693,F=.3652915702542964,H=.31999999999999995;
  const left:readonly V[]=[
    [X,-.5,-.23],[X,-.5,.25],[X,-.34,F],[X,.16,.348],
    [X,H,.21],[X,H,-.23],[X,.17,B],[X,-.36,-.334],
  ];
  const broken:readonly V[]=[
    [.21,-.5,-.25],[.254,-.5,.21],[.204,-.32,F],[.075,-.101,.348],
    [.026,.23,.19],[.112,H,-.21],[.018,.092,B],[.13,-.29,-.334],
  ];
  // Rings use Y/Z section order; both ends are cut rather than a lathe.
  const cladding=[old,moss,pale,lime,pale,old,dark,old] as const;
  const fracture=[old,dark,pale,old,lime,dark,old,pale] as const;
  const end:V=[.135,-.11,.0],base:V=[X+.071,-.07,0];
  for(let i=0;i<left.length;i++){
    const j=(i+1)%left.length;
    g.quad(left[j],left[i],broken[i],broken[j],cladding[i],STONE);
    tri(g,left[i],left[j],base,old,STONE);
    tri(g,broken[j],broken[i],end,fracture[i],STONE);
  }
  // Broad unbroken straight measures on both long faces make the beam read
  // as moulded architectural stone even when its jagged end is partly hidden.
  const forward=(y:number)=>F+(.348-F)*(y+.34)/.50+.002;
  const rear=(y:number)=>B+(-.334-B)*(.17-y)/.53-.002;
  for(const [a,b,right,t] of [[-.269,-.187,.132,dark],[-.187,-.151,.120,lime],[-.038,.003,.055,old]] as const){
    g.quad([-.411,a,forward(a)],[right,a,forward(a)],[right,b,forward(b)],[-.411,b,forward(b)],t,STONE);
    g.quad([right,a,rear(a)],[-.411,a,rear(a)],[-.411,b,rear(b)],[right,b,rear(b)],t,STONE);
  }
  // The original Westwatch arrival looks nearly along the beam axis.
  // Carry the cut profile across that end too: three wide, straight
  // stone courses bridge a shallow recessed end face, not a painted disk.
  const face=X+.003;
  for(const [y0,y1,z0,z1,t] of [
    [-.264,-.197,-.244,.247,dark],[-.197,-.153,-.234,.236,lime],
    [-.117,-.078,-.218,.214,pale],[.035,.10,-.201,.195,old],
  ] as const) g.quad([face,y0,z0],[face,y0,z1],[face,y1,z1],[face,y1,z0],t,STONE);
  const chip:readonly V[]=[[.328,-.5,-.119],[U,-.5,-.07],[U,-.5,.142],[.35,-.5,.177],
    [.352,-.241,-.086],[.468,-.386,-.03],[.441,-.313,.124],[.327,-.155,.112]];
  g.quad(chip[0],chip[1],chip[2],chip[3],old,STONE);
  g.quad(chip[7],chip[6],chip[5],chip[4],pale,STONE);
  for(let i=0;i<4;i++){const j=(i+1)%4;g.quad(chip[j],chip[i],chip[i+4],chip[j+4],i===3?lime:old,STONE);}
}

function ruined(g:MedievalWorldPropBuilder,kind:MedievalPoiDressingKind,v:number){
  switch(kind){
    case "broken-column":
      turned(g,[[-.5,.002],[-.5,.45],[-.36,.45],[-.305,.37],[-.245,.337],
        [-.124,.31],[.25,.30],[.47,.281-v*.03],[.48,.002]],10,v*.39,
        (i,j)=>[j===7?dark:j===3?pale:i%3===0?dark:old,STONE],1);
      break;
    case "fallen-capital":
      chipBlock(g,-.04,-.5,.04,.66,.26,.63,.15,v,pale);
      chipBlock(g,.024,-.289,.017,.79,.7,.57,-.17,v+2,old);
      for(const x of [-.22,.19])g.box(x,-.04,.295,.073,.23,.053,dark,STONE);
      break;
    case "collapsed-masonry":
      for(const [x,y,z,w,h,d,a] of [
        [-.225,-.5,.125,.32,.63,.42,.3], [.224,-.5,.109,.374,.52,.36,-.25],
        [-.16,-.50,-.241,.41,.45,.32,-.18], [.231,-.5,-.242,.385,.47,.33,.2],
        [.046,-.106,.027,.49,.58-v*.16,.44,.4],
      ] as const)chipBlock(g,x,y,z,w,h,d,a,v,v===1?old:pale);
      break;
    case "carved-fragment":
      if(v===1){carvedArchRim(g);return;}
      chipBlock(g,-.05,-.5,.025,.68,.78,.70,-.12,v,old);
      g.box(-.118,-.038,.349,.42,.364,.041,pale,STONE);
      lin(g,-.261,-.12,-.092,.127,.371,.036,dark,STONE);
      lin(g,-.092,.127,.002,.055,.371,.036,dark,STONE);
      lin(g,-.19,-.072,-.078,.078,.372,.023,lime,STONE);
      break;
    case "broken-lintel":
      if(v===1){snappedLintel(g);return;}
      chipBlock(g,-.181,-.5,-.013,.552,.82,.65,.06,v,pale);
      chipBlock(g,.286,-.5,.062,.34,.624-v*.14,.57,-.235,v+3,old);
      g.box(-.185,-.247,.321,.485,.070,.027,dark,STONE);
      break;
  }
}
function shrine(g:MedievalWorldPropBuilder,kind:MedievalPoiDressingKind,v:number){
  switch(kind){
    case "shrine-plinth":
      g.box(0,-.412,0,.91,.176,.88,old,STONE);
      g.box(0,-.289,0,.79,.094,.76,pale,STONE);
      g.box(0,.026,0,v===0?.629:.660,.60,.598,v===0?old:pale,STONE);
      g.box(0,.352,0,.824,.085,.774,dark,STONE);
      g.box(0,.44,0,.884,.109,.83,lime,STONE);
      lin(g,-.13,-.026,0,.143,.301,.035,dark,STONE);
      lin(g,0,.143,.141,-.026,.301,.035,dark,STONE);
      break;
    case "marked-votive-stone":
      g.box(0,-.408,0,.846,.184,.81,old,STONE);
      chipBlock(g,0,-.318,0,.68,.789,.61,0,v,pale);
      for(const [x,y] of [[-.109,-.031],[.109,-.031],[-.109,.188],[.109,.188]] as const){
        lin(g,x,y,0,.079,.309,.032,v?dark:brass,v?STONE:METAL);
      }
      g.box(0,-.184,.307,.35,.027,.018,dark,STONE);
      break;
    case "offering-vessel":
      turned(g,[[-.5,.002],[-.5,.21],[-.393,.273],[-.276,.34],[-.12,.43],
        [.148,.481-v*.04],[.351,.405-v*.10],[.446,.33],[.5,.348],[.5,.259],[.39,.248],
        [.293,.237],[.218,.19],[.211,.002]],10,v*.31,
        (i,j)=>[j===7||j===8?(i%2?lime:glaze):j===5&&v?glaze:j>=9?old:clay,CERAMIC]);
      break;
    case "hanging-lantern":
      for(const x of [-.283,.283])for(const z of [-.283,.283])g.box(x,-.142,z,.046,.60,.046,iron,METAL);
      g.box(0,-.449,0,.63,.102,.63,iron,METAL);
      g.box(0,.179,0,.646,.066,.646,iron,METAL);
      const roof=.323,peak:V=[0,roof+v*.041,0],points=[[-.38,.208,-.38],[.38,.208,-.38],[.38,.208,.38],[-.38,.208,.38]] as const;
      for(let i=0;i<4;i++)tri(g,points[(i+1)%4],points[i],peak,brass,METAL);
      g.box(0,v===0?.383:.40425,0,.081,v===0?.132:.0925,.062,iron,METAL);
      for(const x of [-.048,.048])g.box(x,.452,0,.023,.096,.029,iron,METAL);
      g.box(0,.489,0,.09,.022,.031,brass,METAL);
      g.box(0,-.134,0,.133,.44,.132,v?lime:amber,CERAMIC);
      break;
    case "votive-incense-dish":
      turned(g,[[-.5,.002],[-.5,.175],[-.449,.263],[-.351,.264],
        [-.22,.32],[.047,.422],[.315,.465-v*.022],[.485,.45],
        [.498,.379],[.379,.346],[.156,.276],[-.038,.164],[-.04,.002]],10,v*.20,
        (_i,j)=>[j===6||j===7?brass:j>=9?cinder:glaze,j===6||j===7?METAL:CERAMIC]);
      for(const x of [-.095,.02,.093])g.box(x,.170,.008,.023,.432,.028,cinder,STONE);
      break;
  }
}
/** A surviving section of wall: two broad, bond-staggered lower courses
 * tie the two chipped crest ends together beneath an actual open break.
 * Flat face spans and horizontal bed joints distinguish it from rubble. */
function bondedParapet(g:MedievalWorldPropBuilder){
  // Exact previous mesh extremes; the native keep recipe/pose stays pinned.
  const L=-.4653505021348208,R=.45969893434602543,B=-.3826314680379489,F=.3993584015267143;
  type Slab=readonly [x0:number,x1:number,z0:number,z1:number,foot:number,y:number,flip:0|1,tint:Tint];
  const courses:readonly Slab[]=[
    [L,.067,B,F,-.5,-.192,0,old],
    [.075,R,B+.017,F-.012,-.5,-.196,1,old],
    [L+.021,-.153,B+.019,F-.017,-.218,.075,1,pale],
    [-.144,R-.018,B+.024,F-.024,-.224,.077,0,pale],
    [L+.047,-.073,B+.045,F-.034,.051,.399,0,pale],
    [.115,R-.071,B+.056,F-.05,.053,.197,1,old],
  ];
  for(const [a,b,c,d,floor,crest,flip,tint] of courses){
    const chip=crest>.15,ch=chip?.061:.024;
    const outline=flip
      ? [[a,c],[b-ch,c],[b,c+ch],[b,d],[a+ch,d],[a,d-ch]]
      : [[a+ch,c],[b,c],[b,d-ch],[b-ch,d],[a,d],[a,c+ch]];
    const down=outline.map(([x,z]):V=>[x,floor,z]);
    const up=outline.map(([x,z],i):V=>[x,crest-(chip?[0,.021,.067,.038,.010,.048][i]:.003*(i%2)),z]);
    const bottom:V=[(a+b)/2,floor,(c+d)/2],top:V=[(a+b)/2,crest-.005,(c+d)/2];
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      if(floor>-.25&&(i===0||i===3)){
        // Recessed foot of each upper course is a dark bed joint, not a
        // separate decal: both faces share this mesh's stone material.
        const lip=(k:number):V=>[down[k][0],floor+.029,down[k][2]];
        g.quad(down[j],down[i],lip(i),lip(j),dark,STONE);
        g.quad(lip(j),lip(i),up[i],up[j],tint,STONE);
      }else g.quad(down[j],down[i],up[i],up[j],chip&&(flip?i===5:i===2)?dark:tint,STONE);
      tri(g,up[j],up[i],top,i===2&&chip?old:tint,STONE);
      tri(g,down[i],down[j],bottom,tint,STONE);
    }
  }
}
function variantLandmark(g:MedievalWorldPropBuilder,kind:MedievalPoiDressingKind,v:number){
  switch(kind){
    case "keep-broken-parapet":
      if(v===1){bondedParapet(g);return;}
      for(const [x,z,w,d,a] of [[-.298,.058,.315,.676,.06],[.012,.02,.30,.70,-.025],[.309,-.047,.279,.66,-.07]] as const){
        chipBlock(g,x,-.5,z,w,.44,d,a,v,old);
      }
      chipBlock(g,-.215,-.104,.035,.454,.503,.63,.04,v+1,v?pale:old);
      chipBlock(g,.177,-.108,-.031,.387,v?.252:.346,.60,-.08,v+3,old);
      break;
    case "keep-split-gate-jamb":
      chipBlock(g,0,-.5,.025,.865,.22,.74,.074,v,old);
      chipBlock(g,-.035,-.297,-.005,.62,.785,.602,-.07,v+1,pale);
      g.box(-.048,.098,.296,.353,.102,.058,dark,STONE);
      g.box(-.138,-.005,.310,.062,.29,.028,v?old:iron,v?STONE:METAL);
      g.box(-.138,.124,.324,.205,.043,.021,dark,STONE);
      break;
    case "circle-low-kerbstones":
      chipBlock(g,-.258,-.5,-.022,.403,v?.79:.686,.68,-.067,v,old);
      chipBlock(g,.203,-.5,.039,.410,.942,.57,.090,v+1,pale);
      break;
    case "circle-split-standing-stone":
      chipBlock(g,-.134,-.5,.012,.552,.966,.69,.093,v,pale);
      chipBlock(g,.173,-.5,-.055,.406,v?.81:.69,.64,-.122,v+2,old);
      g.box(-.056,-.396,.023,.51,.09,.47,moss,STONE);
      break;
  }
}
export function buildMedievalPoiDressingArt(g:MedievalWorldPropBuilder,kind:MedievalPoiDressingKind,variant:number):void{
  const v=Number.isSafeInteger(variant)?((variant%2)+2)%2:0;
  const context=MEDIEVAL_POI_DRESSING_ART[kind].context;
  if(context==="ruined-structure")ruined(g,kind,v);
  else if(context==="used-shrine")shrine(g,kind,v);
  else variantLandmark(g,kind,v);
}
