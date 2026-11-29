const { chromium }=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {createServer}=await import('vite');
  const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await server.listen();
  const browser=await chromium.launch({executablePath:process.env.RSD_BROWSER_EXECUTABLE||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
    const recovery=await page.evaluate(async()=>{
      const {StageTourMode}=await import('/src/modes/StageTourMode.ts');
      let requests=0;
      const original=window.fetch;
      const generated={duration:37}, recorded={duration:47};
      const generator={
        synthesizeOriginalTrack(){return generated;},
        generateProceduralChart(){return ['procedural'];},
        generateFromAudioBuffer(buf){return [buf===recorded?'recorded':'wrong-buffer'];}
      };
      const mode=new StageTourMode(generator), track=mode.getBuiltinTracks()[0];
      const context={decodeAudioData:async()=>recorded};
      window.fetch=async(...args)=>{
        if(String(args[0])!==track.audioUrl)return original(...args);
        return ++requests<=2?new Response(null,{status:503}):new Response(new ArrayBuffer(1));
      };
      try{
        const result=[];
        for(let i=0;i<4;i++){
          const stage=await mode.loadBuiltinStage(context,track.id);
          result.push(stage.nodes[0]);
        }
        return {result,requests};
      }finally{window.fetch=original;}
    });
    assert.deepEqual(recovery,{result:['procedural','procedural','recorded','recorded'],requests:3});
    await page.locator('#nb-play-btn').tap();
    await page.waitForFunction(()=>{const bar=document.querySelector('#nb-prog-fill');return bar&&parseFloat(bar.style.width)>0;},{},{timeout:20000});
    assert.ok(await page.locator('#gl-canvas').isVisible());
    console.log('PASS: 2 temporary failures preserve procedural timing; recovery uses recorded track and chart; next load reuses recorded cache; mobile-width game canvas and advancing progress verified.');
  }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
