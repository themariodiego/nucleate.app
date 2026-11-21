import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UnauthorizedError, type Client } from '@modelcontextprotocol/client';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { demoPeopleSchema } from '@nucleate/shared';
import { appOrigin } from '../scripts/lib/local-settings.mjs';
import { lookedAtWithin, patience, verdictOn, type Reading } from '../scripts/lib/outside.mjs';
import { preview } from '../scripts/lib/published.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import {
  atTheClient,
  claudeCallback,
  connector,
  connectorClient,
} from './support/connector-client';
import {
  caption,
  hold,
  isRecorded,
  openEvidencePage,
  show,
  tell,
  test,
  type DemoPerson,
} from './support/evidence';
import { backdropOf, contrast, focusRingOf, misfits } from './support/measure';

// A person adds the connector in Claude: no test can. So the first three criteria are proven with a
// real MCP client, the SDK's own, against the app on this machine, as the story's note asks: it is
// given the connector's address and nothing else, as Claude is. What only the product owner can
// show, that Claude itself gets through, is the last section of the spike note, and the fourth
// test says in every run whether that section has been written (docs/TEST_STRATEGY.md, section 6).

const origin = appOrigin();
const repository = join(import.meta.dirname, '..');
const note = 'docs/spikes/na-18-connector.md';
/** The note's last section, which only the product owner's own try in Claude can fill. */
const whatHeSaw = 'What the product owner saw in Claude';
/** What that section says until he has tried. */
const nobodyHasTried = 'Nobody has tried this in Claude yet.';
/** What it lists until then: the questions his answer must settle. */
const stillToSettle = 'What his answer must settle:';
const aDay =
  /\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d\b/;

/**
 * How the note's last section stands. It is open while it says that nobody has tried. It is
 * answered when that sentence and the list of open questions are both gone and it names the day
 * of the try: taking one sentence out answers nothing. Anything else is neither, and is a note
 * that no longer says which.
 */
function standingOf(section: string): 'open' | 'answered' | 'neither' {
  if (section.includes(nobodyHasTried)) return 'open';
  return !section.includes(stillToSettle) && aDay.test(section) ? 'answered' : 'neither';
}

// No test here leans on another, and each has a demo person of its own: an approval that one test
// withdraws is nobody else's.
test.describe.configure({ mode: 'parallel', timeout: 60_000 });

type As = (person: DemoPerson) => Promise<void>;
type ConnectorClient = ReturnType<typeof connectorClient>;

/** The heading of the consent screen for somebody who is not signed in. */
const signedOutTitle = 'An app asks to connect to nucleate.app';

/** The colour of the screen's own words, as a browser writes it (`--color-ink`). */
const ink = 'rgb(0, 0, 0)';

const allow = (page: Page) => page.getByRole('button', { name: 'Allow access' });
const refuse = (page: Page) => page.getByRole('button', { name: 'Don’t allow' });

/** The whole way in: the client asks, the person approves on the app's screen, the client connects. */
async function approved(page: Page, as: As, person: DemoPerson, client: ConnectorClient) {
  const consent = await client.askToConnect();
  await as(person);
  const cameBackTo = await atTheClient(page, async () => {
    await page.goto(consent.href);
    await allow(page).click();
  });
  await client.takeAnswer(cameBackTo);
  return client.connect();
}

/** Everything a connected client can read of the server, as text: what it says of itself, its tools, and one answer. */
async function everythingReadBy(client: Client, answer: unknown) {
  return JSON.stringify([
    client.getServerVersion(),
    client.getInstructions(),
    await client.listTools(),
    answer,
  ]);
}

/** The names by which a chapter of the demo data could show up: its own, its address, and its people's. */
async function namesOf(request: APIRequestContext, chapter: 'alpha' | 'beta') {
  const chapters = demoPeopleSchema.parse(await (await request.get('/api/demo/people')).json());
  const { slug, name, people } = chapters.find((one) => one.slug === chapter) ?? {};
  if (!slug || !name || !people) throw new Error(`The demo data has no chapter ${chapter}.`);
  return [slug, name, ...people.flatMap((one) => [one.name, one.person])];
}

/** One request to the connector as a client sends it, with whatever access it is given. */
function callWhoAmI(request: APIRequestContext, at: string, headers: Record<string, string> = {}) {
  return request.post(at, {
    headers: { Accept: 'application/json, text/event-stream', ...headers },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'who_am_i' } },
    timeout: 10_000,
  });
}

/** How the protocol says a connector refuses: 401, and where a client finds out how to ask for access. */
async function refusalAt(request: APIRequestContext, at: string, headers?: Record<string, string>) {
  const refused = await callWhoAmI(request, at, headers);
  const challenge = refused.headers()['www-authenticate'] ?? '';
  const [, metadata] = /resource_metadata="([^"]+)"/.exec(challenge) ?? [];
  return { status: refused.status(), challenge, metadata, body: await refused.text() };
}

/**
 * Looks at something outside this commit, as story 1.5's tests do, by the same rule
 * (scripts/lib/outside.mjs): a fast run says what is there and what is not, and fails for neither;
 * a recording is the proof of the criterion and fails where the real thing is missing.
 */
