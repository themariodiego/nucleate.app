"""Instrument temporary copies of the real acceptance journeys for the integrated accessibility run."""
from pathlib import Path
import re
root=Path('e2e')

# The calendar import result is an English document made by the evidence fixture at about:blank.
# Label that generated document at its HTML source so the same full-page WCAG rules apply to it.
# Application HTML and the original story assertions are untouched.
support=root/'support/evidence.ts'
fixture=support.read_text()
old='<!doctype html><title></title><style>'
new='<!doctype html><html lang="en"><title></title><style>'
if fixture.count(old)!=1 or "await page.goto('about:blank');" not in fixture:
    raise ValueError('The standalone evidence document has changed')
support.write_text(fixture.replace(old,new))

preamble = """
import { expectNoAccessibilityViolations as gateAxe } from './support/accessibility';
const gateWidth = Number(process.env.EPIC6_GATE_WIDTH);
if (![390,1440].includes(gateWidth)) throw new Error('Set a supported gate width');
test.use({ viewport: { width: gateWidth, height: gateWidth === 390 ? 844 : 900 }, hasTouch: gateWidth === 390 });
test.describe.configure({ timeout: 180000 });
async function gateScreen(page: import('@playwright/test').Page, label: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await gateAxe(page);
  console.log('GATE_SCAN', JSON.stringify({width:gateWidth, label, path:new URL(page.url()).pathname.split('/').slice(2).map(part=>part.replace(/[a-f0-9-]{30,}/gi,'id')).join('/')}));
}
"""
step = """
async function gateStep<T>(page: import('@playwright/test').Page, name: string, check: () => Promise<T>) {
  return test.step(name, async () => {
    const result = await check();
    await gateScreen(page, name);
    return result;
  });
}
"""
def write(name, body):
    relative='epic6-gate-'+name+'.spec.ts'
    path=root/relative
    assert not path.exists()
    settings = preamble
    if name in {'na-50', 'notification-destination'}:
        # Exercise the touch and narrow-screen paths on the phone.
        settings = settings.replace('hasTouch: gateWidth === 390', 'isMobile: gateWidth === 390, hasTouch: gateWidth === 390')
    if name == 'notification-destination':
        fields='text: line.width,'
        assertion='expect(bounds.text).toBeLessThanOrEqual(bounds.available);'
        assert body.count(fields)==1 and body.count(assertion)==1
        body = body.replace(fields, 'lines: range.getClientRects().length, '+fields)
        body = body.replace(assertion, assertion + "\n      expect(bounds.lines).toBe(1);\n      console.log('GATE_RECEIPT_LINE', width, bounds.lines, bounds.text);")
    path.write_text(body+'\n'+settings+'\n')
for number in range(45,51):
    name='na-'+str(number)
    src=(root/(name+'.spec.ts')).read_text()
    assert 'test.step(' in src, name
    write(name, src.replace('test.step(', 'gateStep(page, ')+step)
def add_scans(name, points):
    src=(root/(name+'.spec.ts')).read_text()
    if name=='notification-destination':
        member_check='covered: coverRecord,'
        assert src.count(member_check)==1
        src=src.replace(member_check,member_check+"\n      whileHeld: () => gateScreen(page, 'Inbox task covered while checking its original recipient'),")
    for marker, page, label in points:
        if marker not in src: raise ValueError('Missing reviewed screen anchor: '+name+' '+marker)
        src=src.replace(marker, marker+'\n    await gateScreen('+page+', '+repr(label)+');')
    write(name,src)
add_scans('registration-matching', [
    ('await expect(label).toBeVisible();','page','Pending invitation reference'),
    ('await expect(holder.getByText(reference, { exact: true })).toBeVisible();','holder','First sign-in name and registration reference'),
    ("for (const email of emails) await expect(page.getByText(email, { exact: true })).toHaveCount(0);",'page','Private unfinished registrations'),
    ('await expect(confirm).toBeInViewport({ ratio: 1 });','page','Lead confirms membership removal'),
    ('await expect(retry).toBeInViewport({ ratio: 1 });','page','Membership removal retry'),
])
add_scans('planning-recovery', [
    ('await expect(location).toHaveAccessibleDescription(/location/i);','page','Publish with only the location missing'),
    ('await expect(capacity).toBeFocused();','page','Publish with an invalid capacity'),
    ("await expect(name).toHaveValue('Private meeting plans');",'page','Verified settings draft'),
    ("await expect(currency).toHaveValue('DKK');",'page','Replacement member settings'),
])

add_scans('notification-destination', [
    ("await expect(note).toHaveValue('I painted the welcome signs.');",'page','Original inbox recipient continues typing in the restored hand-in'),
    ('await coverRecord();','page','Replacement inbox recipient sees only account recovery'),
    ("await expect(receipt).toHaveText('Edit saved. Save new edits.');",'page','Saved edit receipt with the newer edit retained'),
    ('await verify.held;\n        await expect(feedback).toHaveCount(0);','page','Private draft covered while verifying a write refusal'),
    ('await covered(page);\n          await expect(feedback).toHaveCount(0);','page','Verification unavailable with safe retry'),
    ('await expect(feedback).toBeVisible();','page','Local task feedback restored to the verified member'),
    ("expect(await focus.evaluate((element) => element.matches(':focus-visible'))).toBe(true);",'page','Visible keyboard focus after account-change recovery'),
    ("await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();",'page','Removed member receives chapter access recovery'),
])

