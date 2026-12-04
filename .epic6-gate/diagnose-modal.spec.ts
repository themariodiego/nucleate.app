import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { inbox, endAccess } from './support/inbox';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

const width=Number(process.env.EPIC6_GATE_WIDTH);
if (![390,1440].includes(width)) throw Error('The gate needs an explicit phone or desktop width');
test.use({viewport:{width,height:width===390?844:900},hasTouch:width===390});
test.describe.configure({timeout:120000});
async function screen(page:Page,label:string) {
  if (label==='Native unsaved-work dialog during hand-in recovery') {
    const inspect=async(phase:string)=>{
      const detail=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).setLegacyMode().analyze();
      console.log('AXE_DETAIL',phase,JSON.stringify([...detail.violations,...detail.incomplete].map(rule=>[rule.id,rule.nodes.map(n=>({what:n.target,summary:n.failureSummary,any:n.any.map(x=>[x.id,x.data,x.message])}))])));
      console.log('GEOMETRY',phase,JSON.stringify(await page.locator('dialog:modal button').last().evaluate(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect();return {name:b.textContent,button:{x:r.x,y:r.y,w:r.width,h:r.height},viewport:[innerWidth,innerHeight],fg:s.color,bg:s.backgroundColor,focus:document.activeElement===b,over:[.1,.5,.9].map(f=>document.elementsFromPoint(r.x+r.width*f,r.y+r.height/2).slice(0,4).map(e=>[e.tagName,e.className])),animations:document.getAnimations().map(a=>[a.playState,a.effect?.getTiming().duration])}})));
    };
    await inspect('immediate');
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime!==Infinity).map(a=>a.finished))});
    await inspect('settled');
    const runFocused=async()=>{
      const checks=await new AxeBuilder({page}).include('dialog:modal').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).setLegacyMode().analyze();
      console.log('AXE_MODAL_CONTEXT',JSON.stringify([...checks.violations,...checks.incomplete].map(r=>[r.id,r.nodes.map(n=>n.target)])));
    };
    await runFocused();
    await page.locator('dialog:modal').evaluate((e:HTMLElement)=>{e.style.zIndex='20'});
    await inspect('explicit-modal-z-index');
    await page.locator('dialog:modal').evaluate((e:HTMLElement)=>{e.style.removeProperty('z-index')});
    const button=page.locator('dialog:modal button').last();
    await button.evaluate((e:HTMLButtonElement)=>{const r=e.getBoundingClientRect();const clone=e.closest('dialog');if(!clone)throw Error('no dialog');console.log('positions',r.x, r.y)});
    const bounds=await button.boundingBox();if(!bounds)throw Error('no button');
    const candidate=await page.evaluate(({x,y})=>[...document.querySelectorAll('body *')].filter(e=>{const b=e.getBoundingClientRect(),style=getComputedStyle(e);return b.left<x&&b.right>x&&b.top<y&&b.bottom>y&&['fixed','sticky'].includes(style.position)}).map(e=>[e.tagName,e.getAttribute('aria-label'),e.className,getComputedStyle(e).zIndex]),{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2});
    console.log('FIXED_AT_STAY',JSON.stringify(candidate));
    const bar=page.locator('nav').filter({has:page.getByRole('link',{name:'Board',exact:true,includeHidden:true})});
    console.log('BARS',await bar.count());
    await page.addStyleTag({content:'html:has(dialog:modal) nav.fixed {visibility:hidden}'});
    await inspect('diagnostic-background-nav-hidden');

    await page.screenshot({path:'recipient-modal-diagnostic.png'});
  }
  await expectNoAccessibilityViolations(page);
  console.log('GATE_SCAN',JSON.stringify({width,label,path:'notification destination'}));
}

test('gate screen: expired notice and keyboard recovery',async({page})=>{
  const {url,list}=await inbox(page);
  const link=await list.getByRole('link').first().getAttribute('href');
  if (!link) throw Error('Missing real notice URL');
  const gone=new URL(link,page.url());gone.pathname=url+'/expired-example-notice';
  await page.goto(gone.href);
  const recover=page.getByRole('main').getByRole('link',{name:'Open Notifications',exact:true});
  await expect(recover).toBeVisible();await screen(page,'Expired notification and inbox link');
  await recover.press('Enter');await expect(page).toHaveURL(url);
  await expect(list.getByRole('link')).toHaveCount(2);
});

