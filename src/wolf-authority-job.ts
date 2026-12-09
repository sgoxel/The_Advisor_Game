import type {WolfNativeTile} from "./wolf-native-corridor.ts";
import type {WildWolfPack,WolfTerritory} from "./wild-wolf-pack.ts";
import type {Tile} from "./world.ts";
type Address=readonly[number,number];
export type WolfAuthorityJob=(
  {phase:"nominate";cell:Address} |
  {phase:"certify";cell:Address;tiles:readonly WolfNativeTile[]}
)&{kind:"wolf-authority";ticket:number};
type Nomination={phase:"nominate";status:string;region?:string;landmark?:string;cell?:Address;required?:readonly Tile[]};
export type WolfAuthorityProof={phase:"certify";status:string;pack?:WildWolfPack;territory?:WolfTerritory;seed?:string;foundation?:string};
export type WolfAuthorityReply={kind:"wolf-authority";ticket:number;seed:string;workerMs:number;
  result:Nomination|WolfAuthorityProof|null;error?:string};