add_scans('wrap-notification-budget', [
    ("await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();",'page','Replacement member gets recovery after the covered budget write'),
    ("await expect(confirmed).toBeVisible();",'page','The original member sees the reconciled budget receipt'),
    ("await expect(page.getByRole('alert')).toContainText('try again', { ignoreCase: true });",'page','The original member can retry a refused budget save'),
    ("await expect(item).toHaveValue('');",'page','The saved budget line appears and the editor clears'),
])
add_scans('notification-integration', [
    ("expect(reads).toBe(1);",'page','Resolved inbox record returns without a second acknowledgement'),
])


discovery_name='event-discovery-tab'
discovery=(root/(discovery_name+'.spec.ts')).read_text()
# Add observations around the original assertions; leave the tab helper and member reads intact.
insertions=[
    ("        afterRelease: async () => {\n          await expect\n",
     "        whileHeld: () => gateScreen(page, 'Checking the ' + screen + ' for the ' + account + ' account'),\n        afterRelease: async () => {\n          await expect\n"),
    ("            await expect(action).toBeFocused();",
     "            await expect(action).toBeFocused();\n            await gateScreen(page, 'Verified member returns to the ' + screen);"),
    ("            await covered();\n          }",
     "            await covered();\n            await gateScreen(page, 'Covered ' + screen + ' after ' + account + ' verification');\n          }"),
    ("    expect(files).toEqual([]);",
     "    expect(files).toEqual([]);\n    await gateScreen(page, 'Calendar recovery after a member change');"),
    ("        await old.delivered;\n        await expect(recovery).toBeVisible();\n        await covered();",
     "        await old.delivered;\n        await expect(recovery).toBeVisible();\n        await covered();\n        await gateScreen(page, 'Late discovery response leaves verified recovery in place');"),
]
for original,replacement in insertions:
    if discovery.count(original)!=1:raise ValueError('Missing unique Events discovery observation: '+original)
    discovery=discovery.replace(original,replacement)

focus_scans=[
    ("      await expect(crew).toBeFocused();\n      const count",
     "      await expect(crew).toBeFocused();\n      await gateScreen(page, 'Focused crew link stays closed while checking the chapter');\n      const count"),
    ("  const href = await crew.evaluate((link: HTMLAnchorElement) => link.href);",
     "  const href = await crew.evaluate((link: HTMLAnchorElement) => link.href);\n  await gateScreen(page, 'The verified crew link regains its destination and keyboard position');"),
    ("        await expect(place).toBeFocused();",
     "        await expect(place).toBeFocused();\n        await gateScreen(page, 'Verified event detail restores the focused control');"),
    ("        await expect(next).toBeFocused();",
     "        await expect(next).toBeFocused();\n        await gateScreen(page, 'Intentional keyboard movement survives verification on ' + (list ? 'the Events list' : 'event detail'));"),
]
for original,replacement in focus_scans:
    if discovery.count(original)!=1:raise ValueError('Missing unique keyboard observation: '+original)
    discovery=discovery.replace(original,replacement)

write('event-discovery-tab',discovery)

native_name='home-notification-address'
native=(root/(native_name+'.spec.ts')).read_text()
cases=[
    ("test.info().project.name === 'verify'", "gateWidth === 1440", 1),
    ("await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');",
     "await expect(tab.getByRole('link', { name: 'Open Notifications' })).toBeVisible();\n    await gateScreen(tab, 'Expired Home notice offers the notifications inbox');\n    await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');",2),
    ("await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');",
     "await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');\n    await expect(tab.getByRole('heading', {name: 'Notifications', exact: true})).toBeVisible();\n    await gateScreen(tab, 'Inbox opened from an expired Home notification');",2),
    ("covered: () => expect(note).toHaveCount(0),", "covered: () => expect(note).toHaveCount(0),\n      whileHeld: () => gateScreen(tab, 'Private edit covered during the '+returning+' recipient check'),",1),
    ("await expect(note).toHaveCount(0);","await expect(note).toHaveCount(0);\n          await gateScreen(tab, 'New account receives recovery for a saved Home notification address');",1),
    (").toEqual([8, 11, 'backward']);",").toEqual([8, 11, 'backward']);\n          await gateScreen(tab, 'Verified Home recipient recovers the edit and backward selection');",1),
]
for anchor,expanded,count in cases:
    if native.count(anchor)!=count:raise ValueError('Missing native Home check '+anchor)
    native=native.replace(anchor,expanded)
write(native_name,native)

revoked_name='crew-membership-end'
revoked=(root/(revoked_name+'.spec.ts')).read_text()
split="for (const status of ['paused', 'removed'] as const)"
if revoked.count(split)!=1:raise ValueError('Missing the direct owner roster cases')
crew,detail=revoked.split(split)
for anchor,after in [
    ('await read.held;', "await gateScreen(page, 'Roster and budget covered while rechecking a '+status+' member');"),
    ('await read.delivered;', "await gateScreen(page, 'Roster and budget after the '+status+' member response');"),
]:
    if crew.count(anchor)!=1:raise ValueError('Missing crew membership check '+anchor)
    crew=crew.replace(anchor,anchor+'\n      '+after)
