import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { wrapWorkshop } from './support/wrap-workshop';
test('measure warm signed-in reads and a mobile budget edit', async({page}) => {
  const host = new URL(String(test.info().project.use.baseURL)).hostname;
  expect(['localhost','127.0.0.1']).toContain(host);
  await page.setViewportSize({width:390,height:844});
  const chapter=await wrapWorkshop(page,'day');
  await chapter.signInAs('nora');
  const reads=[['event list',chapter.at+'/events'],['event detail',chapter.at+'/events/sample-workshop'],['event crew',chapter.url],['proposals',chapter.at+'/proposals']];
  const samples: number[][] = reads.map(()=>[]);
  for(let repetition=0; repetition<=30; repetition++) {
    for(const [i, [, url]] of reads.entries()) {
      const start=performance.now();
      const result=await page.request.get(url); await result.body();
      const elapsed=performance.now()-start;
      expect(result.status()).toBe(200); await result.dispose();
      if(repetition) samples[i].push(elapsed);
    }
  }
  for(const [i,[name]] of reads.entries()) {
    const values=samples[i].sort((a,b)=>a-b);
    const p95ms=values[Math.ceil(.95*values.length)-1];
    console.log('LOCAL_READ_ROUND_TRIP',name,JSON.stringify({n:values.length,p95ms,maxms:values.at(-1)}));
    expect.soft(p95ms,`Warm ${name} reads at the 95th percentile`).toBeLessThan(150);
  }
  await chapter.visit('nora');
  await page.getByLabel('Budget item').fill('Name badges');
  await page.getByLabel('Planned (DKK)').fill('22.01');
  await page.getByLabel('Spent (DKK)').fill('20.15');
  await page.getByRole('button',{name:'Add budget line'}).press('Enter');
  const edit=page.getByRole('button',{name:'Edit Name badges',exact:true});
  await edit.scrollIntoViewIfNeeded();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await edit.evaluate(button=>{
    button.addEventListener('click',()=>performance.mark('crew-edit-input'),{once:true,capture:true});
    const observer=new MutationObserver(()=>{
      if (!document.querySelector('main')?.textContent?.includes('Save changes')) return;
      observer.disconnect();requestAnimationFrame(()=>performance.mark('crew-edit-frame'));
    });observer.observe(document.body,{subtree:true,childList:true,characterData:true});
  });
  await edit.click();
  await expect(page.getByLabel('Budget item')).toHaveValue('Name badges');
  await page.waitForFunction(()=>performance.getEntriesByName('crew-edit-frame').length>0);
  const feedback=await page.evaluate(()=>performance.measure('crew-edit-feedback','crew-edit-input','crew-edit-frame').duration);
  console.log('BUDGET_EDIT_LOCAL_FEEDBACK_MS',feedback);
  expect(feedback,'Visible feedback after editing the budget').toBeLessThan(100);
  await cdp.detach();
});