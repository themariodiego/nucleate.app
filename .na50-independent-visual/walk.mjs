import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { signInAs } from './scripts/lib/demo-sign-in.mjs';
import { appOrigin, readSettings } from './scripts/lib/local-settings.mjs';

const origin=appOrigin();
const dest='test-results/design/na-50';
await mkdir(dest,{recursive:true});
const browser=await chromium.launch();
const measures=[];
const secret=readSettings().SEED_TOKEN;
const auth={Authorization:'Bearer '+secret};
async function hold(page,url,method,status){
  let accept,release,done;
  const held=new Promise(r=>accept=r), gate=new Promise(r=>release=r), finished=new Promise(r=>done=r);
  const handler=async route=>{
    if(route.request().method()!==method) return route.continue();
    let response;
    if(!status) response=await route.fetch();
    accept();await gate;
    await route.fulfill(status?{status}:{response}); done();
  };
  await page.route(url,handler);
  return {held,async finish(){release(); await finished;await page.unroute(url,handler)}};
}
async function tabCycle(page,start,screen,key){
  await start.waitFor();
  const stops=page.locator('a[href]:visible,button:not([disabled]):visible,textarea:not([disabled]):visible,input:not([disabled]):visible,select:not([disabled]):visible,summary:visible,[tabindex="0"]:visible');
  const available=await stops.evaluateAll(els=>els.filter(el=>el.tabIndex>=0).length);
  const first=await stops.first().elementHandle();
  const last=await stops.last().elementHandle();
  await first.evaluate(el=>el.focus());
  let count=1;
  while(count<available+3 && !(await last.evaluate(el=>document.activeElement===el))){
    await page.keyboard.press('Tab');count++;
  }
  if(count>=available+3) throw new Error('Tab did not reach the last control: '+screen);
  await start.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  measures.push({size:key,screen,tabStops:count});
}
// Home's last control changes as older feed entries arrive. Follow the active
// keyboard focus through that transition, including the fetched rows.
async function tabHomeFeed(page, award, eventLink, key) {
  const feed = page.getByRole('list', { name: 'Feed', exact: true });
  const rows = feed.locator(':scope > li');
  const awardLink = award.getByRole('link');
  const stop = page.locator('a[href]:visible,button:not([disabled]):visible,textarea:not([disabled]):visible,input:not([disabled]):visible,select:not([disabled]):visible,summary:visible,[tabindex="0"]:visible');
  const older = page.getByRole('button', { name: 'Older entries', exact: true });
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await stop.first().focus();
  let reachedAward = false;
  let reachedNews = false;
  let reachedOlder = false;
  for (let step = 1; step <= 160; step++) {
    reachedAward ||= await awardLink.evaluate(el => el === document.activeElement);
    reachedNews ||= await eventLink.evaluate(el => el === document.activeElement);
    // The seeded chapter has eleven feed entries. Its first page has eight.
    reachedOlder ||= await rows.evaluateAll(items =>
      items.slice(8).some(item => item.contains(document.activeElement)));
    if (await older.evaluateAll(controls => controls.some(el => el === document.activeElement))) {
      // The focused pager loads when visible, then hands focus to the new page.
      await expect.poll(() => rows.count()).toBeGreaterThan(8);
    }
    if (await rows.count() > 8 && !(await older.count()) &&
        await stop.last().evaluate(el => el === document.activeElement)) {
      if (!reachedAward || !reachedNews || !reachedOlder) {
        throw new Error('Home traversal missed an award, wrap-up or older entry.');
      }
      measures.push({size:key,screen:'Crew Home and feed',tabStops:step,
        finalFeedRows:await rows.count(),reachedAward,reachedNews,reachedOlder});
      await eventLink.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(eventLink).toBeFocused();
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error('Home traversal did not reach the final control after pagination.');
}
async function shot(page,key,state,anchor){
  if(anchor) await anchor.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.waitForTimeout(90);
  const viewport=page.viewportSize();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:dest+'/'+key+'-'+state+'.png',scale:'css'});
}
async function reset(context){
  expect((await context.request.post('/api/demo/reset',{headers:auth})).ok()).toBeTruthy();
}
async function receipt(page,key){
  const ctx=page.context();await signInAs(ctx,'alpha.lead');
  await page.goto('/alpha/board');
  const task=page.locator('main a[href*="/task/"]:not([href$="/new"])').first();
  await task.press('Enter');
  const composer=page.getByRole('textbox',{name:'Add a comment',exact:true});
  await composer.fill('The welcome table is ready.');
  await page.getByRole('button',{name:'Add comment',exact:true}).press('Enter');
  const row=page.getByRole('listitem').filter({hasText:'The welcome table is ready.'}).last();
  await row.getByRole('button',{name:'Edit',exact:true}).press('Enter');
  const edit=page.getByRole('textbox',{name:'Edit your comment',exact:true});
  const save=page.getByRole('button',{name:'Save',exact:true});
  await tabCycle(page,edit,'Comment editor',key);
  await edit.fill('The welcome table has moved.');
  const pending=await hold(page,'**/tasks/*/comments/*','PUT');
  await save.press('Enter');await pending.held;
  await edit.fill('The welcome table is by the door.');
  await pending.finish();
  const receipt=page.getByText('Edit saved. Save new edits.',{exact:true});
  await expect(receipt).toBeVisible();
  await shot(page,key,'late-save-receipt');
  const bounds=await receipt.evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    const box=el.getBoundingClientRect(),rects=Array.from(range.getClientRects());
    return {lines:rects.length,text:rects[0].width,slot:box.width,inBounds:rects[0].left>=box.left&&rects[0].right<=box.right&&box.left>=0&&box.right<=innerWidth};
  });
  measures.push({size:key,screen:'Receipt',...bounds});expect(bounds.inBounds).toBeTruthy();
  await expect(edit).toHaveValue('The welcome table is by the door.');
  await save.press('Enter');await expect(edit).toHaveCount(0);
}
try{
  for(const [key,width,height] of [['phone',390,844],['desktop',1440,900],['narrow',320,844],['compact',320,568]]){
    const context=await browser.newContext({viewport:{width,height},baseURL:origin,hasTouch:width<500,isMobile:width<500,deviceScaleFactor:1});
    const page=await context.newPage();
    page.setDefaultTimeout(9000); await reset(context);
    if(width>=390){
      await signInAs(context,'beta.coordinator');
      const day='/beta/events/beta-open-house';
      const dayApi='**/api/c/beta/events/beta-open-house/crew';
      await page.goto(day);
      const eventcrew=page.getByRole('link',{name:'Event crew'});
      await tabCycle(page,eventcrew,'Event detail',key);
      await shot(page,key,'event-detail',eventcrew);
      const load=await hold(page,dayApi,'GET',503);
      await eventcrew.press('Enter');await load.held;
      await shot(page,key,'crew-loading');
      await load.finish();
      const retry=page.getByRole('button',{name:'Try again'});
      await expect(retry).toBeVisible();await shot(page,key,'crew-load-error',retry);
      await retry.press('Enter');
      const check=page.getByRole('checkbox',{name:'Birk Sample'});
      await expect(check).not.toBeChecked();
      await tabCycle(page,check,'Crew check-in',key);
      await shot(page,key,'check-in-focus',check);
      const target=await check.locator('..').boundingBox();
      measures.push({size:key,screen:'Attendance label',width:target.width,height:target.height});
      const fail=await hold(page,dayApi,'PUT',503);
      if(width<500) await page.getByText('Birk Sample',{exact:true}).tap(); else await check.press('Space');
      await fail.held;await expect(check).toBeChecked();
      await expect(page.getByText('Saving check-in…',{exact:true})).toBeVisible();
      await shot(page,key,'check-in-pending',check);
      await fail.finish();
      await expect(retry).toBeVisible();await expect(check).not.toBeChecked();
      await shot(page,key,'check-in-retry',retry);
      await retry.press('Enter');await expect(check).toBeChecked();
      await page.reload();await expect(check).toBeChecked();
      await shot(page,key,'checked-in',check);
      await signInAs(context,'alpha.lead');
      for(const suffix of ['', '?phase=day']) expect((await context.request.post('/api/demo/c/alpha/sample-event'+suffix,{headers:auth})).status()).toBe(201);
      await page.goto('/alpha/events/sample-workshop/crew');
      const none=page.getByText('No confirmed attendees yet.',{exact:true});await expect(none).toBeVisible();await shot(page,key,'check-in-empty',none);
      await signInAs(context,'beta.lead');
      await page.goto('/beta/events/beta-social');
      await page.getByRole('link',{name:'Event crew'}).press('Enter');
      const count=page.getByLabel('How many came'),worked=page.getByLabel('What worked'),change=page.getByLabel('What to change'),publish=page.getByRole('button',{name:'Publish wrap-up'});
      await tabCycle(page,count,'Wrap-up editor',key);
      const heading=page.getByRole('heading',{name:'Event wrap-up'});
      await shot(page,key,'wrap-empty',count);
      await count.fill('-1');await worked.fill('Name badges helped people meet.');await change.fill('Open the doors earlier.');
      await publish.press('Enter');await expect(count).toBeFocused();
      await shot(page,key,'wrap-count-error',count);
      await count.fill('12');
      await page.reload();await expect(change).toHaveValue('Open the doors earlier.');
      await change.focus();await page.keyboard.press('Tab');await expect(publish).toBeFocused();
      await shot(page,key,'wrap-filled-focus',publish);
      const wrapWrite=await hold(page,'**/api/c/beta/events/beta-social/crew','PUT',503);
      await publish.press('Enter');await wrapWrite.held;await shot(page,key,'wrap-saving',publish);
      await wrapWrite.finish();await expect(retry).toBeVisible();await shot(page,key,'wrap-retry',retry);
      await retry.press('Enter');await expect(page.getByText('12 people came',{exact:true})).toBeVisible();
      await shot(page,key,'wrap-published',heading);
      await signInAs(context,'beta.coordinator');await page.goto('/beta/home');
      const award=page.getByRole('listitem').filter({hasText:'15 XP for crewing'});
      const item=page.getByRole('listitem').filter({hasText:'Bodil Sample wrapped up'});
      const event=item.getByRole('link',{name:'Meet the outreach team'});
      await expect(award).toHaveCount(1);await expect(event).toBeVisible();await tabHomeFeed(page,award,event,key);
      await shot(page,key,'crew-xp',award);await shot(page,key,'wrap-feed',event);
      await event.press('Enter');
      await expect(page.getByText('Name badges helped people meet.',{exact:true})).toBeVisible();
      await shot(page,key,'wrap-from-feed',page.getByRole('heading',{name:'Event wrap-up'}));
    }
    await receipt(page,key);
    await context.close();await writeFile(dest+'/measurements.json',JSON.stringify(measures,null,2));
  }
} finally {await browser.close();}
