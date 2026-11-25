# Review: NA-22, story 2.4, set up my profile

Base `33a544f`, branch `story/na-22`. The builder stopped at the size cap after part 1 (the data, the store, the routes and the date helper); one branch, reviewed in two passes, the first while part 2 (the screens) was being built. From this story on the builder and the reviewers run on Opus, by override, until this account's Fable limit resets on 26 November 2026.

## First pass: part 1, as it stood at `10297c9`

The profile's rules in `packages/shared/src/profile.ts`, the one date helper in `packages/shared/src/dates.ts`, the profile stored per membership in each chapter's store (migration `apps/worker/migrations/chapter/0002_profiles.sql`; store methods `profileOf`, `saveProfile`, `keepPhoto`, `removePhoto`, `personFor`, `photoFor`; a change to `join`), and the routes in `apps/worker/src/api/profiles.ts`. About 575 handwritten lines. Read from git objects by a reviewer who did not see the build.

**Verdict: two must-fix; taken by the builder with part 2, not a formal return.**

Checked and holding: every new route sits behind `signedIn` and `inChapter`, and a store is opened only with the chapter id the directory confirmed. A profile kept per membership is the right reading of rule 1; member and photo ids are looked up only in that store. Somebody who left, was never a member, or has not said their name gets the same 404. Outside the owner's own answers (`/me`, the consent screen, `who_am_i`), an email reaches others only through `personFor` with `showEmail` set, and through the pending-invitations list to leads. The migration runs once, its `UPDATE` is idempotent and a no-op on a store with no members or only demo people. `join` changes only the stored name and email. The changed expectations in `api.test.ts`, `chapter-store.test.ts` and `operator.test.ts` follow the new shape and are not weaker. The test photos are byte patterns, not faces.

### What this part holds for each criterion

- AC1: the server accepts a name, a photo, a line, what one studies or works on, skills and skills to build; a name of spaces is refused; somebody who joins by invitation starts with an empty name, which is the signal the first-sign-in step reads; the photo route takes only a JPEG of at most 100 kB.
- AC2: a whole profile can be saved again; the time zone is checked with the platform, an unknown zone gets 400.
- AC3: another member of the chapter sees the name, photo, line, study or work, and skills; the email only after `showEmail` is set; a member with no name yet gets 404 for others; a replaced or removed photo gets 404; Beta reaches nothing of Alpha at either chapter's address, and Alpha's store is never reached.

### Must-fix

1. `docs/ARCHITECTURE.md:30` — "R2 for profile photos and exports" is untrue: photos are kept in the chapter's store (`:151` says so, section 1 does not).
2. `packages/shared/src/profile.ts:36` (with `docs/ARCHITECTURE.md:149` and `apps/worker/src/chapter/schema.ts:13-14`) — `profileSchema` needs a `timeZone` on every save, and `saveProfile` writes the whole profile each time. So the first save, the name step on the first sign-in, must write a zone, in practice the device's, stored as though the member chose it. That contradicts "The time zone is the member's own setting and is null until they choose; the web app starts from the device's". Right: the zone may be null on a save, which keeps null until the member picks one, with a test; or both sentences say the first save keeps the device's zone.

### Should-fix

- `chapter-store.ts:235-240` — `profileOf` reads `photos.jpeg` (up to 100 kB) on every `GET /me`, every `PUT /me` and every `personFor`; it needs the photo's id only. A People page (story 2.5) would read one blob per person.
- `profiles.test.ts:88-89` — `personSchema.parse` strips keys it does not know, so the `toEqual` would pass even if the server sent `timeZone`, `showEmail` or `role` to another member. Compare the raw JSON.
- `profiles.test.ts:83-97` — "only if I choose" is never tested in reverse (turning `showEmail` off hides the email again), and nothing shows that a body carrying `role`, `email` or `id` changes nothing.
- `profiles.ts:42` — "refused before it is read whole" rests on `bodyLimit`'s path for a body without `Content-Length`, which no test sends. A streamed body of 100,001 bytes: 413, `photo` still null; and whether it logs a 500 report on the way.
- `profile.ts:36`, `dates.ts:7-14` — any identifier `Intl` accepts is stored as sent (`europe/copenhagen`, `US/Pacific`, `+01:00`), with no length bound; the picker will not show it. `.max(64)` and the case-normalised `resolvedOptions().timeZone`.
- `schema.ts:44` — a photo "removed with its member" rests on `ON DELETE CASCADE` and foreign keys enforced in the store's SQLite; no test shows it.
- `chapter-store.ts:215` — `listMembers` returns whole rows, `email` and `showEmail` included; it is the obvious method for story 2.5's People page.
- `e2e/na-20.spec.ts`, `e2e/na-21.spec.ts` fail at `10297c9`, because Home reads "You are signed in as , a lead of Gamma." until part 2's name step exists: acceptable only as an intermediate commit. Every test of both must pass at the end of part 2.
- `docs/ARCHITECTURE.md:149` states as settled what question Q54 asks.

