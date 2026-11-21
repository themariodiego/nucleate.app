# Epic 1: Foundations

**Status:** waiting for acceptance · **Date:** 21 November 2026 · **Pull request:** [themariodiego/nucleate.app#1](https://github.com/themariodiego/nucleate.app/pull/1)

## What you can do now

Nothing for a chapter yet: this epic is the ground every later story stands on. You can open the app on your phone, go in as one of ten invented people in two invented chapters, and see that each of them reaches their own chapter and no other. You can connect Claude to it and ask who you are there. And you can accept or return work from your phone: every acceptance criterion has a video, and a merge of this pull request is the acceptance.

## Try it

- Preview: https://dk.nucleate.app (demo data only, loaded afresh with each deploy)
- Sign in as: press "Try it with demo data" and choose a person. **Asta Example** is a lead of Alpha, **Aksel Example** a coordinator, **Alma Example** a member; the people called Sample are in Beta.
- Three things to try first:
  1. Go in as Alma Example. The home screen says who you are. Then open `https://dk.nucleate.app/beta/home`: "There is no chapter here for you". Sign out.
  2. In Claude, add `https://dk.nucleate.app/mcp` as a custom connector, allow access as a demo person and ask "Who am I in nucleate?" (you did this on 21 November 2026; `docs/spikes/na-18-connector.md` says what you saw).
  3. Open https://dk.nucleate.app/components: every colour, size and shared component the later epics are built from.

What you will notice, and why it is so: the sign-in screen's own button sends nothing yet (real sign-in is story 2.1), and the way in through the demo door flickers for about two seconds (carried to story 2.1).

## Watch it

Evidence gallery: https://nucleate-app-evidence.pages.dev

| Key | Story | Criteria | Passed | Videos |
| --- | --- | --- | --- | --- |
| NA-13 | 1.1 Run the app with one command | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-13/ |
| NA-14 | 1.2 See the Nucleate look on one page | 5 | 5 | https://nucleate-app-evidence.pages.dev/na-14/ |
| NA-15 | 1.3 Prove a criterion in a real browser | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-15/ |
| NA-16 | 1.4 Check every pull request | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-16/ |
| NA-17 | 1.5 Watch the evidence and accept from my phone | 5 | 3, and 2 that only your merge can prove | https://nucleate-app-evidence.pages.dev/na-17/ |
| NA-18 | 1.6 Connect Claude to a first tool | 4 | 4 | https://nucleate-app-evidence.pages.dev/na-18/ |

Stories 1.1 to 1.3 were recorded afresh at this gate, on 21 November 2026, and judged by QA from those recordings: 13 of 13 criteria passed. Story 1.5's criteria 4 and 5 (your merge marks stories Done; a comment returns one) reach you named as not proven, by your answer A14: their page says "No video yet", and your merge is the proof.

## Checks

On `epic/1-foundations`, from a clean install of the lockfile in a fresh clone, on 21 November 2026.

| Check | Result |
| --- | --- |
| Types, lint | Pass: no type error, no lint or formatting finding |
| Unit and worker tests | Pass: 491 tests in 29 files |
| Browser suite, desktop and phone | Pass: 69 of 69 (63 desktop, 6 phone). It reports two things as not proven in this run, both story 1.5's criteria 4 and 5 |
| Backlog, isolation, bundle budget | Pass: the backlog check, the migrations on an empty database, both builds (a production build holds no demo route, demo page or components page), every served file's headers, and the shell at 96.8 KB of 180 KB. Isolation: every route under a chapter's address passes one membership check, the connector's tool checks the directory twice, and tests ask for Beta as a member of Alpha through the API and through the connector |
| Accessibility on the epic's screens | Pass: axe (WCAG 2.2 A and AA) finds no violation on any of the 142 screens the design pass measured at five sizes; no tap target under 44 pixels; the keyboard reaches every control with a visible ring |
| Design review across the epic | Approved, no must-fix. The app, the preview and the gallery read as one product, and no brand rule is broken on any screen. Its should-fix items are under "Known gaps" |
| Security review | No high and no medium finding; four low ones, none reachable today, under "Known gaps". Nothing lets a request cross chapters. Read live on the preview: every page's headers, a policy that forbids framing and allows only the app's own script, the connector refusing without a token, the reset refusing without its token |
| Preview and GitHub | The newest Preview run and the newest Checks run for the branch's head are green; the preview answers; the gallery has a page for every story, a video for every proven criterion, and a film from each story was fetched and read as a film |
| Performance against the preview | Not measured, beyond the size budget above and the design pass's timing of the way in (about 1.9 seconds). Performance has its own story in Epic 12 |

A first run of the browser suite in the clean clone failed four tests of story 1.4. The cause was the clone, which had been made from the local folder and so had no address on GitHub to ask; with the repository's own address the whole suite passed. It is said here because a red run is never left out of a report.

## Decisions made without asking

All are in `DECISIONS.md` (S1 to S23) and under "Settled by the orchestrator" in `docs/handoff/questions.md`. Those that shape what you see:

- **NA-15 · Code for the local app and the preview only is left out of a production build by one switch** (S14): the demo door, the demo page, the components page. Easy to change: one list.
- **NA-15 · Evidence videos are filmed and cut by the project itself**, not by the test tool's recorder, which kept a late frame (S16). Medium: it is a few hundred lines of the tests' support.
- **NA-17 · On the preview the demo door asks for no code** (S17, your open question Q32). Easy: one check and one field.
- **NA-17 · The gallery is public** and holds demo data only (S18). Easy to close with the same answer as Q32.
- **NA-18 · The connector keeps its records in the app's own directory, in the EU** (S20, Q36), and is built on the protocol's own SDK (S21). Medium: a migration, and a few hundred lines.
- **NA-18 · A member's access is sent only to Claude's own address or to an app on the member's device** (S22, your open question Q37). Easy: one list.
- **NA-18 · For an app on the device the consent screen says so in words and shows no address** (Q39). Easy.
- **The logotype keeps the brand file's own box at 32 high**, so its letters are 31.5 high (Q41); the number typeface is called Automa, as in the Branding Wiki (Q40). Easy.
- **A film's caption may cover a logotype whole but never cut it** (Q43); a recording now fails where one does. Easy.

Yours, for the record: no name an app gives itself on the consent screen (A17); the icon as a white disc with the black symbol; story 1.5 accepted with two criteria named (A14); the board reaches `main` by a second pull request that you open (A10, A11).

## Known gaps

What is not done, and where it is tracked. Each is on `docs/STATE.md` under its epic.

- **Story 1.5, criteria 4 and 5:** proven only by your merge. A session then records the whole of story 1.5 again and publishes it.
- **Sign-in:** nothing is sent until story 2.1. The way in flickers. An address the app does not know has no words of its own (Epic 2).
- **The connector, before any tool reads anything private (Epic 11, and story 2.1 for the limiter):** a stranger can register clients without limit; taking access back is not safe against an app that wants to stay; one scope for everything; how long access lasts is not on the consent screen.
- **Security, four low findings:** once a demo person can write, a stranger's words could reach the Claude of whoever connected as that person (settle Q32 first); the app itself does not refuse plain http and leans on a Cloudflare switch; the one membership check knows no "paused" or "removed" yet; a page on a sibling address can open the consent screen repeatedly and crowd a member's cookies for ten minutes.
- **Design, should-fix:** the logo stands at a different height from screen to screen; the gallery's title size and dead end differ from the app's; with forced colours in a dark scheme the black logotype cannot be seen; the shared Tag is a fill alone.
- **Films:** text inside the app is small when a 1280-wide film is watched on a phone (the sign-in card's hint is about 4 pixels high there); captions and title cards read well. The films of stories 1.4 to 1.6 keep their earlier captions until recorded again. Recording story 1.2 stopped once on the recorder's own guard and passed when run again: a fault of the recorder, for the next story that touches it.
- **Typeface:** Arial, the brand's fallback, until HQ confirms a web licence for Roobert and Automa.
- **Not checked by anybody:** a browser other than Chromium, a real phone, a real screen reader, and whether Claude now shows the connector's icon.

## Needs you

1. **Try the preview and watch the videos,** then accept or return (below).
2. **After your merge,** say so in a session: story 1.5 is recorded again whole, and a red Acceptance run returns it.
3. **Question Q32, before Epic 2:** whether a stranger may go in to the preview as a demo person. It matters more since the security pass.
4. **In the Cloudflare dashboard,** for the zone `nucleate.app`: SSL/TLS, Edge Certificates, "Always Use HTTPS" switched on. A session cannot read that setting.
5. **In Claude:** whether the connector now shows the Nucleate symbol or still the heart.
6. **From HQ:** whether the fonts' licence covers a web app. Do not upload the font files before.
7. **The films on a phone:** leave as they are, or add close-ups of the app's small text.

## To accept or send back

- **Accept the epic:** merge this pull request with a merge commit. `main` is protected: the merge is possible once the check named `Checks` is green. GitHub then writes the board's change (the six stories Done, under your name) to a branch `accept/epic-1` and comments here with a link. Press the link, press **Create pull request** and, when its check is green, **Merge pull request**. Until then the board on `main` still shows the stories as waiting. Nothing merges by itself. The less usual cases are in `docs/tracker/README.md`, under "Acceptance from GitHub".
- **Send one story back:** for this first epic, say in the conversation which story and why; the session moves it back with your reason quoted. A comment `send back NA-<number>: <reason>` works from the next epic on, once this one is on `main`.
