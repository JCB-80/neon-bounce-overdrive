const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
 const { createServer } = await import('vite');
 const baseline=process.env.NEON_BASELINE_SOURCE;
 const fileNames=['src/main.ts','src/gameplay/TileSpawner.ts','src/ui/MobileHudOverlay.ts'];
 const plugins=baseline?[{name:'baseline-source',enforce:'pre',load(id){const name=fileNames.find(f=>id.replaceAll('\\','/').endsWith('/'+f)); if(name)return fs.readFileSync(path.join(baseline,name),'utf8');}}]:[];
 const out=path.resolve(process.env.NEON_EVIDENCE||'evidence');
 fs.mkdirSync(out,{recursive:true});
 const server = await createServer({ plugins, server:{host:'127.0.0.1',port:0},logLevel:'error' });
 await server.listen();
 const browser=await chromium.launch({executablePath:process.env.RSD_BROWSER_EXECUTABLE||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.evaluate(async()=>{
   const [{NeonLaneRenderer},{TileSpawner},{AudioMasterClock},{SwipeController},{EventBus}]=await Promise.all([
     import('/src/render/NeonLaneRenderer.ts'),import('/src/gameplay/TileSpawner.ts'),
     import('/src/core/AudioMasterClock.ts'),import('/src/input/SwipeController.ts'),import('/src/core/EventBus.ts')
   ]);
   let cue=null; window.proof={judgments:[],miss:false};
   const sync=TileSpawner.prototype.syncVisibleWindow;
   TileSpawner.prototype.syncVisibleWindow=function(nodes,...args){
    sync.call(this,nodes,...args);
    const idx=args[4]??nodes.findIndex((n,i)=>i>0&&!n.judged);
    cue=nodes[idx];
    if(!cue)return;
    const vis=this.activeMap.get(idx);
    const other=this.activeMap.get(idx+1);
    if (vis&&other) window.proof.rims=[vis.mainRim.material.color.getHex(),other.mainRim.material.color.getHex()];
   };
   const getX=SwipeController.prototype.getBallX;
   SwipeController.prototype.getBallX=function(){return cue?.xPos ?? getX.call(this);};
   const clock=AudioMasterClock.prototype.getSongTimeSec;
   AudioMasterClock.prototype.getSongTimeSec=function(){const t=clock.call(this);if(this.musicSource?.buffer)window.proof.audio=[this.musicSource.buffer.duration,t];return t;};
   const emit=EventBus.prototype.emit;
   EventBus.prototype.emit=function(name,data){
      if(name==='landing:judged')window.proof.judgments.push(data.grade);
      if(name==='run:miss')window.proof.miss=true;
      return emit.call(this,name,data);
   };
   window.forceMiss=()=>{SwipeController.prototype.getBallX=()=>cue?.xPos>0?-4:4;};
  });
  const label=baseline?'baseline':'candidate';
  await page.locator('#nb-play-btn').tap();
  await page.waitForFunction(()=>window.proof.audio?.[1]>.04&&window.proof.rims);
  await page.screenshot({path:path.join(out,label+'-cue.png')});
  await page.waitForFunction(()=>window.proof.judgments.includes('PERFECT'),{},{timeout:12000});
  if(!baseline){
    const badge=page.locator('#nb-judge[data-grade="PERFECT"].show');
    await badge.waitFor({state:'visible',timeout:7000});
    assert.equal(await badge.evaluate(el=>getComputedStyle(el).borderStyle),'double');
    assert.equal(await badge.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  }
  await page.screenshot({path:path.join(out,label+'-perfect.png')});
  await page.evaluate(()=>window.forceMiss());
  await page.waitForFunction(()=>window.proof.miss);
  if(!baseline)await page.locator('.nb-revive-miss').waitFor({state:'visible'});
  await page.screenshot({path:path.join(out,label+'-miss.png')});
  const proof=await page.evaluate(()=>window.proof);
  assert.ok(proof.audio[0]>10);
  console.log(label,JSON.stringify(proof));
 } finally {await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