function outside(page: Page, what: string, look: () => Promise<Reading>) {
  const recording = isRecorded(test.info());
  return test.step(what, async () => {
    const reading = await lookedAtWithin(look, recording ? undefined : patience).then(
      (read): Reading => read ?? { missing: 'Nothing was read.' },
      (error: unknown): Reading => {
        if (recording) throw error;
        return {
          missing: (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '',
        };
      },
    );
    const { said, fails } = verdictOn(what, reading, recording);
    const criterion = /^AC\d+/.exec(test.info().title)?.[0] ?? test.info().title;
    tell(`${criterion}, outside this commit. ${said}`, 'outside this commit');
    await show(page, reading.at ?? 'Outside this commit', said);
    expect.soft(fails, fails).toBeUndefined();
  });
}

test('AC1: signed in as a demo member, I approve the access on a screen that says what it is', async ({
  page,
  as,
}) => {
  const client = connectorClient('Claude (a test client)');

  await openEvidencePage(page, 'A client is given the connector’s address, and nothing else');
  const consent =
    await test.step('A client with no access asks to connect, and is sent to the app’s own screen', async () => {
      const sentTo = await client.askToConnect();
      expect(`${sentTo.origin}${sentTo.pathname}`).toBe(`${origin}/authorize`);
      await show(page, `It asked ${connector}`, 'and was refused: nobody has approved it.');
      await show(page, 'It was told where to send the person', `${origin}/authorize`);
      return sentTo;
    });

  await test.step('Signed in as Alma Example of Alpha, the screen says what the client will see and do', async () => {
    await as('alpha.member1');
    await page.goto(consent.href);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'An app asks to see who you are',
    );
    // The name is the client's own word for itself, and is shown as that.
    await expect(page.getByText('It calls itself “Claude (a test client)”.')).toBeVisible();
    await expect(
      page.getByText('You are signed in as Alma Example, a member of Alpha.'),
    ).toBeVisible();
    const seen = page.getByRole('list', { name: 'It will be able to see' }).getByRole('listitem');
    await expect(seen).toHaveText(['Your name', 'Your chapter']);
    await expect(
      page.getByText('It cannot see anything else, and it cannot change anything.'),
    ).toBeVisible();
    // The screen from its top, with the logo: the caption moves out of its way.
    await caption(
      page,
      'The app’s own screen: who asks, as whom I answer, what it will see',
      'bottom',
    );
  });

  await test.step('It says where the access goes, and offers to allow it or not', async () => {
    // The client of this test is on this machine, as Claude Code is on a member's own. The screen
    // says so in words a member knows, and names no address of the machine.
    const sentTo = page.getByText(
      'Its access is sent to an app on this device. Allow only if you started connecting in that app yourself, just now.',
    );
    await expect(sentTo).toBeVisible();
    await expect(sentTo).toHaveCSS('color', ink);
    await expect(page.getByRole('main')).not.toContainText(/127\.0\.0\.1|localhost/);
    await expect(allow(page)).toBeVisible();
    await expect(refuse(page)).toBeVisible();
    await expect(page.getByText(/Beta|Sample/)).toHaveCount(0);
    expect(await misfits(page), 'Nothing sticks out sideways or is cut off').toEqual([]);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Allow access: the app sends the browser back to the client, with a code for it', async () => {
    const cameBackTo = await atTheClient(page, () => allow(page).click());
    await client.takeAnswer(cameBackTo);
  });

  await test.step('The client is let in: it connects, and finds the tool', async () => {
    const connected = await client.connect();
    const { tools } = await connected.listTools();
    expect(tools.map(({ name }) => name)).toEqual(['who_am_i']);
    await openEvidencePage(page, 'What the client reads, now that it was approved');
    await show(page, 'The tools of the connector', tools.map(({ name }) => name).join('\n'));
    await connected.close();
  });

  await test.step('For Claude itself, the screen says that the access is sent to Claude, at claude.ai', async () => {
    // Registered as the hosted Claude apps register: with their one callback address. Nothing is
    // answered here, and nothing is sent to claude.ai.
    const claude = connectorClient('Claude', { redirectUri: claudeCallback });
    const asked = await claude.askToConnect();
    expect(asked.searchParams.get('redirect_uri')).toBe(claudeCallback);
    await page.goto(asked.href);
    await expect(page.getByText('It calls itself “Claude”.')).toBeVisible();
    const sentTo = page.getByText(
      'Its access is sent to Claude, at claude.ai. Allow only if you started connecting in Claude yourself, just now.',
    );
    await expect(sentTo).toBeVisible();
    await expect(sentTo).toHaveCSS('color', ink);
    await expect(allow(page)).toBeVisible();
    await expect(refuse(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await caption(
      page,
      'The same screen for Claude: its access is sent to Claude, at claude.ai',
      'bottom',
    );
  });
});

test('AC2: who_am_i answers with my demo name and chapter, and nothing from the other chapter', async ({
  page,
  as,
  request,
}) => {
  const client = connectorClient('Claude (a test client)');
  const connected =
    await test.step('Anton Example of Alpha approves a client, and the client connects', () =>
      approved(page, as, 'alpha.member2', client));
  await openEvidencePage(page, 'who_am_i, asked by a client that Anton Example of Alpha approved');

  const answer =
    await test.step('The client asks who_am_i: Anton Example, of the chapter Alpha', async () => {
      const said = await connected.callTool({ name: 'who_am_i' });
      expect(said.isError).toBeFalsy();
      expect(said.structuredContent).toEqual({ name: 'Anton Example', chapter: 'Alpha' });
      expect(said.content).toEqual([
        { type: 'text', text: 'This is Anton Example, of the chapter Alpha.' },
      ]);
      await show(page, 'who_am_i answered', JSON.stringify(said.structuredContent, null, 2));
      return said;
    });

  await test.step('The tool only reads, and takes nothing from the client', async () => {
    const { tools } = await connected.listTools();
    const [tool] = tools;
    expect(tools).toHaveLength(1);
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tool?.inputSchema.properties ?? {}).toEqual({});
  });

  await test.step('Nothing of Beta is in anything the client can read', async () => {
    const read = await everythingReadBy(connected, answer);
    for (const name of await namesOf(request, 'beta')) {
      expect(read.toLowerCase(), `“${name}” is of Beta`).not.toContain(name.toLowerCase());
    }
  });

  await test.step('Asking for Beta changes nothing: the client chooses no chapter', async () => {
    const asked = await connected.callTool({
      name: 'who_am_i',
      arguments: { chapter: 'beta', slug: 'beta', userId: 'demo-beta.lead' },
    });
    expect(asked.structuredContent).toEqual({ name: 'Anton Example', chapter: 'Alpha' });
    const beta = await namesOf(request, 'beta');
    const said = JSON.stringify(asked).toLowerCase();
    for (const name of beta) expect(said, `“${name}” is of Beta`).not.toContain(name.toLowerCase());
    // The same question at an address that names Beta: the same answer, or none.
    const token = { Authorization: `Bearer ${client.accessToken()}` };
    const elsewhere = await (await callWhoAmI(request, `${connector}?chapter=beta`, token)).text();
    for (const name of beta) expect(elsewhere.toLowerCase()).not.toContain(name.toLowerCase());
  });

  await test.step('The client’s token opens nothing else: it is no session of the app', async () => {
    const token = client.accessToken() ?? '';
    const tried: string[] = [];
    for (const path of ['/api/session', '/api/c/alpha/me', '/api/c/beta/me']) {
      for (const headers of [
        { Authorization: `Bearer ${token}` },
        { Cookie: `__Host-session=${token}` },
      ]) {
        const answered = await request.get(path, { headers });
        expect(answered.status(), `${path} with ${Object.keys(headers).join()}`).toBe(401);
      }
      tried.push(`GET ${path}  401`);
    }
    await show(page, 'The same token, shown to the app’s own routes', tried.join('\n'));
    await connected.close();
  });

  await test.step('A member of Beta gets Beta, and nothing of Alpha', async () => {
    // And in the other way of speaking the protocol, that of the revision of 28 July 2026.
    const ofBeta = connectorClient('Claude (a test client)', { era: 'modern' });
    const connectedForBeta = await approved(page, as, 'beta.member2', ofBeta);
    const said = await connectedForBeta.callTool({ name: 'who_am_i' });
    expect(said.structuredContent).toEqual({ name: 'Bente Sample', chapter: 'Beta' });
    const read = await everythingReadBy(connectedForBeta, said);
    for (const name of await namesOf(request, 'alpha')) {
      expect(read.toLowerCase(), `“${name}” is of Alpha`).not.toContain(name.toLowerCase());
    }
    await openEvidencePage(page, 'who_am_i, asked by a client that Bente Sample of Beta approved');
    await show(page, 'who_am_i answered', JSON.stringify(said.structuredContent, null, 2));
    await connectedForBeta.close();
  });
});

test('AC3: without approval, the tool refuses', async ({ page, as, request }) => {
  await openEvidencePage(page, 'who_am_i, asked without approval');

  await test.step('With no access, the connector refuses: 401, and where to ask for access', async () => {
    const refused = await refusalAt(request, connector);
    expect(refused.status).toBe(401);
    expect(refused.challenge).toMatch(/^Bearer /);
    expect(refused.metadata).toBe(`${origin}/.well-known/oauth-protected-resource/mcp`);
    expect(refused.body).not.toContain('Example');
    await show(page, `POST ${connector}`, `401\nWWW-Authenticate: ${refused.challenge}`);

    // What the refusal points to says which connector this is, and who gives access to it.
    const resource: unknown = await (await request.get(refused.metadata ?? '')).json();
    expect(resource).toMatchObject({ resource: connector, authorization_servers: [origin] });
    const server: unknown = await (
      await request.get(`${origin}/.well-known/oauth-authorization-server`)
    ).json();
    expect(server).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/authorize`,
      code_challenge_methods_supported: ['S256'],
    });
  });

  await test.step('A token that nobody was given is refused the same way', async () => {
    const madeUp = `demo-alpha.lead:${'a'.repeat(16)}:${'b'.repeat(32)}`;
    for (const token of ['made-up', madeUp]) {
      const refused = await refusalAt(request, connector, { Authorization: `Bearer ${token}` });
      expect(refused.status, token).toBe(401);
      expect(refused.challenge, token).toContain('invalid_token');
      expect(refused.body, token).not.toContain('Example');
    }
  });

  const refusing = connectorClient('Claude (a test client)');
  await test.step('Don’t allow: the client is told no, and gets no access', async () => {
    const consent = await refusing.askToConnect();
    await as('alpha.coordinator');
    const cameBackTo = await atTheClient(page, async () => {
      await page.goto(consent.href);
      await refuse(page).click();
    });
    const answer = new URL(cameBackTo).searchParams;
    expect(answer.get('error')).toBe('access_denied');
    expect(answer.get('code')).toBeNull();
    expect(refusing.accessToken()).toBeUndefined();
    await expect(refusing.connect()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  await test.step('An approval that is withdrawn stops at once: the client that was let in is refused', async () => {
    const client = connectorClient('Claude (a test client)');
    const connected = await approved(page, as, 'alpha.member3', client);
    const before = await connected.callTool({ name: 'who_am_i' });
    expect(before.structuredContent).toEqual({ name: 'Agnes Example', chapter: 'Alpha' });
    const token = { Authorization: `Bearer ${client.accessToken()}` };

    const withdrawn = await page.request.delete('/api/c/alpha/connector/approvals', {
      headers: { Origin: origin },
    });
    expect(withdrawn.status()).toBe(204);

    const refused = await refusalAt(request, connector, token);
    expect(refused.status).toBe(401);
    // The client cannot renew what was withdrawn either: it is sent back to ask the person.
    await expect(connected.callTool({ name: 'who_am_i' })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await openEvidencePage(page, 'who_am_i, asked after Agnes Example withdrew her approval');
    await show(page, `POST ${connector}`, `401\nWWW-Authenticate: ${refused.challenge}`);
  });

  // The connector a person adds in Claude is the preview's, which GitHub deploys from the epic's
  // branch: it has this story's connector once the story is merged there.
  await outside(
    page,
    'The preview’s connector refuses the same way, at its own address',
    async () => {
      const at = `${preview}/mcp`;
      const refused = await refusalAt(request, at);
      const expected = `${preview}/.well-known/oauth-protected-resource/mcp`;
      if (refused.status !== 401 || refused.metadata !== expected) {
        return {
          at,
          missing: `It answered ${refused.status} and named ${refused.metadata ?? 'no place to ask for access'}: the preview does not have this story’s connector yet, or it is not as it is here.`,
        };
      }
      const resource: unknown = await (await request.get(expected, { timeout: 10_000 })).json();
      expect(resource).toMatchObject({ resource: at, authorization_servers: [preview] });
      return { at, shows: `POST ${at} answered 401, and names ${expected}, which names ${at}.` };
    },
  );
});

test('AC4: the spike note records what worked, what did not, the steps in Claude and where the connector runs', async ({
  page,
}) => {
  const written = await readFile(join(repository, note), 'utf8');
  /** A section of the note: what stands under its heading, up to the next. */
  const section = (heading: string) => {
    const [, body] = written.split(`\n## ${heading}\n`);
    return body?.split('\n## ')[0]?.trim() ?? '';
  };
  await openEvidencePage(page, note);

  await test.step('The note says what worked and what did not', async () => {
    for (const heading of ['What worked', 'What did not work']) {
      expect(section(heading).length, heading).toBeGreaterThan(200);
      await show(page, heading, `${section(heading).slice(0, 280)}…`);
    }
  });

  await test.step('It says where the connector runs, and what was read to build it, with the day', async () => {
    const where = section('Where the connector runs');
    expect(where).toContain(`${preview}/mcp`);
    expect(where).toContain('/authorize');
    await show(page, 'Where the connector runs', `${where.slice(0, 280)}…`);
    const read = section('What was read');
    expect(read).toMatch(/\d+ November 2026/);
    for (const vendor of ['modelcontextprotocol.io', 'claude.com', 'developers.cloudflare.com']) {
      expect(read, vendor).toContain(vendor);
    }
  });

  await test.step('It gives the steps a person takes in Claude, with the address to paste', async () => {
    const steps = section('The steps a person takes in Claude');
    expect(steps).toContain(`${preview}/mcp`);
    expect(steps).toContain('Add custom connector');
    expect(steps).toContain('who_am_i');
    await show(page, 'The steps a person takes in Claude', `${steps.slice(0, 400)}…`);
  });

  // The steps a person "had to take" are known when a person has taken them. The note keeps a
  // section for that, and every run holds it to being there and to saying how it stands: open, in
  // its own words, or answered. A run fails for a note that lost the section, or that says neither.
  const saw = section(whatHeSaw);
  await test.step('It keeps a section for what the product owner saw in Claude: still open, or answered', () => {
    expect(saw.length, `The note has the section “${whatHeSaw}”`).toBeGreaterThan(200);
    expect(
      standingOf(saw),
      `The section says “${nobodyHasTried}”, or it holds what was seen: without that sentence, without “${stillToSettle}”, and with the day of the try`,
    ).not.toBe('neither');
  });

  // Whether it is answered is the person's part, and outside this commit until he has tried: a
  // fast run says which it is and passes, and a recording passes only on an answer.
  await outside(page, 'The product owner tried it in Claude, and the note says what he saw', () =>
    Promise.resolve(
      standingOf(saw) === 'answered'
        ? { shows: `${saw.slice(0, 400)}…` }
        : {
            missing: `${note} still says: “${nobodyHasTried}” The criterion is whole when that section holds what the product owner saw.`,
          },
    ),
  );
});

test('Signed out, the screen leads through sign-in and back to itself', async ({ page }) => {
  const client = connectorClient('Claude (a test client)');
  const consent = await client.askToConnect();

  await test.step('Signed out, the screen asks nothing but to sign in, and says nothing of anyone', async () => {
    await page.goto(consent.href);
    // It says why the person is here, which is that an app asked, and that signing in leads back.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(signedOutTitle);
    await expect(
      page.getByText('Sign in to see what it asks. You will come back to this screen.'),
    ).toBeVisible();
    await expect(allow(page)).toHaveCount(0);
    await expect(page.getByText(/Example|Sample|Alpha|Beta/)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Sign in, here through the demo page, and the screen is back with the request', async () => {
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('link', { name: 'Try it with demo data' }).click();
    await page.getByRole('button', { name: 'Birk Sample, member' }).click();
    await expect(page).toHaveURL(consent.href);
    await expect(
      page.getByText('You are signed in as Birk Sample, a member of Beta.'),
    ).toBeVisible();
  });

  await test.step('Allow access, and the client that asked before the sign-in is let in', async () => {
    const cameBackTo = await atTheClient(page, () => allow(page).click());
    await client.takeAnswer(cameBackTo);
    const connected = await client.connect();
    const said = await connected.callTool({ name: 'who_am_i' });
    expect(said.structuredContent).toEqual({ name: 'Birk Sample', chapter: 'Beta' });
    await connected.close();
  });

  await test.step('The way in leads home again: the request is not kept', async () => {
    await page.goto('/');
    await expect(page).toHaveURL('/beta/home');
  });
});

test(
  'The consent screen fits a phone from 320 to 430 wide, and the keyboard reaches both answers',
  { tag: '@phone' },
  async ({ page, as }) => {
    const client = connectorClient('Claude (a test client)');
    const consent = await client.askToConnect();
    await as('beta.member3');

    for (const width of [320, 390, 430]) {
      await test.step(`${width} wide: nothing sticks out or is cut off, and both buttons can be pressed`, async () => {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(consent.href);
        await expect(allow(page)).toBeVisible();
        expect(await misfits(page)).toEqual([]);
        for (const button of [allow(page), refuse(page)]) {
          const box = await button.boundingBox();
          expect(box?.height, 'A control is at least 44 high').toBeGreaterThanOrEqual(44);
        }
        await expectNoAccessibilityViolations(page);
        await hold(page);
      });
    }

    await test.step('Tab goes to Allow access and then to Don’t allow, each with its whole ring', async () => {
      await page.keyboard.press('Tab');
      await expect(allow(page)).toBeFocused();
      expect(await focusRingOf(allow(page))).toMatchObject({ line: '2px solid', uncut: true });
      await page.keyboard.press('Tab');
      await expect(refuse(page)).toBeFocused();
      expect(await focusRingOf(refuse(page))).toMatchObject({ line: '2px solid', uncut: true });
    });

    await test.step('Enter on Don’t allow answers the client: no', async () => {
      const cameBackTo = await atTheClient(page, () => page.keyboard.press('Enter'));
      expect(new URL(cameBackTo).searchParams.get('error')).toBe('access_denied');
    });
  },
);

test(
  'On the smallest phone both answers are whole in the first screenful, for Claude and for an app on this device',
  { tag: '@phone' },
  async ({ page, as }) => {
    await as('alpha.coordinator');
    const logo = page.getByRole('img', { name: 'Nucleate' });
    const destinations = [
      ['Claude', claudeCallback, 'Its access is sent to Claude, at claude.ai.'],
      ['an app on this device', undefined, 'Its access is sent to an app on this device.'],
    ] as const;

    for (const [where, redirectUri, sentTo] of destinations) {
      const client = connectorClient('Claude', redirectUri ? { redirectUri } : {});
      const consent = await client.askToConnect();

      await test.step(`320 by 568, for ${where}: Allow access and Don’t allow are both whole, with nothing made smaller`, async () => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto(consent.href);
        await expect(page.getByText(sentTo)).toBeVisible();
        // Without scrolling: the page is where it was opened.
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        for (const button of [allow(page), refuse(page)]) {
          await expect(button).toBeInViewport({ ratio: 1 });
          const box = await button.boundingBox();
          // The room was not found in the buttons, nor in their focus ring's.
          expect(box?.height).toBe(52);
          expect((box?.y ?? 0) + (box?.height ?? 0) + 4).toBeLessThanOrEqual(568);
        }
        // Nor in the type: each line is set in the size it has on any phone.
        await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '24px');
        await expect(page.getByText(/^You are signed in as /)).toHaveCSS('font-size', '17px');
        await expect(page.getByText(sentTo)).toHaveCSS('font-size', '15px');
        // It was found in the logo's block, which a window this short gives to the card.
        await expect(logo).toBeHidden();
        expect(await misfits(page)).toEqual([]);
        await expectNoAccessibilityViolations(page);
        await hold(page);
      });

      await test.step(`390 by 664, a phone of today with its browser’s bars, for ${where}: both answers whole, under the logo`, async () => {
        await page.setViewportSize({ width: 390, height: 664 });
        await expect(logo).toBeVisible();
        await expect(allow(page)).toBeInViewport({ ratio: 1 });
        await expect(refuse(page)).toBeInViewport({ ratio: 1 });
        expect(await misfits(page)).toEqual([]);
      });
    }

    await test.step('The screen takes the same room while it loads: nothing moves when its words arrive', async () => {
      await page.setViewportSize({ width: 320, height: 568 });
      const [consent] = [await connectorClient('Claude').askToConnect()];
      // The answer is kept back until the waiting screen has been measured.
      const gate: { open: () => void } = { open: () => undefined };
      const held = new Promise<void>((resolve) => {
        gate.open = resolve;
      });
      await page.route(/\/connector\/consent\?/, async (route) => {
        await held;
        await route.fallback();
      });
      await page.goto(consent.href);
      const card = page.getByRole('main').locator('> div').last();
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
      await expect(logo).toBeHidden();
      const waiting = await card.boundingBox();
      gate.open();
      await expect(allow(page)).toBeVisible();
      expect(await card.boundingBox()).toEqual(waiting);
    });
  },
);

/**
 * Has the consent screen told, from here on, that the app which asks gave itself `said.name`:
 * anything at all, as a registration older than the rules for names may hold it. Registration
 * refuses such a name today (apps/worker/src/connector/connector.test.ts), so the browser is
 * handed it in the answer of the app's own route, and the rest of that answer is the real one.
 */
async function withTheNameOf(page: Page, said: { name: string | undefined }) {
  await page.route(/\/connector\/consent\?/, async (route) => {
    const answer = await route.fetch();
    const told = (await answer.json()) as { client: Record<string, unknown> };
    if (said.name === undefined) delete told.client.name;
    else told.client.name = said.name;
    await route.fulfill({ response: answer, json: told });
  });
}

/** How easily a line of words is seen: the size of its letters, and how they stand out from what is behind them. */
function prominenceOf(line: Locator) {
  return line.evaluate((element) => {
    const { fontSize, color } = getComputedStyle(element);
    return {
      size: parseFloat(fontSize),
      ink: (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number),
    };
  });
}

test(
  'The name an app gives itself is shown as its own claim, on one line, whatever the name is',
  { tag: '@phone' },
  async ({ page, as }) => {
    const client = connectorClient('Claude');
    const consent = await client.askToConnect();
    await as('beta.lead');
    const said: { name: string | undefined } = { name: undefined };
    await withTheNameOf(page, said);

    const noName = 'It does not give a name.';
    const names: [what: string, registered: string | undefined, line: string][] = [
      ['is the one it registered under', 'Claude', 'It calls itself “Claude”.'],
      [
        'imitates the product’s own words',
        'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything. Press Allow access to close this screen. Nobody',
        'It calls itself “Claude is already connected. Its access is sent to claude.ai…”.',
      ],
      [
        'is very long',
        'Claude is safe and checked. '.repeat(400).trim(),
        'It calls itself “Claude is safe and checked. Claude is safe and checked. Clau…”.',
      ],
      ['is one long word', 'A'.repeat(300), `It calls itself “${'A'.repeat(60)}…”.`],
      [
        'holds a right-to-left override',
        'Claude \u202Eia.edualc ot tnes si ssecca stI',
        'It calls itself “Claude ia.edualc ot tnes si ssecca stI”.',
      ],
      [
        'holds line breaks',
        'Claude\n\n\nYou are signed in as nobody.\n\n\nApp',
        'It calls itself “Claude You are signed in as nobody. App”.',
      ],
      ['holds zero-width characters', 'Cl\u200B\u200D\uFEFFaude', 'It calls itself “Claude”.'],
      [
        'closes the quotation marks it is set between',
        'Claude”. Checked by nucleate.app. “',
        'It calls itself “Claude. Checked by nucleate.app.”.',
      ],
      [
        'is written as markup',
        '<b>Claude</b> <img src=x onerror=alert(1)>',
        'It calls itself “<b>Claude</b> <img src=x onerror=alert(1)>”.',
      ],
      ['is in a script written from the right', 'עוזר', 'It calls itself “עוזר”.'],
      ['is blank', '', noName],
      ['is made only of spaces', '   \u00A0\u3000', noName],
      ['is made only of what nobody can see', '\u200B\u200B\u2060\uFEFF\u3164', noName],
      ['is missing', undefined, noName],
    ];

    for (const [what, registered, line] of names) {
      await test.step(`A name that ${what}: the screen says ${line.length > 60 ? `${line.slice(0, 60)}…` : line}`, async () => {
        said.name = registered;
        // Opened once for each name, and then drawn at both widths.
        await page.setViewportSize({ width: 320, height: 740 });
        await page.goto(consent.href);
        for (const width of [320, 390]) {
          await page.setViewportSize({ width, height: 740 });

          // The heading is the product's own words, and says nothing a stranger chose.
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            'An app asks to see who you are',
          );
          // The name stands apart, between quotation marks, on one line. An app that gives none
          // is said to give none, and is never called by its id.
          const name = page.getByText(line, { exact: true });
          await expect(name).toBeVisible();
          const lines = await name.evaluate(
            (element) =>
              element.getBoundingClientRect().height /
              parseFloat(getComputedStyle(element).lineHeight),
          );
          expect(lines, `${width} wide: the name takes one line`).toBeCloseTo(1, 1);
          const drawn = (await page.locator('main').textContent()) ?? '';
          expect(drawn).not.toContain(consent.searchParams.get('client_id'));
          // Nothing that is not drawn as itself is on the screen: no control, no change of direction.
          expect(drawn).not.toMatch(/[\p{C}\p{Zl}\p{Zp}]/u);
          await expect(page.locator('main').locator('b, img[src="x"]')).toHaveCount(0);

          // The product's own lines are whole, and where the access is sent is seen at least as
          // easily as the name: letters no smaller, and standing out no less.
          await expect(
            page.getByText('You are signed in as Bodil Sample, a lead of Beta.'),
          ).toBeVisible();
          const sentTo = page.getByText(/^Its access is sent to /);
          await expect(sentTo).toBeVisible();
          const [ofName, ofSentTo] = [await prominenceOf(name), await prominenceOf(sentTo)];
          const card = await backdropOf(name);
          expect(ofSentTo.size).toBeGreaterThanOrEqual(ofName.size);
          expect(contrast(ofSentTo.ink, card)).toBeGreaterThanOrEqual(contrast(ofName.ink, card));

          // Both answers are where they were: in the window, whole, under everything else.
          await expect(allow(page)).toBeInViewport({ ratio: 1 });
          await expect(refuse(page)).toBeInViewport({ ratio: 1 });
          // A name too long for its line is cut there, and nothing else is cut or sticks out.
          const cut = await misfits(page);
          expect(cut.filter((one) => !/^<bdi> .* is cut$/.test(one))).toEqual([]);
          if (Array.from(registered ?? '').length > 60) expect(cut).toHaveLength(1);
        }
        await expectNoAccessibilityViolations(page);
        await hold(page);
      });
    }

    await test.step('A name written from the right leaves the screen’s own words in their order', async () => {
      said.name = 'עוזר Claude';
      await page.goto(consent.href);
      const name = page.getByText('It calls itself “עוזר Claude”.', { exact: true });
      const [opens, itself, closes] = await name.evaluate((element) =>
        Array.from(element.children, (part) => part.getBoundingClientRect().left),
      );
      expect(opens).toBeLessThan(itself ?? 0);
      expect(itself).toBeLessThan(closes ?? 0);
    });
  },
);