for anchor,after in [
    ('await read.held;', "await gateScreen(page, 'Direct event detail covers attendee names when its owner is '+status);"),
    ('await renewed.held;', "await gateScreen(page, 'Reactivated owner awaits a new roster read');"),
    ('await expect(name).toBeVisible();', "await gateScreen(page, 'Reactivated owner regains verified signed-up names');"),
]:
    if detail.count(anchor)!=1:raise ValueError('Missing direct owner roster membership check '+anchor)
    detail=detail.replace(anchor,anchor+'\n      '+after)
write(revoked_name,crew+split+detail)

home_name='home-crew-awards'
home=(root/(home_name+'.spec.ts')).read_text()
points=[
    ("    await expect(award).toContainText('Chapter workshop');\n    await expect(news).toBeVisible();","    await expect(award).toContainText('Chapter workshop');\n    await expect(news).toBeVisible();\n    await gateScreen(page, 'Signed-in member sees their verified 15 XP crew award and feed row');"),
    ("{ url: chapter.at + '/feed', covered, afterRelease: visible }","{ url: chapter.at + '/feed', covered, whileHeld: () => gateScreen(page, 'Home award and news stay covered until the original member is verified'), afterRelease: visible }"),
    ("switchAccount: () => chapter.signInAs('greta'),\n    afterRelease: async () => {","switchAccount: () => chapter.signInAs('greta'),\n    whileHeld: () => gateScreen(page, 'Previous member awards remain covered during an account switch'),\n    afterRelease: async () => {"),
    ("      await covered();","      await covered();\n      await gateScreen(page, 'Home offers recovery to the new member without the prior award');"),
    ("  await page.unroute(comments);","  await gateScreen(page, 'Home covers the unconfirmed comment before a member check');\n  await page.unroute(comments);"),
    ("    afterRelease: covered,","    afterRelease: async () => { await covered(); await gateScreen(page, 'Replacement account cannot see the prior comment draft'); },"),
    ("    afterRelease: () => expect(field).toHaveValue('Plan another door host.'),","    afterRelease: async () => { await expect(field).toHaveValue('Plan another door host.'); await gateScreen(page, 'Original author can retry the retained wrap-up comment'); },"),
    ("  await expect(row.getByText('Plan another door host.', { exact: true })).toBeVisible();","  await expect(row.getByText('Plan another door host.', { exact: true })).toBeVisible();\n  await gateScreen(page, 'Original author sees the posted wrap-up comment');"),
    ("    await page.evaluate(() => new Promise(requestAnimationFrame));\n    await expect(news).toBeVisible();","    await page.evaluate(() => new Promise(requestAnimationFrame));\n    await expect(news).toBeVisible();\n    await gateScreen(page, 'Latest authorized Home feed survives an earlier refused refresh');"),
]
for anchor,expanded in points:
    if home.count(anchor)!=1:raise ValueError('Missing Home award observation '+anchor)
    home=home.replace(anchor,expanded)
write(home_name,home)

entry_name='registration-private-fields'
entry=(root/(entry_name+'.spec.ts')).read_text()
saved_marker="test('a saved profile and its private edit"
if entry.count(saved_marker)!=1:raise ValueError('Expected the saved profile journeys')
entry,profile=entry.split(saved_marker)
points=[
    ("    await field.fill(privateEdit);","    await field.fill(privateEdit);\n    await gateScreen(page, 'Original member editing '+view);"),
    ("      covered,\n      afterRelease: async () => {","      covered,\n      whileHeld: () => gateScreen(page, 'Verifying the original member for '+view),\n      afterRelease: async () => {"),
    ("        await expect(field).toBeFocused();\n        await expect(match).toBeVisible();","        await expect(field).toBeFocused();\n        await expect(match).toBeVisible();\n        await gateScreen(page, 'Original member recovers their '+view+' edit and reference');"),
    ("      switchAccount: () => chapter.signInAs('nora'),","      switchAccount: () => chapter.signInAs('nora'),\n      whileHeld: () => gateScreen(page, 'Registration details stay covered during a '+view+' account switch'),"),
    ("        await covered();","        await covered();\n        await gateScreen(page, 'Replacement member receives recovery for '+view);"),
]
for anchor,expanded in points:
    if entry.count(anchor)!=1:raise ValueError('Missing registration observation '+anchor)
    entry=entry.replace(anchor,expanded)
profile_points=[
    ("      await expect(name).toBeFocused();","      await expect(name).toBeFocused();\n      await gateScreen(page, 'Original member resumes the verified saved-profile edit');"),
    ("      await covered();","      await covered();\n      await gateScreen(page, 'New member receives profile recovery without prior edits');"),
    ("    await read.held;","    await read.held;\n    await gateScreen(page, 'Foreground account change covers the saved profile');"),
    ("    await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();\n    await expect(name).toHaveCount(0);","    await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();\n    await expect(name).toHaveCount(0);\n    await gateScreen(page, 'Changed account receives a profile recovery link');"),
]
for anchor,expanded in profile_points:
    if profile.count(anchor)!=1:raise ValueError('Missing saved-profile observation '+anchor)
    profile=profile.replace(anchor,expanded)
write(entry_name,entry+saved_marker+profile)

reminder_name='event-notification-recipient'
reminder=(root/(reminder_name+'.spec.ts')).read_text()
marker="await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');"
if reminder.count(marker)!=1:raise ValueError('Missing expired reminder confirmation')
reminder=reminder.replace(marker,"await gateScreen(tab, 'Expired event reminder offers the chapter inbox');\n  "+marker)
write(reminder_name,reminder)

