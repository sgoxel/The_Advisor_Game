/** Next strict boundary of a periodic schedule, measured in the same integer
 * clock as the phase resolver. Does not advance a creature or generate data.
 * Callers supply immutable, sorted legal target-change boundaries. */
export function nextLivingTargetBoundary(second:number,boundaries:readonly number[],period:number):number|undefined{
 if(!Number.isSafeInteger(second)||!Number.isSafeInteger(period)||period<=0||second<0||second>=period||
  !boundaries.length)return undefined;
 let previous=-1;
 for(const boundary of boundaries){
   if(!Number.isSafeInteger(boundary)||boundary<0||boundary>=period||boundary<=previous)return undefined;
   previous=boundary;
 }
 const next=boundaries.find(boundary=>boundary>second);
 return next===undefined?period-second+boundaries[0]:next-second;
}
