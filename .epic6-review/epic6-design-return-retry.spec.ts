import { mkdirSync, writeFileSync } from 'node:fs';
import { addDays, dateIn, momentOf } from '@nucleate/shared';
import { test, expect, type Page, type Locator } from '@playwright/test';
import { wrapWorkshop } from './support/wrap-workshop';
import { workshop } from './support/workshop';
import { inbox, endAccess } from './support/inbox';
import { returnToMemberTab, holdMemberResponse } from './support/member-tab';
import { gammaWith } from './support/gamma';
import { readSettings } from '../scripts/lib/local-settings.mjs';

const root = 'test-results/design/NA-50-return';
const worked = 'Pairing new members with a host helped them settle in.';
const change = 'Set the welcome table closer to the main door.';
const note = 'I prepared the signs and packed the name badges.';
const links = 'https://example.org/workshop-signs';
const commentWords = 'Bring the green sign to the door.';
const zone = 'America/Los_Angeles';
const seed = { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') };
function folder(page: Page) {return root + '/' + (page.viewportSize()!.width === 390 ? 'phone' : 'desktop')}
async function capture(page: Page, name: string, centre?: Locator) {
  if (centre) await centre.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
  const dir=folder(page);mkdirSync(dir,{recursive:true});
  await page.screenshot({path:dir+'/'+name+'.png', animations:'allow'});
  const measurements = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const box = el?.getBoundingClientRect();
    return {title:document.title,width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
      scroll:scrollY,focus:el?.getAttribute('aria-label') || el?.getAttribute('data-crew-focus') || el?.innerText?.slice(0,80) || el?.tagName,
      focusOutline:el&&getComputedStyle(el).outline,focusName:el?.getAttribute('aria-label') || (el as HTMLTextAreaElement)?.labels?.[0]?.textContent,
      text:document.querySelector('main')?.innerText,selection:el instanceof HTMLTextAreaElement?[el.selectionStart,el.selectionEnd,el.selectionDirection]:null, focusRect:box?.toJSON(), font:getComputedStyle(document.body).fontFamily,
      headings:Array.from(document.querySelectorAll('main h1,main h2')).map(h=>h.textContent)};
  });
  writeFileSync(dir+'/'+name+'.json',JSON.stringify(measurements,null,2));
  expect(measurements.documentWidth).toBeLessThanOrEqual(measurements.width);
}
async function through(page:Page,name:string){
  const stops = page.locator('a[href], button, input, select, textarea, summary, [tabindex]').filter({visible:true});
  const end = await stops.evaluateAll(els=>els.filter((e:any)=>e.tabIndex>=0 && !e.disabled && !e.closest('[inert]')).map(e=>Array.from(document.querySelectorAll('*')).indexOf(e)));
  if(!end.length)return;
  await page.evaluate(index=>(document.querySelectorAll('*')[index] as HTMLElement).focus(),end[0]!);
  const order:string[]=[];
  for(let i=0;i<100;i++){
    const next=await page.evaluate(()=>{
      const e=document.activeElement as HTMLElement;
      return {idx:Array.from(document.querySelectorAll('*')).indexOf(e),tag:e.tagName,label:e.getAttribute('aria-label')||e.getAttribute('data-crew-focus')||e.innerText?.trim().slice(0,75)||''};
    });
    order.push(next.idx+':'+next.tag+':'+next.label);
    if(next.idx===end.at(-1) || next.tag==='BODY')break;
    await page.keyboard.press('Tab');
  }
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const dir=folder(page);mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name+'-tab-order.txt',order.join('\n'));
}
async function focusViaTab(page:Page,target:Locator){
  await target.waitFor({state:'visible',timeout:10000});
  const prior=await target.evaluate(el=>{
    const stops=Array.from(document.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,[tabindex]')).filter(e=>e.tabIndex>=0 && !(e as HTMLButtonElement).disabled && e.getClientRects().length>0 && !e.closest('[inert]'));
    const i=stops.indexOf(el as HTMLElement);if(i<1)return false;
    stops[i-1]!.focus();return true;
  });
  if(prior)await page.keyboard.press('Tab');
  if(!(await target.evaluate(e=>e===document.activeElement)))await target.focus();
  await expect(target).toBeFocused();
}
for (const size of [{width:390,height:844},{width:1440,height:900}]) {
  test.describe(size.width+' wide',()=>{
    test.use({viewport:size,timezoneId:zone,hasTouch:size.width===390,reducedMotion:'reduce'});
    test.setTimeout(100000);
    test('hand-in when the task is temporarily unavailable',async({page})=>{
      const {chapter}=await inbox(page);
      const task=(await chapter.kept()).tasks.find(t=>t.title==='Prepare the welcome table')!;
      await chapter.send('POST',chapter.at+'/tasks/'+task.id+'/claim');
      await page.goto('/'+chapter.slug+'/home');
      await page.getByRole('list',{name:'Notifications'}).getByRole('link').filter({hasText:task.title}).press('Enter');
      const note=page.getByLabel('What you did',{exact:true});
      const proof=page.getByLabel('Links to your work',{exact:true});
      await note.fill('Printed twenty welcome cards for the chapter.');
      await proof.fill('https://example.org/welcome-cards');
      await focusViaTab(page,proof);
      await capture(page,'32-task-draft-before-error',proof);
      const failed=await holdMemberResponse(page,chapter.at+'/tasks','GET',{status:503});
      const next=page.getByRole('button',{name:'Try again'});
      try{
        await returnToMemberTab(page,{url:chapter.at+'/notifications/preferences',
          covered:()=>expect(proof).toHaveCount(0),
          whileHeld:()=>capture(page,'33-task-covered'),
          afterRelease:async()=>{await failed.held;failed.release();await next.waitFor();}});
        await capture(page,'34-task-load-failure');
        await page.keyboard.press('Tab');await expect(next).toBeFocused();await capture(page,'35-task-retry-focused',next);
        await next.press('Enter');await expect(proof).toHaveValue('https://example.org/welcome-cards');
        await capture(page,'36-task-ready-after-retry');
        await focusViaTab(page,note);await capture(page,'37-draft-after-retry',note);
      }finally{await failed.remove()}
    });

  });
}