invites=(root/'na-21.spec.ts').read_text()
header=invites[:invites.index("\ntest('AC1:")]
start=invites.index("test('Two cancels that are both refused")
end=invites.index("\n});\n",start)+len("\n});\n")
case=invites[start:end]
points=[
    ("  await page.unroute('**/api/c/*/invitations');","  await gateScreen(page, 'Previously verified lead sees both restored invitations after the offline refresh');\n  await page.unroute('**/api/c/*/invitations');"),
    ("    afterRelease: async () => {","    whileHeld: () => gateScreen(page, 'Restored invitations covered during a real account switch'),\n    afterRelease: async () => {"),
    ("      await covered();","      await covered();\n      await gateScreen(page, 'Other chapter receives access recovery without either invitation');"),
]
for anchor,expanded in points:
    if case.count(anchor)!=1:raise ValueError('Missing rollback observation '+anchor)
    case=case.replace(anchor,expanded)
write('offline-invitations',header+'\n'+case)

# Show each user-visible recovery state at the gate's own phone and desktop widths.
access_name='chapter-access-loss'
access=(root/(access_name+'.spec.ts')).read_text()
for anchor,observation in [
    ("      await read.held;", "await gateScreen(page, 'Foreground '+screen+' covered while rechecking its chapter member');"),
    ("      await expect(screen === 'home' ? bell : recovery).toBeFocused();\n      for (const field of privateFields) await expect(field).toHaveCount(0);", "await gateScreen(page, 'Paused member receives chapter recovery on '+screen);"),
    ("    await expect(budget).toHaveCount(0);", "await gateScreen(page, 'Confirmed reconnect denial covers the '+view+' roster');"),
    ("    await expect(retry).toBeVisible();\n    await expect(reference).toHaveCount(0);", "await gateScreen(page, 'Registration details covered after a definitive '+action+' refusal');"),
    ("      await expect(reference).toBeVisible();", "await gateScreen(page, 'Fresh lead verification restores invitations after '+action+' recovery');"),
]:
    if access.count(anchor)!=1: raise ValueError('Missing foreground access observation '+anchor)
    access=access.replace(anchor,anchor+'\n    '+observation)
write(access_name,access)

forms_name='form-keyboard-recovery'
forms=(root/(forms_name+'.spec.ts')).read_text()
for before,after in [
    ("info.project.name === 'verify'", "gateWidth === 1440"),
    ("info.project.name === 'phone'", "gateWidth === 390"),
    ("    await returnToMemberTab(page, { ...verify, afterRelease: restored });",
     "    await gateScreen(page, 'Keyboard position in '+screen+' before a real tab return');\n    await returnToMemberTab(page, { ...verify, afterRelease: restored });\n    await gateScreen(page, 'Verified author recovers the visible keyboard position in '+screen);"),
    ("await expect(main.getByRole('button', { name: 'Try again' })).toBeFocused();",
     "await expect(main.getByRole('button', { name: 'Try again' })).toBeFocused();\n        await gateScreen(page, 'Verification failure in '+screen+' announces retry and focuses the action');"),
    ("    await restored();", "    await restored();\n    await gateScreen(page, 'Successful '+screen+' retry restores the focused edit');"),
    ("        await verify.covered();", "        await verify.covered();\n        await gateScreen(page, 'Changed account gets focused recovery in '+screen);"),
]:
    if forms.count(before)!=1: raise ValueError('Missing form keyboard observation '+before)
    forms=forms.replace(before,after)
write(forms_name,forms)

current_name='chapter-recipient-return'
current=(root/(current_name+'.spec.ts')).read_text()
for anchor,extra in [
    ("      await bound.held;", "await gateScreen(page, 'Bell denial covers '+screen+' data until the current member is verified');"),
    ("      if (screen === 'crew') await expect(budget).toBeVisible();\n      await expect(more).toBeVisible();", "await gateScreen(page, 'Verified original member recovers the '+screen+' attendee list');"),
    ("    await expect(bell).toHaveAccessibleName('Notifications');\n    await expect(bell).toBeFocused();", "await gateScreen(page, 'Focused neutral notification bell during a chapter check');"),
    ("    await expect(bell).toHaveAccessibleName(/unread/);\n    await expect(bell).toBeFocused();", "await gateScreen(page, 'Verified bell retains the original keyboard focus');"),
    ("    await expect(page.getByLabel('Email addresses')).toHaveCount(0);", "await gateScreen(page, 'Invitation list is covered after a missing resend');"),
    ("    await expect(page.getByText(cancelled.email, { exact: true })).toHaveCount(0);", "await gateScreen(page, 'Both completed invitation changes are reconciled');"),
    ("    await check.held;\n    await expect(retry).toBeFocused();", "await gateScreen(page, 'Focused Feed retry during background verification');"),
    ("  await expect(retry).toHaveCount(0);\n  await expect(feed).toBeFocused();", "await gateScreen(page, 'Successful Feed retry returns keyboard focus to the heading');"),
]:
    if current.count(anchor)!=1: raise ValueError('Missing current recipient observation '+anchor)
    current=current.replace(anchor,anchor+'\n    '+extra)
write(current_name,current)