### Nits

`ARCHITECTURE.md:69` names the wrong test file for the profile routes; "about 3 MB" for 150 people holds at 20 kB a photo, while the server allows 100 kB each; a member row with a null `email` answers `email: ''`; `trim()` leaves zero-width and control characters in a name; a skill with a double space inside is kept as typed; the JSON body of `PUT /me` is unbounded; `chapter-store.ts` is 344 lines against about 300; photos are served `Cache-Control: no-store` though a photo's address changes with every new photo.

### The second part must not get wrong

1. The name step comes before Home, and before every other chapter screen, whenever `me.member.name === ''`, in each chapter. It may show the person their own email; nothing else may.
2. Every test of `na-20` and `na-21` passes again. If a step must walk through the name step, it still proves the chapter and the role with `closeUp`, and nothing is dropped or loosened.
3. Settle must-fix 2 before building the name step.
4. Photo: always re-encode on a canvas to a 256×256 JPEG, which strips EXIF and GPS; never upload the chosen file as it is. Respect EXIF orientation. Lower the quality until the result is at most `photoLimits.mostBytes`. Do not read a file larger than `mostChosen`. Send `Content-Type: image/jpeg`. A file the browser cannot decode gets an error state.
5. The pages' content security policy is `img-src 'self' data:` (`packages/shared/src/headers.ts:30`): a `blob:` preview is blocked, so use a `data:` URL, or change the policy and the documents in the same change.
6. Only `/me` carries an email, and it is the owner's own. A person's page and the avatar use `GET …/people/:id` and show `email` only when it is present. Never fill a missing name from an email, including initials, `alt` text, the demo roster and the consent screen for anyone but the person themselves.
7. A person's page answers the same "not found" in every case: no such member, a member with no name yet, another chapter.
8. Forms use `profileSchema` and `skillsFrom` from `packages/shared`. A 400 has no body, so the screen says which field is wrong before sending. Saving shows at once and rolls back with a message on failure. Loading, empty and error states exist for the profile page, the person's page and the avatar.
9. The time-zone picker uses `timeZones(deviceTimeZone())` and `timeZoneLabel` from `dates.ts`, and nothing else. All words in `apps/web/src/text.ts`, including the show-email choice, which is off by default and says who sees the address.
10. The sentences of `docs/ARCHITECTURE.md:149` about the web app become true, or are changed in the same change.
11. Each criterion's step whose proof is words on the screen names them with `closeUp`. No real faces in photos used by tests or films.

## Second pass: part 2 and the first pass's fixes, code head `f192195` (`10297c9..f192195`, about 1,020 added; about 1,815 handwritten lines in all)

### Criteria → tests (`e2e/na-22.spec.ts`)

- AC1: **weak** — "AC1: on my first sign-in I am asked for my name, and can add the rest" (:106). The name step is tested well: it comes first, on Home and on the invitations page, shows her own address once, refuses a name of spaces, and lets a returning member go straight to Home. The second half is not proven: `:157-171` type a line, studies and skills and press "Save and continue", and the only check afterwards is that Home names her. A first step that saved only the name would pass.
- AC2: ok — "AC2: I can change these later and choose my time zone" (:185). She changes her line, chooses Tokyo, saves, reloads, and both are kept; too many skills, two quick presses saving once, a refusal and a lost answer are covered. The kept time zone after the reload is not named with `closeUp`.
- AC3: ok — "AC3: other members see my name, photo, line and skills, and my email if I choose" (:265). Another member sees her name, line, skills and a 256-pixel photo from the server; her email only once she chooses to show it; a stranger's address and another chapter's lead get the same card. The photo is not named with `closeUp`.

