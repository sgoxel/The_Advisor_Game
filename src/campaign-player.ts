/** First-class principal of the single player in an accepted campaign.
 * This is NOT a simulated resident or the Advisor's selected protagonist.
 * It is derived from the exact active and persisted campaign, never by a
 * caller-supplied actor code. No player record or migration is necessary. */
import {campaignIdFor,validateCampaign,type CampaignRecord} from "./campaign.ts";
export type CampaignPlayerPrincipal=Readonly<{kind:"campaign-player";campaign:string;seed:string;code:string}>;
export function campaignPlayerPrincipal(active:CampaignRecord|undefined,persisted:CampaignRecord|undefined,worldSeed:string):CampaignPlayerPrincipal|undefined{
 if(!validateCampaign(active)||!validateCampaign(persisted)||active.seed!==worldSeed||active.seed!==persisted.seed||
  active.id!==persisted.id||active.createdAtMs!==persisted.createdAtMs||active.version!==persisted.version||
  active.id!==campaignIdFor(active.seed,active.createdAtMs))return;
 return Object.freeze({kind:"campaign-player",campaign:active.id,seed:active.seed,code:`${active.seed}/CAMPAIGN/${active.id}/PLAYER`});
}
