# Walk-through before real members use the app

Story 12.10. Three people, one of each role, do this on the preview environment with demo sign-ins, on their own phone and on a computer, with nobody helping. Anything confusing, slow or wrong goes in through the app's own Feedback button, which is itself part of the test.

Allow 45 minutes each. Write down the time each part takes.

## Before you start

1. **Open the preview:** Go to `https://demo.nucleate.app/demo` on your phone and computer. The first time on a device, enter the preview door code (`DEMO_CODE`, shown in the Cloudflare dashboard under Worker `nucleate-app-preview` → Settings → Variables and Secrets; see `docs/PREVIEW.md`). Your device stays unlocked for a year.
2. **Pick your demo account in Chapter Alpha:**
   - **Lead:** Asta Example (`alpha.lead@nucleate.test`)
   - **Coordinator:** Aksel Example (`alpha.coordinator@nucleate.test`)
   - **New member:** Have the lead invite a fresh `@nucleate.test` address (for example `pilot.member@nucleate.test`) from **More → Invitations** so Step 1 tests the real invitation link. (You can also sign in directly as Alma Example, `alpha.member1@nucleate.test`, if skipping the invitation link.)
3. **Open the Demo inbox for emails:** No email leaves the preview. Every invitation link, sign-in link, and notification sent to an `@nucleate.test` address appears for 15 minutes at `https://demo.nucleate.app/demo/inbox` behind the same door code. Opening an invitation or sign-in link signs that browser in as the recipient (each link works once).
4. **Reset rule:** Do not deploy an epic branch while the pilot is running — each deploy resets Alpha and Beta and signs everyone out. Never type a real name or real email address anywhere on the preview.

## As a new member (phone first)

1. Open the invitation email and sign in. Nobody tells you what to do next.
2. Set up your profile.
3. Follow the onboarding checklist until it is finished.
4. Find a task you could do in half an hour. Claim it.
5. Start a 25-minute session on it. Lock your phone. Come back. End the session and say what you got done.
6. Submit the task with a link.
7. Find out how many XP you have and why.
8. Find the playbook for booking a venue.
9. Sign up for the next event and add it to your calendar.
10. Install the app on your home screen. Turn on flight mode and open it.
11. Open Growth. Rewrite one line of your record and export it.
12. Send feedback about one thing that annoyed you.

## As a coordinator (computer first)

1. Publish a task for your team from a template. Try to publish one without saying what done looks like.
2. Review the member's submitted task. Ask for changes on one, approve another.
3. Write a short playbook and publish it. Change it and compare the two versions.
4. Propose an event with a budget estimate.
5. Check your team roster on **Teams** (viewing onboarding progress is currently lead-only per Story 5.3 — see `Q153` — so ask a lead if needed and note via **Feedback** whether you want read-only onboarding visibility for your team).
6. Comment on a task and mention someone. Check they were notified.

## As a lead

1. Invite three people by pasting a list. Cancel one invitation.
2. Create a team and name its coordinator.
3. Approve the coordinator's event proposal and publish its draft; then add crew roles and create checklist tasks on an event you own (managing crew on someone else's proposed event is currently event-owner-only per Story 6.5 — see `Q154` — so either open an event you created or have the coordinator who proposed it add crew and checklist tasks).
4. Open chapter health. Say in one sentence how the chapter is doing. Is anything on the page unclear?
5. Add a partner, move it to Committed, set a renewal date and a next step.
6. Change the leaderboard setting and look at Rank as a member would.
7. Correct someone's XP with a reason. Find the correction in the audit history.
8. Try to open the other demo chapter by changing the address.
9. Handle the member's feedback: reply and mark it planned.
10. Connect Claude and ask it what you should pick up next.

## Four-device install checklist (Answer A28)

Run once across all four real devices during the pilot (automated tests prove installability in Chromium only):

| Device | Browser | How to install | Check after opening from its icon |
| --- | --- | --- | --- |
| Windows | Edge or Chrome | Address bar install icon (or **Your profile → Install app**) | Nucleate symbol icon; no browser bars; reopens where you left it; offline banner shows in flight mode |
| Mac | Chrome or Safari | Chrome address bar install icon, or Safari **File → Add to Dock** | Nucleate symbol icon; no browser bars; reopens where you left it; offline banner shows offline |
| Android | Chrome | **Install app** prompt or Chrome menu **Add to Home screen** | Nucleate symbol icon on home screen; no browser bars; reopens where you left it; opens tasks/playbooks in flight mode |
| iPhone | Safari | Share button → **Add to Home Screen** (steps shown in **Your profile → Install app**) | Nucleate symbol icon on home screen; no browser bars; reopens where you left it; opens tasks/playbooks in flight mode |

## Timing & findings log

Record timing and every friction point (each problem should also be filed via the app's **Feedback** button):

| Role | Expected | Actual | Problems or moments of hesitation | Fixed or board story |
| --- | --- | --- | --- | --- |
| New member (12 steps) | ≤ 45 min | | | |
| Coordinator (6 steps) | ≤ 45 min | | | |
| Lead (10 steps) | ≤ 45 min | | | |
| 4-device install check | ≤ 15 min | | | |

## Questions for all three, afterwards

- Was there a moment you did not know what to do? Where?
- Which screen felt best? Which felt worst?
- Did any wording make you stop and reread?
- Would you open this again tomorrow without being asked? Why, or why not?
- What is the one thing you would remove?

## Passing

- All three finish without help.
- No step takes more than twice as long as the team expected.
- Every problem found is fixed or on the board as a new story.
- The product owner has read the answers to the five questions.