route_name='chapter-route-boundary'
route=(root/(route_name+'.spec.ts')).read_text()
if route.count("info.project.name === 'verify'")!=1: raise ValueError('Unexpected route viewport')
route=route.replace("info.project.name === 'verify'","gateWidth === 1440")
for anchor,extra in [
    ("      await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);", "await gateScreen(page, screen+' content, actions and navigation covered during the member check');"),
    ("      await expect(page.getByRole('main').getByText('Reload page', { exact: true })).toBeVisible();", "await gateScreen(page, screen+' account-change recovery without previous chapter details');"),
    ("    await expect(retry).toBeFocused();", "await gateScreen(page, 'Private proposal draft remains covered while Retry has focus');"),
    ("    await expect(field).toHaveValue('Help other volunteers learn.');", "await gateScreen(page, 'Verified proposal author continues the edit from the recovered selection');"),
    ("      await expect(recover).toBeInViewport();", "await gateScreen(page, 'Current '+screen+' '+method+' denial gives focus to recovery');"),
    ("    await expect(next).toBeInViewport();", "await gateScreen(page, count===1?'Keyboard on the verified empty invitation heading':'Keyboard moves to the verified next invitation after resend');"),
    ("  await expect(page.getByRole('main').getByRole('link', { name: 'Reload page' })).toBeFocused();", "await gateScreen(page, 'Changed member receives keyboard recovery for a pending onboarding action');"),
]:
    if route.count(anchor)!=1: raise ValueError('Missing chapter route observation '+anchor)
    route=route.replace(anchor,anchor+'\n    '+extra)
write(route_name,route)

board_name='chapter-resource-return'
board=(root/(board_name+'.spec.ts')).read_text()
if board.count("info.project.name === 'verify'")!=1: raise ValueError('Unexpected Board viewport')
board=board.replace("info.project.name === 'verify'", "gateWidth === 1440")
for anchor,extra in [
    ("    await tasks.held;\n    await expect(rows).toHaveCount(0);", "await gateScreen(page,'Board rows withheld until an authorized task read returns');"),
    ("    tasks.release();\n    await expect(rows).toBeVisible();", "await gateScreen(page,'Original member receives the freshly verified Board');"),
    ("    expect((await main.boundingBox())?.height).toBeGreaterThan(400);", "await gateScreen(page,'Board reserves layout during its first module download');"),
    ("    await expect(page.getByRole('button', { name: 'More' })).toBeVisible();", "await gateScreen(page,'Board stays in the chapter with a retry after a download failure');"),
    ("      main.getByRole('link', { name: 'Write a welcome post for new members' }),\n    ).toBeVisible();", "await gateScreen(page,'Board successfully reopens after retry');"),
    ("    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);", "await gateScreen(page,screen+' reports chapter membership loss before the bell');"),
    ("    await expect(main.getByText('Who signed up', { exact: true })).toHaveCount(0);", "await gateScreen(page,'Public event recovery contains no private roster markup');"),
    ("  await expect(privateRow).toBeVisible();", "await gateScreen(page,'Lead sees the unpublished task for their role');"),
    ("        await expect(page.getByText('Reserve two tables.', { exact: true })).toHaveCount(0);", "await gateScreen(page,'Covered guide does not restore its prior private suggestions');"),
    ("        ).toEqual([6, 11, 'backward']);", "await gateScreen(page,'Verified guide author recovers suggestion text and selection');"),
    ("      await covered();", "await gateScreen(page,'Open member Board receives safe recovery in the replacement lead session');"),
    ("      await expect(rows).toBeVisible();\n      await expect(privateRow).toHaveCount(0);", "await gateScreen(page,'Returning member sees published tasks without the lead draft');"),
    ("  await expect(page.getByRole('alert')).toContainText('Sign in to download');", "await gateScreen(page,'Expired calendar action offers the appropriate sign-in');"),
    ("  await expect(calendar).toHaveCount(0);", "await gateScreen(page,'Later signup refusal names the current action');"),
]:
    if board.count(anchor)!=1: raise ValueError('Missing Board recovery observation '+anchor)
    board=board.replace(anchor,anchor+'\n    '+extra)
write(board_name,board)

views_name='verified-views'
views=(root/(views_name+'.spec.ts')).read_text()
if views.count("info.project.name === 'verify'")!=1: raise ValueError('Unexpected default viewport for corrected views')
views=views.replace("info.project.name === 'verify'", "gateWidth === 1440")
for anchor, extra in [
    ("        await expect(old).toHaveCount(0);\n        await rows.held;", "await gateScreen(page,'Direct task with old activity withheld and the original comment draft');"),
    ("        ).toEqual([3, 7, 'backward']);", "await gateScreen(page,'Direct task with current activity and the author’s restored selection');"),
    ("  await expectRecovery(page);\n  await expect(field).toHaveCount(0);", "await gateScreen(page,'Chapter recovery after a quiet task activity refresh reports loss of the session');"),
    ("          await expectRecovery(page);\n          await expect(field).toHaveCount(0);", "await gateScreen(page,'Guide recovers when its current '+action+' detects the account change');"),
    ("          await expect(field).toHaveValue('Use the latest table plan.');", "await gateScreen(page,'Guide keeps the author’s draft after '+outcome+' '+action+' response');"),
    ("      person === 'greta' ? 1 : 0,\n    );", "await gateScreen(page,'Reopened chapter directory for '+person+' shows authorized people');"),
    ("      await expect(next).toBeFocused();", "await gateScreen(page,'Verified Board continues to the next task from the restored link');"),
    ("      await expect(page.getByRole('button', { name: 'More' })).toBeVisible();\n      module.release();", None),
    ("      await expect(retry).toBeVisible();", "await gateScreen(page,'Direct '+screen+' link offers retry after a failed download');"),
    ("        main.getByRole('heading', { name: screen === 'teams' ? 'Teams' : team.name, exact: true }),\n      ).toBeVisible();", "await gateScreen(page,'Direct '+screen+' link reopens after retry');"),
    ("        ).toEqual([8, 13, 'backward']);", "await gateScreen(page,'Surviving comment returns to its author with its edit and backward selection');"),
    ("      await expect(page.getByRole('heading', { name: 'Board', exact: true })).toBeFocused();", "await gateScreen(page,'Board heading receives focus when the previous task leaves the filtered Board');"),
]:
    if views.count(anchor)!=1: raise ValueError('Missing corrected views observation '+anchor)
    if extra is None:
        views=views.replace(anchor,anchor.replace("      module.release();","      await gateScreen(page,'Direct '+screen+' link shows loading with chapter navigation');\n      module.release();"))
    else:
        views=views.replace(anchor,anchor+'\n    '+extra)