### The first pass's items

Both must-fix and every should-fix taken are fixed: section 1 no longer names R2 for photos; the time zone may be null on a save and the first step sends null; `profileOf` reads the photo's id only; another member's answer is compared as it arrives; `showEmail` off hides the email again; a body with `role`, `email` or `id` changes nothing; a streamed photo of 100,001 bytes gets 413 with nothing logged; the zone is case-normalised and bounded; `listMembers` carries no email; Q54 is named in the architecture.

### The eleven points

Held: the name step before every chapter screen in each chapter, one gate in `ChapterScreen` (`apps/web/src/home-screen.tsx:149`), each screen showing its skeleton with no name until `/me` answers, Sign out on the step; `na-20` and `na-21` pass again and still prove the chapter and the role (`na-20` untouched, its steps now land on the name step, which says "You are signed in as <lead>, a lead of Gamma."); the time zone; never a name filled from an email (avatars and titles take `name` only; an email shows only when present or to its owner); one "not found"; the shared schema and words per field; the picker from the one date helper; all words in `text.ts`; no faces. Held in code and not by a test: the photo always re-encoded (must-fix 4); the `data:` preview under the pages' policy (carried).

### Must-fix

3. `e2e/na-22.spec.ts:167-171` — AC1 never shows that what she added on her first sign-in was kept. After "Save and continue", open her profile and show the line, studies, both skill lists and the photo with `closeUp`.
4. `e2e/na-22.spec.ts:146-156` and `:280-285` (with `apps/web/src/profile/photo.ts:16-39`) — the photo is always drawn anew and never sent as chosen, which keeps a camera's location and other metadata off the server; no test proves it. Every test chooses a PNG, which the server would refuse anyway, so a client that sent a small chosen JPEG unchanged, metadata included, would pass. Right: choose a JPEG under 100 kB, larger than 256 pixels, carrying a marker in an APP1 or COM segment; fetch the photo the server keeps and assert it is 256 by 256 and holds no marker. An EXIF orientation of 6 in the same file holds the turn too.

### Should-fix

- `apps/web/src/profile/profile-form.tsx:39-51` — the photo has no words for a lost answer: the old photo comes back under "Photo not changed. Try again." though the server may have changed it, and after a remove whose answer was lost the photo comes back though the server dropped it. Ask `/me` again and show what the server holds, as the save's lost answer does.
- `profile-form.tsx:232-238` — after a successful save the form keeps the text as typed, not as kept ("Events, events" while the server holds `["Events"]`, an untrimmed name), and the avatar's letters keep the old name until a reload. Set the fields from the answer.
- `profile-form.tsx:182-183` — that the first step leaves the time zone null is held by the Worker test only; after "Save and continue", `/me` answers `timeZone: null`.
- `e2e/na-22.spec.ts:216` and `:307` — the kept time zone and the photo another member sees are the criteria's own proofs and are not named with `closeUp`.
- `e2e/na-20.spec.ts:105-109` — "Every route of a chapter" no longer lists them all: the five profile routes are missing (Worker tests hold them; a list to complete).
- `apps/worker/src/chapter/schema.ts:44` — no test shows a photo is removed with its member; story 2.5 removes members.

### Nits

`na-21.spec.ts:478` is titled "Home keeps its card…" and now measures the name step; the id from the address goes into the API path without `encodeURIComponent`; `Choice` is a labelled select built beside `ui/field` and `ui/select` rather than in `ui/`, with `as Value`; `profile-form.tsx` is 318 lines; "Back to home" comes from the invitations page's words; the person page's skeleton draws its own disc; nothing is busy while a chosen file is decoded; "Not saved. Try again." also answers a 401; the streamed-body test would prove itself if it asserted no `Content-Length`. Part 2 alone is about 900 lines, past "about 600".

### Design review of the screens

