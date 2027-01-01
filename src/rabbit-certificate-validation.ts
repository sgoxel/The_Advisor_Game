import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "./config.ts";
import {greatCircleDistance,enuToPosition,canonicalCell} from "./planet.ts";
import {RABBIT_TERRITORY_LEVEL,type RabbitWarren} from "./rabbit-warren.ts";
import {rabbitForageDigest} from "./rabbit-forage-pilot-route.ts";
import type {RabbitForageCertificate} from "./rabbit-forage-state.ts";
const exactKeys=(v:object,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
export function validRabbitCertificate(value:unknown,warren:RabbitWarren):value is RabbitForageCertificate {
 if(!value||typeof value!=="object"||!exactKeys(value,["seed","foundation","code","route"]))return false;
 const c=value as Partial<RabbitForageCertificate>,r=c.route;
 if(c.seed!==WORLD_SEED||c.foundation!==WORLD_FOUNDATION_VERSION||!r||typeof r!=="object"||
  !exactKeys(r,["knots","east","north","yaw","duration"])||!Array.isArray(r.knots)||r.knots.length!==31||Object.keys(r.knots).length!==31||r.duration!==240)return false;
 const actor=warren.rabbits.find(a=>a.code===c.code);if(!actor)return false;
 const degrees=rabbitForageDigest(actor.code+"/FORAGE")%360,bearing=degrees*Math.PI/180;
 if(![r.east,r.north,r.yaw].every(Number.isFinite)||r.yaw!==(540-degrees)%360||
  Math.abs(r.east-Math.sin(bearing)*.25*30)>1e-8||Math.abs(r.north-Math.cos(bearing)*.25*30)>1e-8)return false;
 for(let i=0;i<r.knots.length;i++){
  const p=r.knots[i];if(!p||typeof p!=="object"||!exactKeys(p,["lon","lat","elevation"])||![p.lon,p.lat,p.elevation].every(Number.isFinite)||Math.abs(p.lat)>Math.PI/2||Math.abs(p.lon)>Math.PI)return false;
  if(canonicalCell(p.lon,p.lat,RABBIT_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id!==warren.territory)return false;
  const expected=i===0?actor.position:enuToPosition({east:Math.sin(bearing)*.25*i,north:Math.cos(bearing)*.25*i,up:0},actor.position);
  if(greatCircleDistance(p,expected)>1e-7)return false;
  if(i===0?Math.abs(p.elevation-actor.position.elevation)>1e-7:Math.abs(p.elevation-r.knots[i-1].elevation)>Math.tan(25*Math.PI/180)*.25+1e-9)return false;
 }
 return true;
}
export function freezeRabbitCertificate(c:RabbitForageCertificate):RabbitForageCertificate{
 const route=Object.freeze({...c.route,knots:Object.freeze(c.route.knots.map(p=>Object.freeze({...p})))});
 return Object.freeze({...c,route});
}