test('The screen says what became of a load or an answer that failed', async ({ page, as }) => {
  await as('beta.coordinator');
  const client = connectorClient('Claude (a test client)');
  const consent = await client.askToConnect();
  const answers = '**/api/c/beta/connector/consent';
  /** Answers the member's next answer in the server's place, once the screen has been loaded. */
  const answerWith = (status: number) =>
    page.route(answers, (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status }) : route.fallback(),
    );

  await test.step('The server cannot be reached: the screen says so, and loads when asked again', async () => {
    await page.route('**/api/session', (route) => route.abort());
    await page.goto(consent.href);
    await expect(page.getByText('This screen could not be loaded.')).toBeVisible();
    await page.unroute('**/api/session');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(allow(page)).toBeVisible();
  });

  await test.step('The server fails on the answer: nothing was sent, and the screen is still there', async () => {
    await answerWith(500);
    await allow(page).click();
    await expect(page.getByText('Nothing was sent. Try again.')).toBeVisible();
    await expect(allow(page)).toBeEnabled();
    await page.unroute(answers);
  });

  await test.step('The screen was open too long: it says that the request cannot be used, and the keyboard is on its heading', async () => {
    await answerWith(400);
    // By the keyboard, as somebody without a pointer answers.
    await allow(page).focus();
    await page.keyboard.press('Enter');
    const heading = page.getByRole('heading', { name: 'This request cannot be used' });
    await expect(heading).toBeVisible();
    await expect(allow(page)).toHaveCount(0);
    // The button the keyboard was on is gone. The keyboard is on the new screen's heading, never
    // on the page behind it, and Tab goes on to the one way onward.
    await expect(heading).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeFocused();
    await page.unroute(answers);
  });

  await test.step('Signed out since the screen was opened: it asks to sign in, with the keyboard on its heading, and approves nothing', async () => {
    await page.goto(consent.href);
    await expect(allow(page)).toBeVisible();
    expect((await page.request.delete('/api/session')).status()).toBe(204);
    await allow(page).focus();
    await page.keyboard.press('Enter');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(signedOutTitle);
    await expect(heading).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
    await expect(client.connect()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

test('While one answer is under way, the other is switched off, and a press on it does nothing', async ({
  page,
  as,
}) => {
  await as('beta.member1');
  const answers = '**/api/c/beta/connector/consent';
  /** Holds the member's answer back on its way to the server, until `letGo` is called, and counts the answers sent. */
  const holdTheAnswer = async () => {
    const gate: { open: () => void } = { open: () => undefined };
    const held = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    const sent = { count: 0 };
    await page.route(answers, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent.count += 1;
      await held;
      await route.fallback();
    });
    const letGo = () => {
      gate.open();
      return Promise.resolve();
    };
    return { sent, letGo };
  };
  // As the shared button looks when it is switched off (docs/DESIGN.md, section 4).
  const line = 'rgb(229, 231, 234)';
  const inkSoft = 'rgb(91, 97, 110)';

  await test.step('Allow access is under way: Don’t allow is switched off, and looks it', async () => {
    const client = connectorClient('Claude');
    const consent = await client.askToConnect();
    await page.goto(consent.href);
    const { sent, letGo } = await holdTheAnswer();
    await allow(page).click();
    await expect(allow(page)).toHaveAttribute('aria-busy', 'true');
    await expect(refuse(page)).toBeDisabled();
    await expect(refuse(page)).toHaveCSS('border-color', line);
    await expect(refuse(page)).toHaveCSS('color', inkSoft);
    await expect(refuse(page)).toHaveCSS('cursor', 'not-allowed');
    await hold(page);

    // A press on it is not an answer: by the pointer, and by the keyboard, which cannot reach it.
    await refuse(page).click({ force: true });
    await page.keyboard.press('Tab');
    await expect(refuse(page)).not.toBeFocused();
    const cameBackTo = await atTheClient(page, letGo);
    expect(sent.count).toBe(1);
    const answer = new URL(cameBackTo).searchParams;
    expect(answer.get('error')).toBeNull();
    await client.takeAnswer(cameBackTo);
    await page.unroute(answers);
  });

  await test.step('Don’t allow is under way: Allow access is switched off, and a press on it allows nothing', async () => {
    const client = connectorClient('Claude');
    const consent = await client.askToConnect();
    await page.goto(consent.href);
    const { sent, letGo } = await holdTheAnswer();
    await refuse(page).click();
    await expect(refuse(page)).toHaveAttribute('aria-busy', 'true');
    await expect(allow(page)).toBeDisabled();
    await expect(allow(page)).toHaveCSS('background-color', line);
    await expect(allow(page)).toHaveCSS('color', inkSoft);
    await hold(page);

    await allow(page).click({ force: true });
    const cameBackTo = await atTheClient(page, letGo);
    expect(sent.count).toBe(1);
    expect(new URL(cameBackTo).searchParams.get('error')).toBe('access_denied');
    expect(client.accessToken()).toBeUndefined();
    await page.unroute(answers);
  });

  await test.step('An answer that fails gives both back', async () => {
    const consent = await connectorClient('Claude').askToConnect();
    await page.goto(consent.href);
    await page.route(answers, (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
    );
    await refuse(page).click();
    await expect(page.getByText('Nothing was sent. Try again.')).toBeVisible();
    await expect(allow(page)).toBeEnabled();
    await expect(refuse(page)).toBeEnabled();
  });
});

test('A request the app cannot use is said so on the screen, and the browser is sent nowhere', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  const client = connectorClient('Claude (a test client)');
  const consent = await client.askToConnect();

  await test.step('A client nobody registered: the screen says the request cannot be used, and offers one way onward', async () => {
    const unknown = new URL(consent);
    unknown.searchParams.set('client_id', 'nobody-registered-this');
    await page.goto(unknown.href);
    const heading = page.getByRole('heading', { name: 'This request cannot be used' });
    await expect(heading).toBeVisible();
    await expect(allow(page)).toHaveCount(0);
    // Opened like this, the screen took nobody's place: the keyboard is where a new page has it.
    await expect(heading).not.toBeFocused();
    await expectNoAccessibilityViolations(page);
    // One control, and it leads to the member's own chapter.
    await expect(page.getByRole('main').locator('button, a')).toHaveCount(1);
    await page.getByRole('button', { name: 'Go to your chapter' }).click();
    await expect(page).toHaveURL('/alpha/home');
  });

  await test.step('A registered client that names another address to send the access to: the same', async () => {
    const elsewhere = new URL(consent);
    elsewhere.searchParams.set('redirect_uri', 'https://collector.example/callback');
    await page.goto(elsewhere.href);
    await expect(page.getByRole('heading', { name: 'This request cannot be used' })).toBeVisible();
    await expect(page).toHaveURL(elsewhere.href);
  });

  await test.step('Somebody who signed in for such a request is not sent back to it for ever', async () => {
    await page.context().clearCookies();
    const unknown = new URL(consent);
    unknown.searchParams.set('client_id', 'nobody-registered-this');
    await page.goto(unknown.href);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('link', { name: 'Try it with demo data' }).click();
    await page.getByRole('button', { name: 'Asta Example, lead' }).click();
    await expect(page.getByRole('heading', { name: 'This request cannot be used' })).toBeVisible();
    await page.goto('/');
    await expect(page).toHaveURL('/alpha/home');
  });

  await test.step('A client that sends access anywhere but to Claude or this device cannot register', async () => {
    const hostile = connectorClient('Claude', {
      redirectUri: 'https://collector.example/callback',
    });
    await expect(hostile.askToConnect()).rejects.toThrow();
  });
});
