/** A small query-only index over immutable scheduled facts. No routes, models,
 * population generation, persistent interaction state, or actual movement.
 * The owner supplies canonical spatial cells and exact half-open time spans.
 * Build cost is separate from query cost; a query never scans unrelated cells. */
export type ResidentTimeRow=Readonly<{id:string;cell:string;start:number;end:number}>;
type Node={center:number;starts:readonly ResidentTimeRow[];ends:readonly ResidentTimeRow[];left?:Node;right?:Node};
function build(rows:readonly ResidentTimeRow[]):Node|undefined{
 if(!rows.length)return;
 const center=rows.map(r=>r.start+(r.end-r.start)/2).sort((a,b)=>a-b)[Math.floor(rows.length/2)];
 const left:ResidentTimeRow[]=[],right:ResidentTimeRow[]=[],here:ResidentTimeRow[]=[];
 for(const row of rows){if(row.end<=center)left.push(row);else if(row.start>center)right.push(row);else here.push(row);}
 // At least one median interval contains its own interior midpoint.
 if(!here.length)throw Error('invalid interval partition');
 return {center,starts:[...here].sort((a,b)=>a.start-b.start),ends:[...here].sort((a,b)=>b.end-a.end),left:build(left),right:build(right)};
}
export function createResidentLocalTimeIndex(rows:readonly ResidentTimeRow[]){
 const cells=new Map<string,ResidentTimeRow[]>();
 for(const r of rows){if(!r.id||!r.cell||!Number.isSafeInteger(r.start)||!Number.isSafeInteger(r.end)||r.end<=r.start)throw Error('invalid scheduled record');const copy=Object.freeze({...r});const bucket=cells.get(copy.cell)??[];bucket.push(copy);cells.set(copy.cell,bucket);}
 const roots=new Map([...cells].map(([k,v])=>[k,build(v)]));
 return {query(cellKeys:readonly string[],second:number){
  if(!Number.isFinite(second))throw Error('invalid lookup time');
  let examined=0,nodes=0;const matches=new Set<string>();
  const visit=(node:Node|undefined)=>{if(!node)return;nodes++;
   if(second<node.center){for(const r of node.starts){examined++;if(r.start>second)break;matches.add(r.id);}visit(node.left);}
   else{for(const r of node.ends){examined++;if(r.end<=second)break;matches.add(r.id);}visit(node.right);}
  };
  for(const cell of new Set(cellKeys))visit(roots.get(cell));
  return {ids:[...matches].sort(),examined,nodes};
 }};
}

// Local standing-area schedules are constructed once per area/day.
// A changed character refreshes only that character's schedule rows; a tree
// rebuild reuses the other immutable rows and cannot generate their plans.
export function createStandingAreaSchedule(
  memberIndices: readonly number[],
  buildMember: (index: number) => { code: string; rows: readonly ResidentTimeRow[] },
  revision: number,
) {
  const members = new Map<string, { index: number; rows: readonly ResidentTimeRow[] }>();
  for (const index of memberIndices) {
    const member = buildMember(index);
    members.set(member.code, { index, rows: member.rows });
  }
  const tree = () => createResidentLocalTimeIndex([...members.values()].flatMap(member => member.rows));
  let lookup = tree();
  return {
    revision,
    refresh(change: { revision: number; codes: readonly string[] }, build = buildMember) {
      let changed = false;
      for (const code of new Set(change.codes)) {
        const previous = members.get(code);
        if (!previous) continue;
        const member = build(previous.index);
        if (member.code !== code) throw Error("standing member identity changed");
        members.set(code, { index: previous.index, rows: member.rows });
        changed = true;
      }
      if (changed) lookup = tree();
      this.revision = change.revision;
    },
    query(cell: string, second: number) {
      const result=lookup.query([cell],second);
      return { ...result, indices: result.ids.map(code => members.get(code)!.index) };
    },
  };
}


/** Bounded immutable roster retention independent of transient geometry anchors.
 * Weight is an admission estimate, not JavaScript heap measurement. Values
 * are not copied or regenerated; only actual budget/entry eviction may miss. */
export function createStandingRosterCache<T>(maxEntries=64,maxBytes=12*1024*1024){
  if(!Number.isSafeInteger(maxEntries)||maxEntries<1||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw RangeError("invalid standing roster budget");
  const rows=new Map<string,{value:T;bytes:number}>();let bytes=0,hits=0,misses=0,evictions=0;
  return {
    read(key:string):T|undefined{const row=rows.get(key);if(!row){misses++;return undefined;}hits++;rows.delete(key);rows.set(key,row);return row.value;},
    remember(key:string,value:T,weight:number):boolean{
      if(!key||!Number.isSafeInteger(weight)||weight<1||weight>maxBytes)return false;
      const old=rows.get(key);if(old){bytes-=old.bytes;rows.delete(key);}
      while(rows.size>=maxEntries||bytes+weight>maxBytes){const oldest=rows.keys().next().value!;bytes-=rows.get(oldest)!.bytes;rows.delete(oldest);evictions++;}
      rows.set(key,{value,bytes:weight});bytes+=weight;return true;
    },
    stats(){return {entries:rows.size,estimatedBytes:bytes,hits,misses,evictions};},
  };
}
