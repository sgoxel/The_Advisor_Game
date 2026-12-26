/** Original short, non-musical procedural dog bark. No external recording or
 * fetch. Audio context is created/resumed only from an explicit trusted user
 * gesture. One active voice; caller passes the one-shot alert pulse and actual
 * listener distance, never a per-frame generic alert. */
export function createDogBarkAudio(){
 let context:AudioContext|undefined,lastMs=-Infinity,disposed=false,active=false;
 return {async unlock(event:Event){
  if(disposed||!event.isTrusted||!globalThis.navigator?.userActivation?.isActive)return false;
  try{context??=new AudioContext();if(context.state==="suspended")await context.resume();return context.state==="running";}catch{return false;}
 },play(nowMs:number,distanceM:number,bark:boolean,volume=1){
  if(disposed||!bark||!context||context.state!=="running"||active||!Number.isFinite(nowMs)||nowMs-lastMs<850||!Number.isFinite(distanceM)||distanceM<0||distanceM>16||!Number.isFinite(volume)||volume<=0)return false;
  const audio=context,rate=audio.sampleRate,duration=.31,count=Math.floor(rate*duration),buffer=audio.createBuffer(1,count,rate),out=buffer.getChannelData(0);
  let state=0x6129a234,filtered=0,phase=0;
  for(let i=0;i<count;i++){
   const t=i/rate;state^=state<<13;state^=state>>>17;state^=state<<5;const noise=(state>>>0)/2147483648-1;
   filtered=.73*filtered+.27*noise;phase+=2*Math.PI*(126-51*t/duration)/rate;
   const env=Math.min(1,t/.023)*Math.max(0,1-t/duration)**1.8;
   out[i]=env*(.49*filtered+.32*Math.sin(phase)+.12*Math.sin(phase*2.03));
  }
  const voice=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();voice.buffer=buffer;
  filter.type="bandpass";filter.frequency.value=640;filter.Q.value=.6;
  gain.gain.value=Math.min(1,volume)*.28/(1+distanceM*.14);voice.connect(filter).connect(gain).connect(audio.destination);
  active=true;lastMs=nowMs;voice.onended=()=>{active=false;voice.disconnect();filter.disconnect();gain.disconnect();};voice.start();return true;
 },dispose(){disposed=true;active=false;const audio=context;context=undefined;void audio?.close().catch(()=>{});}};
}
