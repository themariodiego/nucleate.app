import { mkdirSync, writeFileSync } from 'node:fs';
import { addDays, dateIn, momentOf } from '@nucleate/shared';
import { test, expect, type Page, type Locator } from '@playwright/test';
import { wrapWorkshop } from './support/wrap-workshop';
import { workshop } from './support/workshop';
import { inbox, endAccess } from './support/inbox';
import { returnToMemberTab, holdMemberResponse } from './support/member-tab';
import { gammaWith, names } from './support/gamma';
import { readSettings } from '../scripts/lib/local-settings.mjs';

const root = 'test-results/design/NA-50';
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
async function taskFromHome(page: Page, role?: 'coordinator') {
  const visit = await inbox(page, role);
  await page.goto('/' + visit.chapter.slug + '/home');
  await page.getByRole('list', { name: 'Notifications' }).getByRole('link').first().press('Enter');
  const comment = page.getByRole('textbox', { name: 'Add a comment', exact: true });
  await expect(comment).toBeVisible();
  return { ...visit, comment, check: visit.chapter.at + '/notifications/preferences' };
}

for (const size of [{width:390,height:844},{width:1440,height:900}]) {
  test.describe(size.width+' wide',()=>{
    test.use({viewport:size,timezoneId:zone,hasTouch:size.width===390,reducedMotion:'reduce'});
    test.setTimeout(100000);
    test('crew at the door, owner publication and chapter feed',async({page})=>{
      const c=await wrapWorkshop(page,'day');
      await c.visit('carl');
      const box=page.getByRole('checkbox',{name:'Greta Example'});
      await expect(box).toBeVisible();await through(page,'checkin');
      await focusViaTab(page,box);
      await capture(page,'01-roster-keyboard',box);
      const hold=await holdMemberResponse(page,c.url,'PUT',{beforeCommit:true});
      try{
        await box.press('Space');
        await hold.held;
        await capture(page,'02-checkin-pending');
      }finally{await hold.remove()}
      await expect(box).toBeChecked();
      await expect(page.getByText('1 checked in',{exact:true})).toBeVisible();
      await capture(page,'03-checkin-saved');
      await c.fixture('?phase=ended');
      await c.visit('nora');
      const count=page.getByLabel('How many came');
      const good=page.getByLabel('What worked');
      const improve=page.getByLabel('What to change');
      const publish=page.getByRole('button',{name:'Publish wrap-up'});
      await through(page,'owner-wrap');
      await focusViaTab(page,count);
      await capture(page,'04-wrap-empty',count);
      await count.fill('-2');
      await capture(page,'05-wrap-invalid',count);
      await count.fill('13');await page.keyboard.press('Tab');await expect(good).toBeFocused();
      await good.fill(worked);
      await page.keyboard.press('Tab');await expect(improve).toBeFocused();
      await improve.fill(change);
      await page.reload();await expect(improve).toHaveValue(change);
      await focusViaTab(page,publish);await capture(page,'06-wrap-ready',publish);
      await publish.press('Enter');
      const total=page.getByText('13 people came',{exact:true});
      await expect(total).toBeVisible();await capture(page,'07-wrap-published',total);
      await c.signInAs('carl');await page.goto('/'+c.slug+'/home');
      const credit=page.getByRole('listitem').filter({hasText:'15 XP for crewing'});
      const news=page.getByRole('listitem').filter({hasText:'Nora Example wrapped up'});
      await expect(credit).toHaveCount(1);
      await capture(page,'08-crew-credit',credit);
      const dest=news.getByRole('link',{name:'Chapter workshop'});
      await focusViaTab(page,dest);await capture(page,'09-feed-destination',dest);
      await dest.press('Enter');await expect(total).toBeVisible();
      await capture(page,'10-wrap-reader',total);await through(page,'wrap-reader');
    });

    test('empty roster, load and retry',async({page})=>{
      const c=await workshop(page);await c.signInAs('carl');
      const fixture=await page.request.post('/api/demo/c/'+c.slug+'/sample-event?phase=day',{headers:seed});
      expect(fixture.status()).toBe(201);
      const api=c.at+'/events/sample-workshop/crew';
      const read=await holdMemberResponse(page,api,'GET',{status:503});
      try{
        await page.goto(c.path+'/crew');
        await read.held;
        await capture(page,'11-crew-loading');
      }finally{await read.remove()}
      const retry=page.getByRole('button',{name:'Try again'});
      await focusViaTab(page,retry);
      await capture(page,'12-crew-load-error');
      await retry.press('Enter');
      const empty=page.getByText('No confirmed attendees yet.');
      await expect(empty).toBeVisible();await capture(page,'13-roster-empty',empty);
    });

    test('task editor and verified recipient recovery',async({page})=>{
      const i=await inbox(page);
      const item=i.list.getByRole('link').first();
      await through(page,'notifications');await focusViaTab(page,item);await capture(page,'14-inbox-filled',item);
      await page.goto('/'+i.chapter.slug+'/home');
      const from=page.getByRole('list',{name:'Notifications'}).getByRole('link').first();
      await expect(from).toBeVisible();await through(page,'home');await focusViaTab(page,from);await capture(page,'15-home-notice-focused',from);
      await from.press('Enter');
      const comment=page.getByLabel('Add a comment',{exact:true});
      const claim=page.getByRole('button',{name:'Claim task'});
      await expect(claim).toBeVisible();await focusViaTab(page,claim);await claim.press('Enter');
      const field=page.getByLabel('What you did',{exact:true});
      const evidence=page.getByLabel('Links to your work',{exact:true});
      await field.fill(note);await evidence.fill(links);await through(page,'task');
      await focusViaTab(page,comment);await comment.fill(commentWords);
      await comment.evaluate((el:HTMLTextAreaElement)=>el.setSelectionRange(10,15,'backward'));
      await capture(page,'16-comment-selection',comment);
      const check=i.chapter.at+'/notifications/preferences';
      await returnToMemberTab(page,{url:check,covered:async()=>{
        await expect(comment).toHaveCount(0);await expect(field).toHaveCount(0);
      },whileHeld:()=>capture(page,'17-recipient-verification'),afterRelease:async()=>{
        await expect(comment).toBeFocused();await expect(field).toHaveValue(note);await expect(evidence).toHaveValue(links);
        await capture(page,'18-comment-restored');
      }});
      await page.keyboard.type('black');await expect(comment).toHaveValue('Bring the black sign to the door.');
      await focusViaTab(page,evidence);
      await returnToMemberTab(page,{url:check,verificationStatus:503,covered:()=>expect(comment).toHaveCount(0)});
      const retry=page.getByRole('button',{name:'Try again'});
      await expect(retry).toBeVisible();await focusViaTab(page,retry);
      await capture(page,'19-verification-retry');
      await retry.press('Enter');await expect(evidence).toBeFocused();await expect(evidence).toHaveValue(links);
      await capture(page,'20-hand-in-restored');
      const bell=page.getByRole('banner').getByRole('link',{name:/Notifications/});
      await returnToMemberTab(page,{url:check,covered:()=>expect(comment).toHaveCount(0),whileHeld:()=>bell.focus(),afterRelease:async()=>{
        await expect(field).toHaveValue(note);await expect(bell).toBeFocused();
        await capture(page,'21-deliberate-bell-focus');
      }});
      await focusViaTab(page,comment);
      await returnToMemberTab(page,{url:check,covered:()=>expect(comment).toHaveCount(0),switchAccount:()=>i.chapter.signInAs('greta')});
      const reload=page.getByRole('button',{name:'Reload page'});await expect(reload).toBeVisible();await focusViaTab(page,reload);
      await capture(page,'22-account-changed');await expect(field).toHaveCount(0);
      await reload.press('Enter');
      await expect(page.getByRole('heading',{name:'This notification could not be opened'})).toBeFocused();
      await expect(comment).toHaveCount(0);await expect(field).toHaveCount(0);
      await capture(page,'50-replacement-after-reload');
      await i.chapter.signInAs('nora');await reload.press('Enter');
      await expect(comment).toBeVisible();await expect(field).toHaveValue('');
    });

    for(const denial of ['signed out','removed'] as const) test('recovery when '+denial,async({page,browser})=>{
      const i=await inbox(page);const a=await browser.newContext({storageState:i.lead,baseURL:test.info().project.use.baseURL});
      try{
        await page.goto('/'+i.chapter.slug+'/home');
        await page.getByRole('list',{name:'Notifications'}).getByRole('link').first().press('Enter');
        const field=page.getByLabel('Add a comment',{exact:true});await field.fill(commentWords);
        await returnToMemberTab(page,{url:i.chapter.at+'/notifications/preferences',covered:()=>expect(field).toHaveCount(0),
          switchAccount:(other)=>endAccess(other,a.request,i,denial)});
        const next=page.getByRole('link',{name:denial==='removed'?'View chapter access':'Sign in again'});
        await expect(next).toBeVisible();await focusViaTab(page,next);
        await capture(page,denial==='removed'?'24-membership-ended':'23-sign-in-ended');
        await through(page,denial);
      }finally{await a.close()}
    });

    test('event reminder, verified control and empty inbox',async({page})=>{
      const c=await workshop(page);await c.visit('nora');
      const join=page.getByRole('button',{name:'Sign up',exact:true});await join.press('Enter');
      await expect(page.getByText('You’re going.')).toBeVisible();
      const iso=await page.locator('main time').first().getAttribute('datetime');
      const due=momentOf(addDays(dateIn(new Date(iso!),zone),-1),9,zone);
      await page.goto('/'+c.slug+'/notifications');
      const pref=page.getByRole('checkbox',{name:'Mentions'});await expect(pref).toBeVisible();
      await capture(page,'25-notifications-empty');
      const r=await page.request.post('/api/demo/c/'+c.slug+'/mail-at',{headers:seed,data:{at:due.toISOString()}});expect(r.status()).toBe(204);
      const notice=page.getByRole('link',{name:/Event tomorrow.*Chapter workshop/});
      await expect(notice).toBeVisible();await focusViaTab(page,notice);await capture(page,'26-reminder-row',notice);
      await page.goto('/'+c.slug+'/home');
      const from=page.getByRole('link',{name:/Event tomorrow.*Chapter workshop/});await from.press('Enter');
      const cancel=page.getByRole('button',{name:'Cancel signup'});await expect(cancel).toBeVisible();
      await through(page,'event-reminder');await focusViaTab(page,cancel);await capture(page,'27-event-reminder-destination',cancel);
      await returnToMemberTab(page,{url:c.at+'/notifications/preferences',covered:()=>expect(cancel).toHaveCount(0),afterRelease:async()=>{
        await expect(cancel).toBeFocused();await capture(page,'28-cancel-restored');
      }});
      await cancel.press('Enter');await expect(join).toBeVisible();await capture(page,'29-cancelled',join);
    });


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

    test('activity refresh preserves the current composer while rows return',async({page})=>{
      const {chapter}=await inbox(page);
      const title='Prepare the welcome table';
      await page.goto('/'+chapter.slug+'/home');await page.getByRole('list',{name:'Notifications'}).getByRole('link').filter({hasText:title}).press('Enter');
      const composer=page.getByLabel('Add a comment',{exact:true});
      const prior=page.getByRole('list',{name:'Activity'}).getByText(/Thanks @Nora Example/);
      await expect(prior).toBeVisible();await composer.fill('I can take the second shift.');await focusViaTab(page,composer);
      const task=new URL(page.url()).pathname.split('/').at(-1);
      const read=await holdMemberResponse(page,chapter.at+'/tasks/'+task+'/activity','GET',{beforeCommit:true});
      try{
        await returnToMemberTab(page,{url:chapter.at+'/notifications/preferences',covered:()=>expect(composer).toHaveCount(0),
          afterRelease:async()=>{await read.held;await expect(composer).toBeVisible();await capture(page,'38-activity-loading',composer);
            read.release();await expect(prior).toBeVisible();}});
        await capture(page,'39-activity-settled',composer);await expect(composer).toBeFocused();
      }finally{await read.remove()}
    });

    test('signup recovery after an uncertain cancellation',async({page})=>{
      const c=await workshop(page);await c.visit('nora');await page.getByRole('button',{name:'Sign up',exact:true}).press('Enter');
      await expect(page.getByText('You’re going.')).toBeVisible();
      const start=await page.locator('main time').first().getAttribute('datetime');
      const due=momentOf(addDays(dateIn(new Date(start!),zone),-1),9,zone);
      await page.goto('/'+c.slug+'/home');
      const r=await page.request.post('/api/demo/c/'+c.slug+'/mail-at',{headers:seed,data:{at:due.toISOString()}});expect(r.status()).toBe(204);
      const link=page.getByRole('link',{name:/Event tomorrow.*Chapter workshop/});await link.press('Enter');
      const cancel=page.getByRole('button',{name:'Cancel signup',exact:true});
      await focusViaTab(page,cancel);
      const held=await holdMemberResponse(page,'/api/c'+c.path+'/signup','PUT',{status:503});
      try{
        await cancel.press('Enter');await held.held;await capture(page,'40-cancel-pending');
        await returnToMemberTab(page,{url:c.at+'/notifications/preferences',covered:()=>expect(cancel).toHaveCount(0),
          whileHeld:()=>capture(page,'41-cancel-verifying')});
        held.release();await held.delivered;
        const status=page.getByRole('alert').filter({hasText:'We checked your signup again.'});await expect(status).toBeVisible();
        await capture(page,'42-cancel-reconciled',status);await through(page,'reconciled-signup');
      }finally{await held.remove()}
    });

    test('playbook destination and history',async({page})=>{
      const c=await gammaWith(page,{nora:'member'});const id=crypto.randomUUID();
      await c.send('POST',c.at+'/playbooks',{id,content:{title:'Welcome table setup',category:'Events',purpose:'Guide first-time guests.',body:'Place two signs by the door and leave the aisle clear.'}});
      await c.signInAs('nora');await c.send('PUT',c.at+'/playbooks/'+id+'/suggestions',{id:crypto.randomUUID(),body:'Add the sign-in sheet.'},204);
      await c.signInAs('greta');await page.goto('/'+c.slug+'/home');
      const link=page.getByRole('link',{name:/suggested a change to.*Welcome table setup/});
      const h=page.getByRole('heading',{name:'Welcome table setup'});
      await focusViaTab(page,link);await link.press('Enter');await expect(h).toBeFocused();await capture(page,'30-playbook-arrival');
      await through(page,'playbook');await page.goBack();await expect(link).toBeVisible();await page.goForward();await expect(h).toBeVisible();await capture(page,'31-playbook-forward',h);
    });
    for(const moveOn of [false,true]){
      test('returning to an existing comment edit, move on '+moveOn,async({page})=>{
        const {chapter}=await inbox(page);
        const title='Prepare the welcome table';
        const task=(await chapter.kept()).tasks.find(t=>t.title===title)!;
        await chapter.send('POST',chapter.at+'/tasks/'+task.id+'/comments',{body:'Please use the front desk.'},201);
        await page.goto('/'+chapter.slug+'/home');
        await page.getByRole('list',{name:'Notifications'}).getByRole('link').filter({hasText:title}).press('Enter');
        const row=page.getByRole('listitem').filter({hasText:'Please use the front desk.'});
        const edit=row.getByRole('button',{name:'Edit',exact:true});await focusViaTab(page,edit);await edit.press('Enter');
        const words=page.getByLabel('Edit your comment',{exact:true});
        await words.fill('Please use the welcome desk.');
        await words.evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(15,22,'backward'));
        const bell=page.getByRole('banner').getByRole('link',{name:/Notifications/});
        await capture(page,moveOn?'51b-selected-before-bell':'51a-selected-before-return',words);
        const read=await holdMemberResponse(page,chapter.at+'/tasks/'+task.id+'/activity','GET',{beforeCommit:true});
        try{
          await returnToMemberTab(page,{url:chapter.at+'/notifications/preferences',covered:()=>expect(words).toHaveCount(0),
            whileHeld:async()=>{if(moveOn)await focusViaTab(page,bell);},
            afterRelease:async()=>{await read.held;await capture(page,moveOn?'52b-bell-during-activity':'52a-edit-during-activity');
              read.release();await expect(words).toHaveValue('Please use the welcome desk.');
              await capture(page,moveOn?'53b-after-bell':'53a-after-return');
            }});
          if(moveOn) await expect(bell).toBeFocused(); else await expect(words).toBeFocused();
          await page.keyboard.type('side');
          if(!moveOn) await expect(words).toHaveValue('Please use the side desk.');
          await capture(page,moveOn?'54b-typed-after-bell':'54a-typed-after-return',words);
        }finally{await read.remove()}
      });
    }

    test('leave review on unavailable hand-in',async({page})=>{
      const {chapter}=await inbox(page);
      const task=(await chapter.kept()).tasks.find(t=>t.title==='Prepare the welcome table')!;
      await chapter.send('POST',chapter.at+'/tasks/'+task.id+'/claim');
      await page.goto('/'+chapter.slug+'/home');
      await page.getByRole('list',{name:'Notifications'}).getByRole('link').filter({hasText:task.title}).press('Enter');
      const note=page.getByLabel('What you did',{exact:true});
      const proof=page.getByLabel('Links to your work',{exact:true});
      await note.fill('Printed twenty welcome cards for the chapter.');await proof.fill('https://example.org/welcome-cards');
      const failed=await holdMemberResponse(page,chapter.at+'/tasks','GET',{status:503});
      const next=page.getByRole('button',{name:'Try again'});
      try{
        await returnToMemberTab(page,{url:chapter.at+'/notifications/preferences',covered:()=>expect(proof).toHaveCount(0),
          afterRelease:async()=>{await failed.held;failed.release();await next.waitFor();}});
        await page.getByRole('link',{name:'Home',exact:true}).press('Enter');
        const dialog=page.getByRole('dialog'),stay=dialog.getByRole('button',{name:'Stay'});
        await expect(stay).toBeFocused();await capture(page,'55-guard-stay',stay);
        await page.keyboard.press('Tab');await capture(page,'56-guard-tab');
        await stay.press('Enter');await expect(next).toBeVisible();await next.press('Enter');
        await expect(note).toHaveValue('Printed twenty welcome cards for the chapter.');
        await expect(proof).toHaveValue('https://example.org/welcome-cards');
        await capture(page,'57-guard-restored',note);
      }finally{await failed.remove()}
    });
for (const outcome of ['already shown', 'checking', 'retry', 'denied', 'verified'] as const) {
  test(
    'named assignment feedback stays with its visit when ' + outcome + ' @phone',
    async ({ page }) => {
      const { chapter, check, comment } = await taskFromHome(page, 'coordinator');
      const status = page
        .getByRole('status')
        .filter({ hasText: 'Assigned to ' + names.greta + '.' });
      const key = '59-' + outcome.replaceAll(' ', '-');
      const write =
        outcome === 'already shown'
          ? undefined
          : await holdMemberResponse(page, '**/tasks/*/assign', 'POST');
      const settle = async () => {
        if (write) {
          write.release();
          await write.delivered;
          await page.evaluate(async () => {
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          });
        }
        expect(await status.count()).toBe(0);
      };
      try {
        await page.getByLabel('Assign to', { exact: true }).selectOption({ label: names.greta });
        await page.getByRole('button', { name: 'Assign', exact: true }).press('Enter');
        if (write) expect(await write.held).toBe(200);
        else {
          await expect(status).toBeVisible();
          await status.hover();
          await capture(page,key+'-source',status);
        }
        await returnToMemberTab(page, {
          url: check,
          ...(outcome === 'retry' && { verificationStatus: 503 }),
          ...(outcome === 'denied' && { switchAccount: () => chapter.signInAs('greta') }),
          covered: async () => {
            await expect(comment).toHaveCount(0);
            expect(await status.count()).toBe(0);
            await capture(page,key+'-covered');
          },
          ...(outcome === 'checking' && { whileHeld: settle }),
          afterRelease: async () => {
            if (outcome === 'retry' || outcome === 'denied') {
              await expect(
                page.getByRole('button', {
                  name: outcome === 'retry' ? 'Try again' : 'Reload page',
                }),
              ).toBeVisible();
            } else await expect(comment).toBeVisible();
            await settle();
            await capture(page,key+'-destination');
          },
        });
        if (outcome === 'verified') {
          // A later action from this verified record can still confirm its own result.
          await page
            .getByRole('textbox', { name: 'Why you take it back' })
            .fill('Rotate the welcome shift.');
          await page.getByRole('button', { name: 'Give back' }).press('Enter');
          await expect(
            page.getByRole('status').filter({ hasText: 'Task given back.' }),
          ).toBeVisible();
          await capture(page,key+'-giveback',page.getByRole('status').filter({hasText:'Task given back.'}));
        }
      } finally {
        await write?.remove();
      }
    },
  );
}


  });
}