write(views_name,views)

# The direct filtered Board case selects a column using Playwright's native isMobile fixture.
generated=root/('epic6-gate-'+views_name+'.spec.ts')
source=generated.read_text()
option='hasTouch: gateWidth === 390'
if source.count(option)!=1: raise ValueError('Unexpected corrected views mobile option')
generated.write_text(source.replace(option,'isMobile: gateWidth === 390, '+option))

directory_name='directory-actions'
directory=(root/(directory_name+'.spec.ts')).read_text()
for anchor,label in [
    ("          expect(await dialog.evaluate((node) => node.matches(':modal'))).toBe(true);", "'Verified lead returns to the People change dialog and its Cancel action'"),
    ("            page.getByRole('main').getByRole('link', { name: 'Greta Example' }),\n          );", "'Dismissing the People dialog restores the directory keyboard sequence'"),
    ("          await expect(page.getByRole('link', { name: 'Carl Example' })).toHaveCount(0);", "'People withdraws the previous change dialog and rows after '+result+' return'"),
    ("        await expect(page.getByRole('link', { name: 'Carl Example' })).toHaveCount(0);\n        await expect(own).toHaveCount(0);", "'Committed self-demotion withdraws the management action and paused member'"),
    ("      'an unverified list cannot send',\n    ).toBe(false);", "'The new team cannot be submitted before its directory is verified'"),
    ("      await expect(purpose).toHaveValue('Plans the next workshop.');", "'The original member recovers the unsaved new team purpose'"),
    ("        await expect(name).toHaveValue('');", "'A committed creation returns as a verified team row'"),
    ("          await expect(nominee).toHaveCount(0);", "'A former lead returns to team membership without management choices'"),
    ("          await expect(add).toHaveValue(nora.id);", "'Returning lead receives the eligible management selection with a nominee '+result"),
    ("      await expect(purpose).toHaveValue('Invite workshop speakers.');", "'The eligible team author retains the draft after a resource refusal'"),
    ("        await expect(name).toHaveCount(0);\n        await expect(purpose).toHaveCount(0);", "'The team draft stays covered after '+outcome"),
    ("      const roster = await height(1);", "'Direct '+screen+' reserves the verified lead’s heading and roster while loading'"),
    ("      expect(roster).toBeGreaterThan((await height(1)) / 2);", "'The ready '+screen+' fills its reserved space'"),
    ("    await expect(page.getByRole('dialog', { name: 'Greta Example' })).toBeVisible();", "'The lead can change their role after another lead’s promotion is confirmed'"),
]:
    if directory.count(anchor)!=1: raise ValueError('Missing confirmed directory action '+anchor)
    directory=directory.replace(anchor,anchor+'\n        await gateScreen(page,'+label+');')
write(directory_name,directory)

feedback_name='directory-feedback'
feedback=(root/(feedback_name+'.spec.ts')).read_text()
if feedback.count("info.project.name === 'verify'")!=1: raise ValueError('Unexpected People viewport')
feedback=feedback.replace("info.project.name === 'verify'","gateWidth === 1440")
for anchor,label in [
    ("              await expect(message).toBeVisible();", "'A verified original member receives the delayed '+screen+' failure'"),
    ("            await expect(message).toHaveCount(0);\n          },\n        });", "'Prior '+screen+' failure feedback is absent after '+viewer+' navigation or role change'"),
    ("      await expect(bell).toBeFocused();\n      await expect(dialog).toHaveCount(0);", "'Notifications keeps the deliberately chosen keyboard and the People confirmation stays closed'"),
    ("      await expect(page).toHaveURL('/alpha/notifications');", "'Enter follows the chosen notification link after People verification'"),
    ("      await expect(dialog.getByRole('button', { name: 'Pause membership' })).toBeVisible();", "'The verified lead can explicitly reopen the People change sheet'"),
    ("    await expect(purpose).toBeFocused();", "'A delayed duplicate-name response preserves the newer team wording and focused purpose'"),
    ("          await expect(page.getByText('No answer. Check the list.', { exact: true })).toBeVisible();", "'A verified '+screen+' action can show a fresh result after a lost reply'"),
    ("    await expect(page.getByText('That did not work. Try again.')).toHaveCount(0);", "'A different team keeps its own action and feedback after a retired write'"),
    ("          else await expect(failure).toBeVisible();", "'The verified People row and outcome for a delayed '+first+' change'"),
    ("        await expect(main.getByRole('status').filter({ hasText: 'Loading' })).toBeVisible();\n        expect(Math.abs((await rosterTop()) - readyTop)).toBeLessThanOrEqual(1);", "'People keeps the verified '+kind+' description height while the chapter name is withheld'"),
    ("        await expect(main.getByText('The people could not be loaded.')).toBeVisible();", "'People offers a retry without exposing the prior '+kind+' chapter name'"),
    ("      await expect(description).toBeVisible();\n      expect(Math.abs((await rosterTop()) - readyTop)).toBeLessThanOrEqual(1);", "'The full verified '+kind+' chapter description and roster return at their previous position'"),
]:
    if feedback.count(anchor)!=1: raise ValueError('Missing directory feedback observation '+anchor)
    if '},\n        });' in anchor:
        marker='            await expect(message).toHaveCount(0);'
        feedback=feedback.replace(anchor,anchor.replace(marker,marker+'\n            await gateScreen(page,'+label+');'))
    else:
        feedback=feedback.replace(anchor,anchor+'\n        await gateScreen(page,'+label+');')
