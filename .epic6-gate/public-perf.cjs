const {chromium,devices}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch();
 try {
  for(const [path,role,label] of [['/','heading','Sign in to your chapter'],['/demo','textbox','Code'],['/components','heading','Components']]){
   const ctx=await browser.newContext({...devices['Pixel 7'],viewport:{width:390,height:844}});
   try {
    const p=await ctx.newPage();const c=await ctx.newCDPSession(p);
    await c.send('Network.enable');await c.send('Network.setCacheDisabled',{cacheDisabled:true});
    await c.send('Network.emulateNetworkConditions',{offline:false,latency:165,downloadThroughput:9000000/8*.9,uploadThroughput:1500000/8*.9,connectionType:'cellular4g'});
    await c.send('Emulation.setCPUThrottlingRate',{rate:4});
    await p.addInitScript(()=>{
     window.gateVitals={lcp:0,cls:0};let prior=0,start=0,total=0;
     new PerformanceObserver(batch=>{for(const e of batch.getEntries())window.gateVitals.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});
     new PerformanceObserver(batch=>{for(const e of batch.getEntries()){if(e.hadRecentInput)continue;if(e.startTime-prior>1000||e.startTime-start>5000){start=e.startTime;total=0}prior=e.startTime;total+=e.value;window.gateVitals.cls=Math.max(window.gateVitals.cls,total)}}).observe({type:'layout-shift',buffered:true});
    });
    const response=await p.goto(new URL(path,'https://demo.nucleate.app').href);assert.equal(response.status(),200);
    await p.getByRole(role,{name:label,exact:true}).first().waitFor({state:'visible',timeout:30000});
    await p.evaluate(()=>document.fonts.ready);await p.waitForFunction(()=>window.gateVitals.lcp>0,undefined,{timeout:15000});
    await p.waitForTimeout(2500);
    const obs=await p.evaluate(()=>({...window.gateVitals,ttfb:performance.getEntriesByType('navigation')[0].responseStart}));
    console.log('PUBLIC_PREVIEW',path,JSON.stringify({...obs,width:390,cpu:4,profile:'Fast 4G'}));
   } finally{await ctx.close()}
  }
 } finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
