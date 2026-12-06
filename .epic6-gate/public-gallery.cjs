const {chromium,expect}=require('@playwright/test');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
async function run() {
  const include50=process.env.INCLUDE_NA50==='1';
  const expectedPath=process.env.EXPECTED_GALLERY_FILE;
  if(include50) assert(expectedPath,'Expected a verified file manifest for the whole gate');
  const matches=expectedPath?JSON.parse(fs.readFileSync(expectedPath,'utf8')):null;
  const board=JSON.parse(fs.readFileSync('docs/tracker/board.json','utf8')).items;
  const browser=await chromium.launch();const result={};
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    for(let n=45;n<=(include50?50:49);n++) {
      const key='NA-'+n, story=board.find(x=>x.key===key);
      assert.equal(story.status,'In Acceptance');const url='https://nucleate-app-evidence.pages.dev/na-'+n+'/';
      assert.equal(story.gallery,url);
      assert.equal((await page.goto(url)).status(),200);
      await expect(page.getByRole('heading',{level:1})).toContainText(story.title);
      const videos=page.locator('video');await expect(videos).toHaveCount(story.criteria);
      result[key]=[];
      for(let ac=1;ac<=story.criteria;ac++) {
        const file='ac'+ac+'.mp4',video=videos.nth(ac-1);
        await expect(video.locator('source')).toHaveAttribute('src',file);
        const remote=await fetch(new URL(file,url));assert.equal(remote.status,200);
        const bytes=Buffer.from(await remote.arrayBuffer());
        const data={file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
        if(matches){assert.deepEqual(data,matches[key][ac-1],key+' '+file+' changed');}
        const decoded=spawnSync('ffmpeg',['-nostdin','-v','error','-xerror','-i','pipe:0','-map','0:v:0','-f','null','-'],{input:bytes,timeout:60000});
        assert.equal(decoded.status,0,key+' '+file+' failed to decode');
        await video.scrollIntoViewIfNeeded();
        await video.evaluate(async e=>{e.muted=true;await e.play()});
        await expect.poll(()=>video.evaluate(e=>e.currentTime),{timeout:20000}).toBeGreaterThan(.25);
        const when=await video.evaluate(e=>{e.pause();const t=e.duration/2;e.currentTime=t;return t});
        await expect.poll(()=>video.evaluate((e,t)=>!e.seeking&&e.readyState>=2&&Math.abs(e.currentTime-t)<.3,when),{timeout:20000}).toBe(true);
        await video.evaluate(async e=>{await e.play()});
        await expect.poll(()=>video.evaluate(e=>e.currentTime),{timeout:20000}).toBeGreaterThan(when+.25);
        const playback=await video.evaluate(e=>{
          e.pause();
          return {durationSeconds:e.duration,width:e.videoWidth,height:e.videoHeight,positionAfterResume:e.currentTime};
        });
        assert(playback.width>0&&playback.height>0&&playback.durationSeconds>0);
        result[key].push({...data,decoded:true,seekSeconds:when,...playback});
        console.log('FILM_VERIFIED',key,file,data.sha256,'decoded, played, sought and resumed');
      }
    }
  } finally {await browser.close()}
  fs.writeFileSync('gate-gallery-public.json',JSON.stringify(result,null,2)+'\n');
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