A reviewer who did not see the build looked at the name step (reached at Home, the invitations page, the profile and a member's page by address), the profile page with long text in every field, the photo in every state, a member's page in every case, Home's card for the three roles, the consent screen with a long name, and the components page, at 320 by 568 and 390 by 844 by touch and 1440 by 900 by keyboard and mouse. Held as asked: the name step shows only the person's own email; spaces only gives "Enter your name." with the keyboard back on Name; nobody is trapped (Sign out, and the step comes back at the next sign-in); two presses save once; a failed or lost save keeps what was typed; email is "Only you" by default and the choice names "The members of <chapter>"; the time zone starts at the device's and takes typing; a photo that does not load falls back to the letters, a name not said yet gets a grey disc; long names and addresses break inside their cards on Home and the consent screen; contrast holds.

**Must-fix (design)**

5. Your profile at 320 by 568 — "Save changes" and "See your profile as others do" are wider than the form: 36 pixels of room on the left, 1 on the right (the button group in `profile-form.tsx`, `grid gap-12` with no single shrinking column, and a label that does not wrap). Right: the buttons inside the form's width, as the fields and the name step are.
6. The name step, after "Save and continue", by keyboard — when the step stood in front of the invitations page, the profile or a member's page, the keyboard ends up on nothing; only Home puts it on its title. Right: every screen behind `ChapterScreen` takes the keyboard on its title after the step, as Home does.
7. "Remove photo", every size — the button removes itself and the keyboard ends up on nothing. Right: the keyboard moves to "Add a photo", which takes its place.
8. The photo, once added, every size — when "Remove photo" appears, the avatar and two buttons no longer fit one row: at 1440 the buttons wrap under the avatar, at 390 and 320 the quiet "Remove photo" floats alone on a third row; "Change photo" jumps out from under the pointer or finger at that moment, and everything below moves down 60 to 120 pixels. Right: the avatar and both buttons keep one place from the first moment, at every size.
9. The consent screen at 320 by 568 with a 59-letter name — the sentence takes four lines and "Don't allow" ends at 575, below the window; `docs/DESIGN.md` promises both answers on screen without scrolling at 320 by 568, and this story lets names reach 60 letters. Right: both answers inside 568 for the longest name allowed.

**Should-fix (design)**

- While `/me` is asked, each screen behind the name step shows its own placeholder (the invitations page its real heading, a member's page a disc), then the step drops in from another layout; the guide says the logo with an empty card where it is not yet known which screen follows.
- The name step at 320 with a long address: focusing Name scrolls the page, so "Welcome to …" and the sentence with the person's own email open off the top.
- The name step in front of the profile: after "Save and continue" the same form comes back under "Your profile", with no word that anything was saved.
- A member's page, loading: the placeholder is a centred card about 178 pixels high, the page a card from the top 840 to 960 pixels high; the logo and the card jump.
- A member's page, not found: one card for every case, as asked, but inside one's own chapter it says "There is no chapter here for you" and "Go to your chapter", which is untrue there.
- After a save the skills field still shows what was typed, not what was kept (the same as the code review's).
- The time zone at 320 reads "Europe/Copenhagen (GMT+", cut under the arrow.
- A line of 140 letters and a study of 80 sit in one-line fields; the person cannot read back what they wrote.
- Home with a 60-letter name at 320: the sentence takes three lines against the two kept for it, so the card grows when the answer comes.
- Home for a member and a coordinator: the room kept for a lead's third button is an empty band under Sign out (taste).

**Nits (design):** the selects 44 pixels beside 52-pixel fields; the skills fields keep two lines of room; a member's page with only a name has a double gap; twenty skills read as one paragraph; the components page's photo example is the brand's own symbol; nothing shows for a moment between choosing a file and the spinner.

## Verdict of the second pass: sent back, the story's first return

Seven must-fix: 3 and 4 (the code review's two missing proofs) and 5 to 9 (the design review's).

### Decided by the orchestrator for the fix round

- **Taken with them**, because they are untrue words, a screen that shows what the server does not hold, a flash of another screen before the name step, or a proof QA would fail: the words of a member's page "not found", true inside one's own chapter and still the same for every case (and `docs/DESIGN.md` with them); after a successful save, the fields and the avatar set from what was kept; the photo's lost answer asks `/me` again and shows what the server holds; one neutral card (the logo with an empty card) while `/me` is asked, before any screen behind the name step; the name step opening at its top at 320; the time zone's label fitting at 320; in the spec, `closeUp` on the kept time zone and on the photo another member sees, and `/me` answering `timeZone: null` after the first step; the five profile routes added to `e2e/na-20.spec.ts`' list of a chapter's routes.
- **Carried:** fields that grow for a long line and a long study; room on Home for the longest name; a toast after the step in front of the profile; the member page's placeholder and its loading jump, one "not found" wording, skills as tags, and the avatar in a list (story 2.5); the rail's avatar as the way to the profile, Home's card shrinking back (story 2.7); a test that a photo goes with its member (story 2.5); the nits.

## Third look: the fix round only (`f192195..515a961`, 517 added and 140 removed)

**Code review: approve.** All three criteria are ok: AC1 shows with `closeUp` the photo the server keeps, her line, her studies and both skill lists after the first step, and `/me` answers `timeZone: null`; AC2 names the kept time zone and shows the skills as kept; AC3 names the photo another member sees, and checks the camera photo on the server's copy. The photo's fixture is honest: a real APP1 Exif segment with orientation 6 and a real COM marker, under 100 kB, so a client that sent the chosen file unchanged would be accepted by the server and then fail the test on the marker, on "Exif" and on its size; "turned" is read from a dark half and a light half, so only a correct turn passes. Nothing of the chosen file can reach the server on any path. The keyboard after the name step is given once, through a context from `ChapterScreen`, and an ordinary load never takes it. No existing assertion is weaker; the race fixed in `f716109` waits for the right thing.

**Design review, second look: one must-fix.** Gone, at every size: the profile's buttons inside the form; the keyboard on the title of whichever screen stood behind the name step (and an ordinary reload takes none); "Remove photo" handing the keyboard to "Add a photo"; the photo row keeping one place (140 pixels high in every state, the hidden "Remove photo" no Tab stop); the consent screen with a three-word 60-letter name, both answers inside 568 at 320. Taken and done: "There is nobody here", the same and true for every case; the fields and the avatar showing what was kept; a lost photo answer showing what the server keeps; one empty card while `/me` is asked, with Home not moving; the time zone reading whole at 320.

### Must-fix

10. The consent screen, a one-word name of 59 letters (which a profile accepts) or a long address before a name is saved, every size — the name or address does not break inside the card: it widens the card's column, so the heading, the sentences and both answers run past the card's right edge; at 320 the page is 546 pixels wide, "Allow access" and "Don't allow" are cut, and the page scrolls sideways. The column in `apps/web/src/connector/consent-screen.tsx` is `grid gap-24 short:gap-16` with no single shrinking column. It came with this story, when names became typed.

### Should-fix

- `e2e/na-22.spec.ts:398-401` — `keptPhoto` asks what is kept as soon as the preview shows, before the upload is answered: flaky, never a false pass. Wait until the photo button is no longer busy, as `f716109` does.
- `apps/web/src/profile/photo.ts:18` — `imageOrientation: 'from-image'` is known to Chrome 112, Firefox 111 and Safari 16 (iOS 16) and later, by MDN's compatibility data (`@mdn/browser-compat-data` 8.1.10, read by the orchestrator); the option itself is older. A browser that knows the option and not the value throws, and every photo there is refused as "not a photo". Try again without the option when it throws.
- The photo with none yet: the avatar is centred in its column while "Add a photo" sits at the column's top, so the button reads as slipped up above an empty band. The avatar aligned to the top of its column.
- "No answer. Shown as kept now." reads awkwardly: "No answer. This is what is saved." says the same.
- `profile-form.tsx:281-283` — the answer of a save replaces every field, so text typed into another field while the save was under way is lost.
- `docs/DESIGN.md:157` says both answers fit "for the longest name a profile takes": the test holds one realistic 60-letter name; sixty wide letters take about one line more.
- `packages/shared/src/dates.ts:40` — a time zone is labelled by its place alone, so a few lose their region ("Center", "Knox", "Beulah"), and a link the device adds could read the same as its canonical zone.

### Nits

The keyboard test after the name step does not walk a lead's invitations page; `e2e/na-20.spec.ts`' list of a chapter's routes leaves out the four invitation routes of story 2.3; an effect reads from an object rebuilt on every render; the zones are sorted in the form beside a label made in `dates.ts`; the name step at 320 with a long address opens at its top with the keyboard's ring below the window.

## Verdict of the third look: sent back a second time, the last return the method allows

To do for the builder, five items and nothing else:
1. Must-fix 10: the consent screen's column a single shrinking column, so that a name or address of any length breaks inside the card; a test at 320 by 568 with a one-word name of 59 letters and with a long address before a name: no sideways scroll, both answers whole and inside the window where the guide promises it.
2. `keptPhoto` waits until the photo button is no longer busy.
3. A photo read again without `imageOrientation` when the option is refused.
4. The avatar aligned to the top of its column.
5. "No answer. This is what is saved."
Carried: the typing overwrite during a save; the widest 60 letters on the consent screen; the time zones' labels; the nits.

## Fourth look: the second return (`515a961..20bf260`, 106 added and 23 removed)

**Code review: approve,** no must-fix and no should-fix. The consent screen's column is a single shrinking column, in the screen and in its waiting state; its new test at 320 by 568 covers a one-word name of 59 letters and a 62-letter address before a name, each for Claude and for an app on this device, holds no sideways scroll and both answers whole inside the window, and fails without the fix; `e2e/na-18.spec.ts` is unchanged. The kept-photo wait waits for the upload's answer, not a timeout. The photo is read again without `imageOrientation` only after the first read is rejected, once, and a file nothing can read still ends as "not a photo"; three unit tests stand in for `createImageBitmap`. Adding `apps/web/src/**/*.test.ts` to the node test project runs nothing else differently: `photo.test.ts` is the only such file. The avatar shares a top line with "Add a photo", held at three widths. No assertion is weaker.

**Design review, last look: approve.** With a one-word name of 59 letters the consent screen is exactly as wide as the window at every size, the name breaks inside the card, and both answers are inside the window at 320 by 568; with a short name and a three-word 60-letter name it looks as before. The photo row keeps one place, 140 pixels high, through every state at every size. The toast "No answer. This is what is saved." fits whole at 320.

Carried: on the consent screen at 320 by 568, an email address of more than about 75 letters, for somebody who has not said their name yet, puts "Don't allow" 24 pixels below the window, though it breaks inside the card and nothing scrolls sideways (question Q55). The retry of a photo's read follows any rejection, not only a refused option (catching `TypeError` only would be exact); the node test project would take a later web test that needs the browser; `e2e/na-20.spec.ts`' list of a chapter's routes still leaves out story 2.3's four invitation routes.

### The checks on `48b3cf0` (code head `20bf260`), run by the orchestrator

`pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 612 passed, `pnpm e2e` 114 passed in 7.1 minutes, `pnpm check` exit 0 (the shell 104.2 KB of 180 KB), and the story's spec once more alone, 9 passed.

**Moved to In QA.**

## After QA: criterion 3's film, by the product owner's choice

QA passed criteria 1 and 2 and failed criterion 3 on its film: the test proved that another member sees no email until she chooses to show it, but the close-up of the step "Her line and her skills, and no email" stopped at "Wants to build / Fundraising", and the end of the card, where an email would stand, was only ever on the whole screen, a few pixels high at 390 wide. The story had used both returns; the product owner chose one more change, to the film only.

`06794c3` splits the step: "Her line and her skills" names the line and the skills as before, and "No email at the end of her card" names "Wants to build", "Fundraising" and "Back to home" with `closeUp`, in one close-up about 120 pixels of the window high; every earlier assertion is kept, and the two added are the visibility of the two parts it names. No app code changed. The orchestrator read the diff and looked at a frame at 390 wide: "Fundraising", then "Back to home", with no email between, under the step's caption, held for two seconds. The five checks on `06794c3`: `pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm test` 612 passed, `pnpm e2e` 114 passed in 8.1 minutes, `pnpm check` exit 0. Back to In QA for a new recording of all three criteria.