write(feedback_name,feedback)
# Additional observations for the publication page opened from Home or a notification.
# write() and root come from the unchanged gate instrumenter.
publication=(root/'publication-return.spec.ts').read_text()
marker="      ...(account !== 'original' && { switchAccount: changes[account] }),"
assert publication.count(marker)==1
publication=publication.replace(marker,marker+"\n      whileHeld: () => gateScreen(page, 'Publication is covered while checking the '+account+' reader'),")
for anchor,label in [
    ("await expect(page.getByText(fresh.body)).toBeVisible();","Publication body read again for the original member"),
    ("await expect(page.getByRole('link', { name: action })).toBeVisible();","Publication has a recovery link for the current account"),
    ("await expect(again).toBeVisible();","Publication remains covered after a failed read and offers retry"),
    ("await expect(home).toBeFocused();","Reader keeps their deliberately chosen keyboard focus on publication recovery"),
    ("if (!published) throw new Error('Missing publication date');","Notification recipient can read the scheduled event publication"),
    ("await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();","Publication is covered when membership ends"),
]:
    assert publication.count(anchor)==1,(anchor,publication.count(anchor))
    publication=publication.replace(anchor,anchor+'\n      await gateScreen(page, '+repr(label)+');')
write('publication-return',publication)


# The retry journey is shared by copied profiles, copied publications and notified publications.
# Keep its actual interactions, adding observations only in a temporary copy for this gate.
retry_helper=(root/'support/reading-retry.ts').read_text()
for marker,label in [
    ('      second.release();\n      await expect(failure).toBeFocused();','Recovery remains available after a second failed manual read'),
    ('        await expect(main).toBeFocused();','The automatic verified read keeps the chosen main focus'),
    ("  await expect(heading).toBeFocused();\n  // This time the verified title itself held focus before both reads failed.",'A fresh manual retry restores the authorized heading once'),
]:
    assert retry_helper.count(marker)==1,marker
    retry_helper=retry_helper.replace(marker,marker+"\n      await gateScreen(page,"+repr(label)+");")
gate_func=preamble[preamble.index('async function gateScreen'):]
gate_import="import { expectNoAccessibilityViolations as gateAxe } from './accessibility';\nconst gateWidth=Number(process.env.EPIC6_GATE_WIDTH);\n"
(root/'support/epic6-gate-reading-retry.ts').write_text(retry_helper+'\n'+gate_import+gate_func)

reading=(root/'publication-reading.spec.ts').read_text()
reading=reading.replace("from './support/reading-retry'","from './support/epic6-gate-reading-retry'")
normal_width='await page.setViewportSize(desktop.viewport);'
assert reading.count(normal_width)==1
reading=reading.replace(normal_width,'await page.setViewportSize({ width: gateWidth, height: gateWidth === 390 ? 844 : 900 });')
for anchor,label in [
    ('await expect(waiting).toBeInViewport();', "`Covered ${kind}, opened from ${entry}, at the ${outer ? 'recipient' : 'publication'} check`"),
    ('if (distance) await expect(heading).not.toBeInViewport();', "`Verified ${kind} reopened from ${entry} at its reading position`"),
    ('await expect(next).toBeInViewport();', "`Next keyboard control in the ${kind} opened from ${entry}`"),
    ('expect(height).toBeGreaterThan(0);',repr('Short scheduled publication before checking the member again')),
]:
    assert reading.count(anchor)==1,(anchor,reading.count(anchor))
    scan='await gateScreen(page,'+label+');'
    if anchor=='await expect(waiting).toBeInViewport();':
        # The same assertion also runs in the background tab before the reader returns.
        scan="if (await page.evaluate(() => document.visibilityState === 'visible')) "+scan
    reading=reading.replace(anchor,anchor+'\n    '+scan)
marker="    afterRelease: () => expect(heading).toBeFocused(),"
assert reading.count(marker)==1
reading=reading.replace(marker,"    whileHeld: () => gateScreen(page, 'Short publication holds its card height with private details removed'),\n"+marker)
for anchor,label in [
    ('await expect(failure).toBeFocused();','A notified publication announces the read failure'),
    ("await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();",'The next keyboard action retries a notified publication'),
    ('          await expect(heading).toBeFocused();','The notified publication title takes focus after an accepted retry'),
]:
    assert reading.count(anchor)==1,anchor
    reading=reading.replace(anchor,anchor+'\n      await gateScreen(page,'+repr(label)+' + " with the " + first + " response first");')
