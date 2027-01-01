import type {LonLat} from "./planet.ts";
import type {NativeCorridorTile} from "./native-land-corridor.ts";
import type {RabbitForageCertificate} from "./rabbit-forage-state.ts";
import type {Tile} from "./world.ts";
export type RabbitAuthorityJob=(
 {phase:"rabbit-nominate";locator:LonLat;territory:string} |
 {phase:"rabbit-certify";locator:LonLat;territory:string;ownerCode:string;tiles:readonly NativeCorridorTile[]}
)&{kind:"wolf-authority";ticket:number};
export type RabbitAuthorityResult=
 {phase:"rabbit-nominate";status:string;territory:string;ownerCode?:string;required?:readonly Tile[]} |
 {phase:"rabbit-certify";status:string;territory:string;certificate?:RabbitForageCertificate};