test('gate screen: covered, verified and editable destination',async({page})=>{
  const {chapter}=await inbox(page);
  await page.goto('/'+chapter.slug+'/home');
  await page.getByRole('list',{name:'Notifications'}).getByRole('link').first().press('Enter');
  const editor=page.getByRole('textbox',{name:'Add a comment',exact:true});
  const text='Prepare the welcome table.';
  await editor.fill(text);
  await editor.evaluate((el:HTMLTextAreaElement)=>el.setSelectionRange(12,19,'backward'));
  await returnToMemberTab(page,{
    url:chapter.at+'/notifications/preferences',
    covered:()=>expect(editor).toHaveCount(0),
    whileHeld:()=>screen(page,'Checking the original chapter member'),
    afterRelease:async()=>{await expect(editor).toBeFocused();await expect(editor).toHaveValue(text)}
  });
  await page.keyboard.type('sign-in');
  await expect(editor).toHaveValue('Prepare the sign-in table.');
  await screen(page,'Original member resumes the editable notification record');
});

test('gate screen: task recovery and the native unsaved-work dialog',async({page})=>{
  const {chapter}=await inbox(page);
  const title='Prepare the welcome table';
  const selected=(await chapter.kept()).tasks.find(item=>item.title===title);
  if(!selected)throw Error('Missing mentioned task');
  await chapter.send('POST',chapter.at+'/tasks/'+selected.id+'/claim');
  await page.goto('/'+chapter.slug+'/home');
  await page.getByRole('list',{name:'Notifications'}).getByRole('link').filter({hasText:title}).press('Enter');
  const note=page.getByLabel('What you did',{exact:true}),links=page.getByLabel('Links to your work',{exact:true});
  await note.fill('Set a sign on the demo table.');await links.fill('https://example.test/demo-sign');
  const held=await holdMemberResponse(page,chapter.at+'/tasks','GET',{status:503});
  const retry=page.getByRole('button',{name:'Try again',exact:true});
  try {
    await returnToMemberTab(page,{
      url:chapter.at+'/notifications/preferences',
      covered:()=>expect(note).toHaveCount(0),
      afterRelease:async()=>{expect(await held.held).toBe(200);held.release();await expect(retry).toBeVisible()}
    });
    await screen(page,'Task-list failure with a retained hand-in');
    await page.getByRole('link',{name:'Board',exact:true}).press('Enter');
    const dialog=page.getByRole('dialog',{name:'Leave without saving?'});
    const stay=dialog.getByRole('button',{name:'Stay',exact:true});
    await expect(stay).toBeFocused();expect(await dialog.evaluate(d=>d.matches(':modal'))).toBe(true);
    await screen(page,'Native unsaved-work dialog during hand-in recovery');
    await stay.press('Enter');await expect(dialog).toHaveCount(0);await retry.press('Enter');
    await expect(note).toHaveValue('Set a sign on the demo table.');await expect(links).toHaveValue('https://example.test/demo-sign');
    await screen(page,'Verified hand-in after retry');
  } finally {await held.remove();}
});

for (const reason of ['signed out','replaced','removed'] as const) {
 test('gate screen: notification return after '+reason,async({page,browser})=>{
  const visit=await inbox(page), {chapter,lead}=visit;
  const actor=await browser.newContext({storageState:lead});
  try {
   await page.goto('/'+chapter.slug+'/home');
   await page.getByRole('list',{name:'Notifications'}).getByRole('link').first().press('Enter');
   const privateEditor=page.getByRole('textbox',{name:'Add a comment',exact:true});
   await expect(privateEditor).toBeVisible();
   await returnToMemberTab(page,{
    url:chapter.at+'/notifications/preferences',
    switchAccount:async()=>{if(reason==='replaced')await chapter.signInAs('greta');else await endAccess(page,actor.request,visit,reason);},
    covered:()=>expect(privateEditor).toHaveCount(0),
    afterRelease:async()=>{
      const action=reason==='replaced'?page.getByRole('button',{name:'Reload page'}):page.getByRole('link',{name:reason==='removed'?'View chapter access':'Sign in again'});
      await expect(action).toBeVisible();await expect(privateEditor).toHaveCount(0);
    }
   });
   await screen(page,'Covered record recovery after '+reason);
  } finally {await actor.close()}
 });
}