long_retry_marker="    page.getByRole('heading', { name: title }),\n  );"
assert reading.count(long_retry_marker)==1
reading=reading.replace(long_retry_marker,long_retry_marker+"\n  await gateScreen(page, 'The copied long publication keeps its reading position after keyboard retry');")
write('publication-reading',reading)

# Inspect the notification's own reader, recovery, and successor's profile through the real app.
person=(root/'person-notification.spec.ts').read_text()
for marker,label in [
    ('await checkRead(await first);', 'Person first opened from '),
    ('        await expect(profile).toBeVisible();', 'Person restored to the verified recipient from '),
    ('await checkRead(await answer);', 'Person remains covered after a late read from '),
    ("await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();", 'Changed recipient has account recovery from '),
    ("await expect(page.getByRole('heading', { name: names.greta, exact: true })).toBeVisible();", 'Replacement member opens their own profile after returning from '),
]:
    assert person.count(marker)==1,marker
    person=person.replace(marker,marker+"\n      await gateScreen(page,"+repr(label)+" + entry);")
marker='      covered,\n      afterRelease: async () => {'
assert person.count(marker)==1
person=person.replace(marker,"      covered,\n      whileHeld: () => gateScreen(page, 'Person is covered while its original recipient returns from ' + entry),\n      afterRelease: async () => {")
write('person-notification',person)

add_scans('proposal-recovery',[
    ("await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('125.50');",'page','The verified proposer recovers their saved estimate after sign-in'),
    ("await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('');",'page','The fresh proposal starts without a saved estimate'),
    ("await expect(page).toHaveURL('/alpha/home');",'page','A replacement account can use its own Home after proposal sign-in'),
])

profile_reading=(root/'person-reading.spec.ts').read_text()
assert profile_reading.count(normal_width)==1
profile_reading=profile_reading.replace(normal_width,'await page.setViewportSize({ width: gateWidth, height: gateWidth === 390 ? 844 : 900 });')
profile_marker="        ...(result === 'offline' && { verificationStatus: 503 }),"
assert profile_reading.count(profile_marker)==1
profile_reading=profile_reading.replace(profile_marker,profile_marker+"\n        whileHeld: () => gateScreen(page, 'Paused profile from People stays covered for ' + result),")
for anchor,number,label in [
    ('            await covered();',2,"'Direct paused profile recovery for ' + result"),
    ("            await expect(email).toBeVisible();",1,"'The original lead can read the paused profile after retry'"),
    ("await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused();",1,"'Keyboard after verified profile return from ' + entry"),
    ('await expect(bell).toBeFocused();',2,"'Person read respects the notification bell keyboard choice'"),
    ("await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();",1,"'Notified person recovery offers the next keyboard action'"),
]:
    assert profile_reading.count(anchor)==number, (anchor,profile_reading.count(anchor))
    profile_reading=profile_reading.replace(anchor,anchor+'\n      await gateScreen(page,'+label+');')
profile_marker='await expect(label).toBeInViewport();'
assert profile_reading.count(profile_marker)==1
profile_reading=profile_reading.replace(profile_marker,profile_marker+"\n      if (await page.evaluate(() => document.visibilityState === 'visible')) await gateScreen(page,'Visible profile reading position from '+entry+' through '+(outer ? 'recipient' : 'person')+' verification');")
long_retry_marker='  await retryBelowTitle(page, url, title);'
assert profile_reading.count(long_retry_marker)==1
profile_reading=profile_reading.replace(long_retry_marker,long_retry_marker+"\n  await gateScreen(page, 'The copied long profile keeps its reading position after keyboard retry');")
for marker, label in [
    ("  expect(link.y).toBe(action.y);", "A member name and its separate Change action align on the same People row"),
    ("  await expect(change).toBeFocused();", "Keyboard navigation reaches the separate People role action"),
    ("  await expect(page.getByRole('dialog')).toBeVisible();", "The People role dialogue opens from the focused Change action"),
]:
    assert profile_reading.count(marker)==1, marker
    profile_reading=profile_reading.replace(marker,marker+"\n  await gateScreen(page,"+repr(label)+");")
write('person-reading',profile_reading)

retry_reader=(root/'reader-retry.spec.ts').read_text()
retry_reader=retry_reader.replace("from './support/reading-retry'","from './support/epic6-gate-reading-retry'")
assert retry_reader.count(normal_width)==1
retry_reader=retry_reader.replace(normal_width,'await page.setViewportSize({ width: gateWidth, height: gateWidth === 390 ? 844 : 900 });')
for marker,label in [
    ('await expect(failure).toBeFocused();', 'The failed copied address announces recovery for '),
    ('await expect(retry).toBeFocused();', 'The keyboard can retry the copied '),
    ('await expect(heading).toBeFocused();','The reattached heading takes keyboard focus in the copied '),
    ('pending.release();\n        await expect(heading).toBeVisible();\n        await expect(home).toBeFocused();', 'Chosen Home link keeps keyboard focus after the copied '),
]:
    assert retry_reader.count(marker)==1,marker
    retry_reader=retry_reader.replace(marker,marker+'\n      await gateScreen(page,'+repr(label)+' + kind + " " + when);')
write('reader-retry',retry_reader)

