import * as pc from "playcanvas";
import { readBuildInfo } from "./build-info.ts";
import { indexPropScaleFixture, planPropScaleFixture } from "./prop-scale-fixture.ts";
import { mountPropScaleFixture } from "./prop-scale-render.ts";
import { PROP_PHYSICS_PROFILES as profiles, type PropVec3 } from "./prop-physics-profile.ts";
import { createPropSolver } from "./prop-physics-solver.ts";
import { loadOfficialPilotAmmo } from "./residence-prop-pilot-render.ts";

const WINDOW_MS = 6_000;
const ACTIVE_CAP = 4;
const PASSIVE_CAP = 12;
const LOCK = "advisor-physics-field-sample-v1";
const FIELD = "advisor-prop-field-test";
type Solver = ReturnType<typeof createPropSolver>;
type Fixture = ReturnType<typeof mountPropScaleFixture>;
type Stage = "loading" | "ready" | "running" | "complete" | "invalid" | "error";
type Rotation = readonly [number, number, number, number];

function round(value:number){return Math.round(value*100)/100;}
function percentile(sorted:readonly number[],fraction:number){
  return sorted[Math.max(0,Math.ceil(sorted.length*fraction)-1)];
}
type Session = {
  app?:pc.AppBase; device?:pc.GraphicsDevice; fixture?:Fixture;
  observer?:ResizeObserver; run?:Run; pending:boolean; restoreAutoRender:boolean;
  status:HTMLElement; push:HTMLButtonElement; copy:HTMLButtonElement; output:HTMLTextAreaElement;
  dialog:HTMLDialogElement; canvas:HTMLCanvasElement;
  frames:number; dpr:number; resize?:()=>void; floorMaterial?:pc.StandardMaterial;
};
type Run = {
  solver?:Solver; result?:boolean; finish:(valid:boolean,reason?:string)=>void;
  frameMs:number[]; steps:number; stepMs:number; stepSamples:number;
  start?:number; lastFrame?:number; peakAwake:number; peakTravelM:number;
};

function createSurface(doc:Document, host:HTMLElement, previous?:HTMLCanvasElement){
  const canvas=doc.createElement("canvas");
  canvas.id=FIELD+"-canvas";
  canvas.setAttribute("aria-label","320 nesneli fizik deneme sahnesi");
  canvas.style.cssText="display:block;width:100%;height:100%;background:#201b16";
  if(previous)previous.replaceWith(canvas);else host.append(canvas);
  return canvas;
}

async function createPilotDevice(session:Session,host:HTMLElement,prefer:string,isCurrent:()=>boolean){
  if(prefer===pc.DEVICETYPE_WEBGPU){
    let attempted:pc.WebgpuGraphicsDevice|undefined;
    try{
      attempted=new pc.WebgpuGraphicsDevice(session.canvas,{antialias:true,featureLevel:"bare"});
      await attempted.initWebGpu(undefined,undefined);
      return attempted;
    }catch{
      attempted?.destroy();
      if(!isCurrent())return;
      session.canvas=createSurface(host.ownerDocument,host,session.canvas);
    }
  }
  return new pc.WebglGraphicsDevice(session.canvas,{antialias:true});
}

/** The portfolio-sized lab is lazy, separate from the active world and safe
 * to open or cancel without changing a save, campaign, or door access.
 * It measures rendered-frame callback spacing, not a standalone GPU timer. */
