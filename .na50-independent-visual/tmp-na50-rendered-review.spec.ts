import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { inbox } from './support/inbox';
import { holdMemberResponse } from './support/member-tab';
import { expectNoAccessibilityViolations } from './support/accessibility';

for(const [name,width,height] of [['phone',390,844],['desktop',1440,900],['narrow',320,844]] as const){
 test('notification path '+name, async({page})=>{
   await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:'reduce'});
   const photo=async(state:string)=>page.screenshot({path:'test-results/design/na-50/'+name+'-notification-'+state+'.png',scale:'css'});
   const {chapter}=await inbox(page);await page.goto('/'+chapter.slug+'/home');
   await page.getByRole('list',{name:'Notifications'}).getByRole('link').first().press('Enter');
   const compose=page.getByRole('textbox',{name:'Add a comment',exact:true});
   await compose.fill('The table layout is ready.');await page.getByRole('button',{name:'Add comment',exact:true}).press('Enter');
   await page.getByRole('listitem').filter({hasText:'The table layout is ready.'}).getByRole('button',{name:'Edit',exact:true}).press('Enter');
   const edit=page.getByRole('textbox',{name:'Edit your comment'});const save=page.getByRole('button',{name:'Save',exact:true});
   await edit.fill('');await save.press('Enter');await expect(edit).toBeFocused();await expect(page.getByText('Write a comment.',{exact:true})).toBeVisible();
   await photo('invalid');
   await edit.fill('The welcome table has moved.');const pending=await holdMemberResponse(page,'**/tasks/*/comments/*','PUT');
   try{
     await save.press('Enter');expect(await pending.held).toBe(200);await expect(save).toBeDisabled();await photo('saving');
     await edit.fill('The welcome table is by the door.');pending.release();await pending.delivered;
     const note=page.getByText('Edit saved. Save new edits.',{exact:true});await expect(note).toBeVisible();
     await expect(edit).toHaveValue('The welcome table is by the door.');await expect(save).toBeEnabled();
     await photo('receipt');await expectNoAccessibilityViolations(page);
     await save.press('Enter');await expect(edit).toHaveCount(0);await page.reload();await expect(page.getByText('The welcome table is by the door.',{exact:true})).toBeVisible();
   }finally{await pending.remove()}
 });
}
