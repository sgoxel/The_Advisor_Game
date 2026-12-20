/** Persistent cards. A slot's local shape never changes after initialization. */
export type GrassSlotBank = Readonly<{ key: string; maxRoots: number; planes: 1 | 2 }>;
type Bank = GrassSlotBank & { first: number; allocated: number; free: number[] };
type Assigned = { bank: Bank; first: number };

export class StableGrassSlots<T> {
  readonly capacity: number;
  private readonly banks = new Map<string, Bank>();
  private readonly live = new Map<T, Assigned>();
  private readonly draws: number[] = [];
  private readonly drawForCard: Int32Array;
  initialized = 0;

  constructor(config: readonly GrassSlotBank[]) {
    let first = 0;
    for (const bank of config) {
      this.banks.set(bank.key, { ...bank, first, allocated: 0, free: [] });
      first += bank.maxRoots * bank.planes;
    }
    this.capacity = first;
    this.drawForCard = new Int32Array(first).fill(-1);
  }

  get count() { return this.draws.length; }
  cardsFor(root: T) {
    const r = this.live.get(root);
    return r ? Array.from({ length:r.bank.planes }, (_, j) => r.first+j) : [];
  }

  sync(roots: readonly T[], bankFor: (root: T) => string, rebase: boolean, action: {
    initialize: (root: T, card: number, plane: number) => void;
    position: (root: T, first: number, planes: number) => void;
    draw: (drawIndex: number, card: number) => void;
  }) {
    const next = new Set(roots);
    for (const [root, slot] of this.live) {
      if (next.has(root)) continue;
      for (let j=0; j<slot.bank.planes; j++){
        const card=slot.first+j, index=this.drawForCard[card], tail=this.draws.pop()!;
        if(index<this.draws.length){
          this.draws[index]=tail;this.drawForCard[tail]=index;action.draw(index,tail);
        }
        this.drawForCard[card]=-1;
      }
      slot.bank.free.push(slot.first);
      this.live.delete(root);
    }
    for (const root of next) {
      const retained=this.live.get(root);
      if(retained){
        if(rebase)action.position(root,retained.first,retained.bank.planes);
        continue;
      }
      const bank=this.banks.get(bankFor(root));
      if(!bank)throw new Error("Unknown grass geometry bank");
      let first=bank.free.pop();
      if(first===undefined){
        if(bank.allocated===bank.maxRoots)throw new Error("Grass geometry bank exceeded its scoped budget");
        first=bank.first+bank.allocated++*bank.planes;
        this.initialized++;
        for(let j=0;j<bank.planes;j++)action.initialize(root,first+j,j);
      }
      this.live.set(root,{bank,first});
      action.position(root,first,bank.planes);
      for(let j=0;j<bank.planes;j++){
        const card=first+j,index=this.draws.length;
        this.drawForCard[card]=index;this.draws.push(card);action.draw(index,card);
      }
    }
  }
}

/** Avoid uploading intervening retained slots when updates are disjoint. */
export function uploadGrassRanges(items: ReadonlySet<number>, itemBytes:number, offset:number,
                                  upload:(start:number, length:number)=>void) {
  let low=-1,high=-1,bytes=0;
  const flush=()=>{
    if(low<0)return;
    const length=(high-low+1)*itemBytes;
    upload(offset+low*itemBytes,length);bytes+=length;
  };
  for(const i of [...items].sort((a,b)=>a-b)){
    if(i!==high+1||low<0){flush();low=i;}
    high=i;
  }
  flush();
  return bytes;
}