export function mountPropFieldTest(primary:pc.AppBase, button:HTMLButtonElement){
  const doc=button.ownerDocument,view=doc.defaultView;
  if(!view||button.dataset.propFieldMounted==="true")return;
  button.dataset.propFieldMounted="true";
  let current:Session|undefined;
  const rows=planPropScaleFixture("advisor-field-v1");
  const index=indexPropScaleFixture(rows);
  // A front-row box, loaded box, barrel and vase, with room to move outward.
  const targets=rows.slice(8,12),targetIds=new Set(targets.map(prop=>prop.id));

  function setStage(s:Session,stage:Stage,message:string){
    s.dialog.dataset.state=stage;
    s.status.textContent=message;
    if(stage==="invalid"||stage==="error"||stage==="complete")
      button.dispatchEvent(new CustomEvent("prop-field-test-status",{bubbles:true,detail:stage}));
  }

  function close(s:Session){
    if(current!==s)return;
    current=undefined;
    s.run?.finish(false,"Deneme kapatıldı.");
    s.observer?.disconnect();
    doc.removeEventListener("visibilitychange",checkFocus);
    view!.removeEventListener("blur",checkFocus);
    try{
      s.fixture?.dispose();
      s.floorMaterial?.destroy();
      if(s.app)s.app.destroy();else s.device?.destroy();
    }finally{
      primary.autoRender=s.restoreAutoRender;
      s.dialog.remove();
      if(button.isConnected)button.focus({preventScroll:true});
    }
  }

  function checkFocus(){
    const s=current;
    if(s?.run&&(doc.hidden||!doc.hasFocus()))s.run.finish(false,"Sekme arka plana geçti; ölçümü yeniden başlat.");
  }

  function launch(){
    if(current||!button.isConnected)return;
    const dialog=doc.createElement("dialog"),heading=doc.createElement("h2"),intro=doc.createElement("p"),
      toolbar=doc.createElement("div"),visual=doc.createElement("div"),status=doc.createElement("p"),
      push=doc.createElement("button"),copy=doc.createElement("button"),exit=doc.createElement("button"),
      output=doc.createElement("textarea"),style=doc.createElement("style");
    dialog.id=FIELD;heading.id=FIELD+"-title";
    dialog.setAttribute("aria-labelledby",heading.id);
    style.textContent="#"+FIELD+"::backdrop{background:rgba(16,13,10,.75)} #"+FIELD+" button{font:inherit;min-height:44px;padding:6px 12px;border:1px solid #928267;border-radius:5px;color:#fff;background:#463b2c;touch-action:manipulation} #"+FIELD+" button:disabled{opacity:.65}";
    dialog.style.cssText="box-sizing:border-box;width:min(920px,calc(100% - 1rem));max-height:calc(100% - 1rem);overflow:auto;padding:clamp(10px,3vw,20px);color:#fff4db;background:#28241b;border:1px solid #928267;border-radius:9px;line-height:1.4";
    heading.style.cssText="margin:0;font-size:clamp(1.15rem,4vw,1.5rem)";
    heading.textContent="Nesne fiziği deneme alanı";
    intro.textContent="320 nesnenin ayrı test sahnesi. Sonuç oyunun tamamını temsil etmez.";
    intro.style.margin="5px 0 8px";
    toolbar.style.cssText="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0";
    visual.style.cssText="height:min(46dvh,480px);min-height:150px;overflow:hidden;border-radius:5px";
    status.role="status";status.ariaLive="polite";status.style.margin="8px 0";
    push.type=copy.type=exit.type="button";
    push.id=FIELD+"-push";copy.id=FIELD+"-copy";exit.id=FIELD+"-close";
    push.textContent="Nesneleri it ve ölç (6 sn)";copy.textContent="Sonucu kopyala";exit.textContent="Oyuna dön";
    push.disabled=true;copy.disabled=true;
    output.id=FIELD+"-result";output.readOnly=true;output.hidden=true;output.rows=4;
    output.setAttribute("aria-label","Nesne fiziği deneme sonucu");
    output.style.cssText="box-sizing:border-box;width:100%;padding:6px;font:inherit;font-size:.87rem;color:inherit;background:#171510";
    toolbar.append(push,copy,exit);
    const canvas=createSurface(doc,visual);
    dialog.append(style,heading,intro,toolbar,visual,status,output);
    doc.body.append(dialog);
    const s:Session={dialog,canvas,status,push,copy,output,pending:false,restoreAutoRender:primary.autoRender,frames:0,dpr:0};
    current=s;
    try{dialog.showModal();primary.autoRender=false;}
    catch{current=undefined;dialog.remove();return;}
    setStage(s,"loading","Sahne hazırlanıyor. Fizik motoru henüz yüklenmedi.");
    exit.addEventListener("click",()=>{dialog.close();close(s);});
    dialog.addEventListener("close",()=>close(s),{once:true});
    dialog.addEventListener("keydown",event=>event.stopPropagation());
    doc.addEventListener("visibilitychange",checkFocus);
    view!.addEventListener("blur",checkFocus);
    push.addEventListener("click",()=>void capture(s));
    copy.addEventListener("click",async()=>{
      try{await view!.navigator.clipboard.writeText(output.value);status.textContent="Sonuç kopyalandı.";}
      catch{output.focus();output.select();status.textContent="Sonuç seçildi. Tarayıcının kopyalama komutunu kullan.";}
    });
    void startScene(s,visual);
  }

  async function startScene(s:Session,host:HTMLElement){
    try{
      const device=await createPilotDevice(s,host,primary.graphicsDevice.deviceType,()=>current===s);
      if(!device)return;
      if(current!==s){device.destroy();return;}
      s.device=device;
      const options=new pc.AppOptions();
      options.graphicsDevice=device;
      options.componentSystems=[pc.RenderComponentSystem,pc.CameraComponentSystem,pc.LightComponentSystem];
      options.resourceHandlers=[];
      const app=s.app=new pc.AppBase(s.canvas);
      app.init(options);
      app.scene.ambientLight=new pc.Color(.48,.43,.38);
      const fixture=s.fixture=mountPropScaleFixture(app,app.root,rows);
      const ground=new pc.Entity("Deneme alanı zemini",app);
      ground.addComponent("render",{type:"box",castShadows:false});
      const floorMaterial=s.floorMaterial=new pc.StandardMaterial();
      floorMaterial.diffuse=new pc.Color(.32,.28,.23);floorMaterial.update();
      ground.render!.meshInstances[0].material=floorMaterial;
      ground.setLocalPosition(0,-.11,9.55);ground.setLocalScale(23,.2,24);
      app.root.addChild(ground);
      const camera=new pc.Entity("Deneme alanı kamerası",app);
      camera.addComponent("camera",{projection:pc.PROJECTION_ORTHOGRAPHIC,clearColor:new pc.Color(.12,.10,.08),nearClip:.1,farClip:100});
      camera.setLocalPosition(0,29,-19);camera.lookAt(0,0,9.3);app.root.addChild(camera);
      const light=new pc.Entity("Deneme alanı ışığı",app);
      light.addComponent("light",{type:"directional",intensity:1.45,color:new pc.Color(1,.90,.78),castShadows:false});
      light.setLocalEulerAngles(50,-30,0);app.root.addChild(light);
      const resize=s.resize=()=>{
        if(current!==s)return;
        const width=Math.round(host.clientWidth),height=Math.round(host.clientHeight);
        if(width<=0||height<=0)return;
        const nextDpr=Math.min(1.5,view!.devicePixelRatio||1);
        if(s.run&&s.dpr!==0&&
           (device.width!==Math.round(width*nextDpr)||device.height!==Math.round(height*nextDpr))){
          s.run.finish(false,"Ekran boyutu değişti; ölçümü yeniden başlat.");
        }
        s.dpr=nextDpr;
        device.maxPixelRatio=1;
        // CSS keeps its own size. Rendering is capped at 1.5 device pixels
        // per CSS pixel on high-density phones and reported with the result.
        device.resizeCanvas(Math.round(width*nextDpr),Math.round(height*nextDpr));
        camera.camera!.orthoHeight=Math.max(10.2,11.0*height/width);
      };
      s.observer=new ResizeObserver(resize);s.observer.observe(host);resize();
      device.on("devicelost",()=>{
        const running=s.run;
        if(running)running.finish(false,"Grafik aygıtı kesildi; sonuç kullanılamaz.");
        if(current===s){s.push.disabled=true;setStage(s,"error","Grafik aygıtı kesildi. Alanı kapatıp yeniden aç.");}
      });
      app.on("update",(dt:number)=>{
        const run=s.run,solver=run?.solver;
        if(!run||!solver)return;
        const begin=performance.now();
        run.steps+=solver.step(dt);
        run.stepMs+=performance.now()-begin;run.stepSamples++;
        let awake=0;
        for(const prop of targets){
          const next=solver.snapshot(prop.id);
          if(!next)continue;
          if(next.awake)awake++;
          const [x,y,z]=next.centreM,[x0,y0,z0]=prop.centreM;
          run.peakTravelM=Math.max(run.peakTravelM,Math.hypot(x-x0,y-y0,z-z0));
          if(next.awake||Math.hypot(...next.velocityMps)>.001)
            fixture.setPose(prop.id,next.centreM,next.orientation as Rotation);
        }
        run.peakAwake=Math.max(run.peakAwake,awake);
        fixture.flush();
      });
      app.on("frameend",()=>{
        if(current!==s)return;
        if(s.frames<3&&++s.frames===3&&!s.pending){s.push.disabled=false;setStage(s,"ready",`${fixture.report().registered} nesne hazır. Ölçüm sırasında bu sekmede kal.`);}
        const run=s.run;
        if(!run?.solver)return;
        if(doc.hidden||!doc.hasFocus()){checkFocus();return;}
        const time=performance.now();
        if(run.start===undefined){run.start=time;run.lastFrame=time;return;}
        if(run.lastFrame!==undefined&&time>run.lastFrame)run.frameMs.push(time-run.lastFrame);
        run.lastFrame=time;
        if(time-run.start>=WINDOW_MS)
          run.finish(run.frameMs.length>=12&&run.peakTravelM>.10,"Yeterli kare ya da nesne hareketi ölçülemedi.");
      });
      app.start();
    }catch{
      if(current===s){setStage(s,"error","Deneme sahnesi açılamadı. Oyuna dönüp yeniden deneyebilirsin.");s.push.disabled=true;}
    }
  }

  function showResult(s:Session,run:Run,solver:Solver){
    const build=readBuildInfo(),samples=run.frameMs.sort((a,b)=>a-b),visual=s.fixture!.report(),
      used=(performance as Performance & {memory?:{usedJSHeapSize?:number}}).memory?.usedJSHeapSize;
    const summary=[
      `Nesne fiziği test alanı | ${build.version} (${build.fullSha})`,
      `${s.device?.deviceType} · ${s.device?.width}×${s.device?.height} px · ${round(((run.lastFrame??0)-(run.start??0))/1000)} sn · ${samples.length} kare aralığı`,
      `Kare aralığı: medyan ${round(percentile(samples,.5))} ms, p95 ${round(percentile(samples,.95))} ms`,
      `${visual.registered} çizilen nesne · ${visual.batches} çizim grubu · ${solver.counts().dynamic} dinamik gövde · ${solver.passiveCount()} pasif gövde · en çok ${run.peakAwake} uyanık`,
      `Fizik: ${run.steps} alt adım · kare başına ortalama ${round(run.stepMs/Math.max(1,run.stepSamples))} ms (CPU) · en fazla hareket ${round(run.peakTravelM)} m`,
      ...(Number.isFinite(used)?[`Sekmenin yaklaşık JS heap kullanımı: ${round(used!/1048576)} MiB`]:[]),
      "Ölçüm ayrı sahneye aittir. Kırılma ve bütün oyun performansı bu denemenin kapsamında değildir.",
    ];
    s.output.value=summary.join("\n");s.output.hidden=false;s.copy.disabled=false;
    setStage(s,"complete","Ölçüm tamamlandı. Sonucu kopyalayabilirsin.");
  }

  async function capture(s:Session){
    if(current!==s||!s.fixture||!s.device||s.pending||s.run||s.frames<3)return;
    if(doc.hidden||!doc.hasFocus()){setStage(s,"invalid","Ölçüm için oyun sekmesi önde olmalı.");return;}
    const locks=view!.navigator.locks;
    if(!locks){setStage(s,"invalid","Bu tarayıcı sekmeler arası ölçüm kilidini desteklemiyor; Chrome ile dene.");return;}
    s.pending=true;s.push.disabled=true;s.copy.disabled=true;s.output.hidden=true;s.output.value="";
    setStage(s,"loading","Fizik motoru hazırlanıyor.");
    try{
      await locks.request(LOCK,{ifAvailable:true,mode:"exclusive"},async lock=>{
        if(current!==s)return;
        if(!lock){setStage(s,"invalid","Başka bir oyun sekmesinde ölçüm açık. Onu kapatıp tekrar dene.");return;}
        let resolveRun:()=>void=()=>{};
        const done=new Promise<void>(resolve=>{resolveRun=resolve;});
        const run:Run={
          finish(valid,reason){
            if(run.result!==undefined)return;
            run.result=valid;
            if(s.run===run)s.run=undefined;
            try{
              if(current===s){
                if(valid&&run.solver)showResult(s,run,run.solver);
                else setStage(s,"invalid",reason??"Ölçüm iptal edildi.");
              }
            }finally{
              try{run.solver?.dispose();}
              finally{run.solver=undefined;resolveRun();}
            }
          },
          frameMs:[],steps:0,stepMs:0,stepSamples:0,peakAwake:0,peakTravelM:0,
        };
        s.run=run;
        const timeout=view!.setTimeout(()=>run.finish(false,"Ölçüm gereken sürede ilerlemedi; yeniden dene."),30_000);
        try{
          const load=loadOfficialPilotAmmo().then(backend=>({backend}),()=>null);
          const outcome=await Promise.race([load,done.then(()=>null)]);
          if(run.result!==undefined||current!==s)return;
          if(!outcome){run.finish(false,"Fizik motoru yüklenemedi. Bağlantıyı kontrol edip yeniden dene.");return;}
          if(doc.hidden||!doc.hasFocus()){checkFocus();return;}
          const solver=run.solver=createPropSolver(outcome.backend,ACTIVE_CAP,PASSIVE_CAP);
          if(!solver.add("field-floor",{...profiles.bearingWall,sizeM:[23,.2,24]},[0,-.11,9.55]))throw Error("floor");
          for(const row of targets){
            s.fixture!.setPose(row.id,row.centreM,row.yawRad);
            if(!solver.addPassive(row.id,profiles[row.profile],row.centreM)||!solver.promote(row.id))throw Error("admission");
          }
          const neighbours=index.nearby(0,1.4,3.4,PASSIVE_CAP,targetIds);
          for(const row of neighbours)if(!solver.addPassive(row.id,profiles[row.profile],row.centreM))throw Error("passive");
          s.fixture!.flush();
          for(const row of targets){
            const mass=profiles[row.profile].massKg,impulse:PropVec3=[0,mass*.85,-mass*2.15];
            if(!solver.impulse(row.id,impulse))throw Error("impulse");
          }
          setStage(s,"running","Ölçülüyor… 6 saniye boyunca bu sekmede kal.");
          await done;
        }catch{run.finish(false,"Nesne fiziği denemesi başlatılamadı.");}
        finally{view!.clearTimeout(timeout);}
      });
    }catch{if(current===s)setStage(s,"invalid","Ölçüm başlatılamadı. Yeniden dene.");}
    finally{if(current===s){s.pending=false;s.push.disabled=s.dialog.dataset.state==="error";}}
  }

  button.addEventListener("click",launch);
  primary.once("destroy",()=>{
    button.removeEventListener("click",launch);
    if(current)close(current);
  });
}
