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
    ("await expect(receipt).toHaveText('Edit saved. Save new edits.');",'page','Saved edit receipt with the newer edit retained'),
    ('await verify.held;\n        await expect(feedback).toHaveCount(0);','page','Private draft covered while verifying a write refusal'),
    ('await covered(page);\n          await expect(feedback).toHaveCount(0);','page','Verification unavailable with safe retry'),
    ('await expect(feedback).toBeVisible();','page','Local task feedback restored to the verified member'),
    ("expect(await focus.evaluate((element) => element.matches(':focus-visible'))).toBe(true);",'page','Visible keyboard focus after account-change recovery'),
    ("await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();",'page','Removed member receives chapter access recovery'),
])
