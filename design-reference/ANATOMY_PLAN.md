# Learn Anatomy: build plan for Claude Code

_Version 1, December 25, 2026._

> **Claude Code: read this whole file before any step.** Where it and anything else disagree about Anatomy, this file wins. When something changes, change this file first. For how the weekly challenge did the same kind of work, see `FEATURED_PLAN.md`, by the sections named here.

Status (each step's pull request ticks its own box):

- [x] A01 Plan and player-data guard
- [x] A02 Database tables: written and tested on a local copy. Not on the live database
- [x] A03 Library file, check and upload commands
- [x] A04 Red and white look, Mode button
- [x] A05 Highlight layer
- [x] A06 Typed answers and question order
- [x] A07 Learn
- [x] A08 Menu, filters, All structures, badges
- [x] A09 Streak
- [x] A10 Blitz
- [x] A11 Save progress
- [x] A11b Report flag, totals of the marks, and reading the library from the database
- [x] A12 Friend matches, server
- [ ] A13 Friend matches, screens: built and tested with two browsers. Kishan tries it on two real phones
- [ ] A14 Privacy page: wording written, Kishan approves it. Friend matches were added with A13. The date is set again on the day it goes live, and `/anatomy` goes into the sitemap then (A16)
- [ ] A17 Kishan’s feedback: arrow first, smooth highlight, Learn more, and sets
- [ ] A18 More close answers, and yellow messages that say too broad, too narrow or nearby
- [ ] A19 Review mode, a way there after a miss, and the live site’s code from `main`
- [ ] A26 The skeleton beside the games, and a faster feel
- [ ] A15 Load the approved marks (Kishan approves)
- [ ] A16 Real devices, then open (Kishan merges)

Anatomy mode opens with 1,000 checked marks and four games: Learn, Streak, Blitz and Play a friend. Right answers in any of them earn bronze, silver and gold badges for each body system. Site code started on December 25, 2026, on its own branch. The Featured Case went live on December 26, so Anatomy now builds on `main`.

## 1. What was decided

Kishan approved the first version on December 24, 2026, and changed the games on December 25. Only the badge numbers are still a suggestion.

| Question | Answer | Status |
| --- | --- | --- |
| How many right answers earn a badge? | Gold is 1,000 in the largest body systems and less in small ones, about 6 for every mark | Suggested |
| How many checked marks before opening? | 1,000, spread over the body systems | Decided |
| Which games? | Learn first with a gold border, then Streak and Blitz, with Play a friend below | Decided |
| How are answers typed? | No suggestions pop up. Type, press Enter, and spelling mistakes are forgiven | Decided |
| What counts as wrong in Learn? | A clearly wrong name. Yellow gives another try | Decided |
| Does Blitz keep its four choices? | Yes | Decided |
| What can friends play? | Battle or Blitz, no Streak. Battle has 5, 10, 15 or 20 structures | Decided |
| How does a Battle structure end? | At the first right answer, or when time runs out. The host picks 5, 7 or 10 seconds, starting on 5. Guesses are unlimited | Decided |
| What counts toward badges? | Right answers only, in every game, one point each at every difficulty | Decided |
| Who can join a match? | Anyone with the link, without an account | Decided |
| What syncs? | The player’s own counts, badges and bests, after signing in with Google. Match wins and losses aren’t kept | Decided |
| Who is the second checker for weak spots? | A radiologist or resident Kishan chooses | Decided |

Approval doesn’t cover changes to the live database, uploads or merging into `main`. Each of those gets its own yes.

## 2. Rules for every step

### 2.1 Never touch
| Area | Limit |
|---|---|
| Player data in the browser | Anatomy code never writes, deletes or names a `radiordle_*` key other than its own three, which start with `radiordle_anatomy_` (§7). It never touches the player ID cookie or its IndexedDB copy. Nothing in Anatomy removes a key at all |
| Existing tables, views, functions and access rules | No change, and no insert, update or delete. **`conditions` gets no rows from Anatomy:** a name there shows up in the live daily within a minute |
| Daily and Featured Case code | Rules, saved data and looks stay as they are. The exceptions are in §2.2 |
| `gameLogic.checkAnswer` | Not used and not changed. Anatomy has its own check (§3) |
| `main`, and `feature/featured-case` | Nothing from Anatomy goes into either. Kishan does the final merge into `main`. **Claude never merges into `main`, by any command** |
| Cloudflare R2 | Only new files, under `anatomy/`. Never overwrite, rename, delete or list-and-delete |

`__tests__/unit/anatomySafety.test.ts` checks the code for these. Every file about Anatomy has `anatomy` in its path, so the test finds it. The stats guards also open the Anatomy pages from the step that adds them.

### 2.2 The only changes allowed to shared code
1. The Mode button in place of the Featured Case button in the header, with its yellow dot (A04).
2. Light versions of shared parts in `components/ui/` and new color variables, which change nothing for the dark pages (A04).
3. A highlight layer that viewers draw only when they are given one (A05).
4. Anatomy's own counts in Save progress, in new tables and routes (A11).
5. The privacy text (A14), `app/sitemap.ts`, CI branch names and `CLAUDE.md`.
6. One new address in `next.config.ts`, `/anatomy-files/…`, which passes Anatomy's own files on from the image storage (A19).

If a step seems to need any other change to the daily or the Featured Case, stop and ask Kishan.

### 2.3 Branches and approval
- **`feature/anatomy`** is cut from `feature/featured-case`, not from the rehearsal branch behind the private test site. That one has the same code plus test-only parts that must never be merged.
- Changes flow one way. Fixes to the weekly challenge are merged **into** `feature/anatomy`. The Featured Case is live since December 26, so from A19 on `main` is merged into it instead.
- Each step is a branch `anatomy/NN-slug` and a pull request **into `feature/anatomy`**. A step that builds on one still waiting for approval starts from that branch, and says so.
- **Kishan approves each step** (December 25). When the checks are green, Claude gives a short plain summary: what changed, what to try, and anything near daily code or player data. After the yes, Claude squash-merges it. One approval covers one step. If the pull request changes afterwards, ask again.
- **Checks before each pull request:** `pnpm lint && node scripts/check-migrations.mjs && pnpm tsc --noEmit && pnpm test && pnpm e2e && pnpm build`. Add `pnpm speed` after a change to the daily page. GitHub runs all but the last again.
- No new runtime dependencies without asking. Reduced motion is respected everywhere.

### 2.4 The repository is public
Never commit keys, `.env` files, scans, the marks, or the structure list with its notes. They stay in Kishan's local folder and the project's private files. Tests and demos use invented scans.

### 2.5 The database, step by step
There is one database, and the live game uses it. This is how `FEATURED_PLAN.md` §4.4 did it, and each part is needed again:

1. Write one new file in `supabase/migrations/`. It only creates things. `scripts/check-migrations.mjs` checks that.
2. It first takes every right away on its new tables, and then writes out each `grant`, because the live project gives new tables open rights by default.
3. Test it locally: in the tests' own Postgres (`__tests__/fixtures/sync/database.ts` shows how), and on the `supabase/postgres` image of the live version, on top of the existing tables. Test as a player, as the server, and as someone tampering.
4. Kishan confirms a fresh backup and says yes to that exact file.
5. Apply it in one transaction. List the old tables, views, functions, grants and access rules before and after. Nothing may differ.

Vercel previews may use the live database, so nobody plays on one. `pnpm dev:fake` and `pnpm dev:phone` play on made-up data.

### 2.6 The images, step by step
The commands follow `FEATURED_PLAN.md` §5 and share its processing code. The files are in a folder outside the repo, named by `ANATOMY_DATA_DIR` in `.env.local`: `names.json`, `sets.json`, `review.json` (which scan Review offers for each scan type and body area), and `library/<scan>/` with `marks.json`, the images and sometimes `outlines.json`, outlines on every image for Review. A place in a mark’s `more` list counts only once its own `status` is approved, and `outlines.json` only once the scan’s `outlines_status` is. Drafts take both.

| Command | Does |
| --- | --- |
| `pnpm anatomy:check` | Reads everything, changes nothing, and lists exactly what is missing |
| `pnpm anatomy:build` | Builds the library into `built/` in that folder, to play it on this computer |
| `pnpm anatomy:upload` | Adds the new files to Cloudflare. `--live` uses the live settings |

`--drafts` makes the first two take marks that nobody has approved yet. The upload never does.

1. One incomplete scan or mark stops the build. Nothing is left out silently.
2. Each scan is cropped with one box, resized and saved as WebP, and its marks go through the same steps.
3. A folder’s and a file’s name comes from its contents. An unchanged scan keeps its files, and a changed one gets new names.
4. Only new names are sent, with `If-None-Match: *`, so Cloudflare itself refuses to replace a file. The commands can’t list or add anything outside `anatomy/`.
5. Files are fetched back from `images.radiordle.org` before the library file goes up, last. So a stopped upload never leaves a broken question, and running it again continues it.
6. A new library stays unused until the one row in `anatomy_library` names it. Going back is naming the one before.

## 3. The game

A player sees a scan with an arrow at one structure and names it. On a CT or MRI they can scroll through the structure and a little before and after it, but not the whole scan. The arrow always shows and comes from outside the structure. Where a mark has an outline, the button or the H key also colors the structure in. That starts off. H does nothing while they are typing.

|  | Learn | Streak | Blitz | Battle, with a friend |
| --- | --- | --- | --- | --- |
| Answer | Typed | Typed | Four choices, keys 1 to 4 | Typed |
| Ends | When the player ends it | At the first wrong answer | After 60 seconds | After 5, 10, 15 or 20 structures |
| Right answer | Green, next structure | Green, next structure | Green, next structure | First one gets the point |
| Close answer | Yellow, try again | Yellow, try again | Not used | Yellow, try again |
| Wrong answer | Red, shows the answer, Enter goes on | Ends the run | Shows the answer, moves on | Keep trying |
| On top | One square per structure: green right, red wrong, yellow if it was close first and then right | Flame, run and best | Clock and score | You against your friend |

Blitz can also be played with a friend: the same structures, and the most points wins. The host picks 1, 1.5, 2 or 3 minutes.

**Sets.** All structures lists small sets first, such as Shoulder, and single names behind “Single structures”. A set starts Learn on the scan that has the most of its structures and scrolls from one to the next, so a player sees how they lie next to each other. Dots on the scroll bar show where they are. Other scans follow only for structures the first one lacks. A missed one comes back once before the scan changes, and the set ends after its last structure. A set shows only when a scan has at least three of its structures under the filters. It can cross body systems.

**Learn more.** After a miss in Learn, and beside each missed structure at the end of any game, a button opens its Radiopaedia page: a labelled case if there is one, otherwise an article. It says “Read about this area” when the page is about something wider or narrower. Without a page there is no button.

**Review.** A way to study, with no questions, score or saved counts. A player picks a scan type, a body area and a difficulty, and scrolls through the whole scan with its structures named. On wide screens the names stand beside the scan with a line to each, and “Hide names” lets players test themselves. On phones a tap near a dot names it. A picked structure is highlighted on every image where it is outlined. Without an outline, or with the highlight turned off (H), it has a yellow dot. There are no arrows, because the dots and names already show where everything is. Bars above the slider show which images name the most. It opens from the menu below Play a friend.

After a miss in Learn, and beside each missed structure at the end of any game, “See in Review” opens the same scan at that structure with everything else named. It lies over the game, which goes on where it was.

Tapping a single name in All structures starts Learn with that structure.

### Filters

- **Body system:** Everything, Major organs, Neuro, Head and neck, Cardiac, Chest, GI, GU, Vascular, Spine, and MSK, which opens into Bones and Muscles.
- **Scan type:** Any, CT, MRI, X-ray, Fluoro and Ultrasound. Fluoro has the angiograms and other contrast studies.
- **Difficulty:** Normal or Hard. Normal is basic college anatomy. Hard adds a medical student’s structures, and includes Normal. It starts on Normal. A resident’s structures are locked: they stay in the list (`difficulty` is `locked`) with their marks, but the build leaves them out of every game, set, badge and Review scan. Typing one still gets a sensible answer. Changing the word brings one back at the next build.
- A choice stays gray until it has 12 checked structures, so a run doesn’t repeat itself too soon.

### Answer rules

The player types, presses Enter and sees the result at once. The check runs on the device against the names list, about 78 KB today, loaded once, so guesses cost nothing on the server. The daily game’s answer check stays as it is.

- **Right:** the main name, another name or shorthand such as IVC, or either of them with a spelling mistake. Longer words allow more mistakes. In a tie, the player gets it.
- **Yellow:** the message says which way to go. Too broad: the right region, whole, vessel, group or kind (“Wrist” or “Carpal bones” for the scaphoid), or part of the name is missing. Too narrow: a piece of the structure or a name that is too exact. Nearby: another one of the same group, another part of the same structure, a neighbor or a look-alike. Almost: only the position word, the size word, the number or the spelling is off. It never names the answer. The text stays in the box, and the player can try as often as they like.
- **Wrong:** clearly another structure, or nothing like the answer.
- **Look-alike names stay apart.** Ileum and ilium are one letter apart but different structures, so one for the other is yellow, not right.
- **Left and right** are ignored, unless they are different structures, such as the left and right gastric arteries.
- **Blitz’s four choices** come from the same scan type and nearby anatomy. Another one of the same group, or another part of the same structure, is a good wrong choice. A name that could be right too is never offered: something wider, a piece of the answer, a close neighbor or a look-alike.

Krillion shows the risk of being too forgiving: players typed “James” into every question and its autocorrect [turned it into good answers](https://www.dexerto.com/twitch/krillion-creator-considers-scrapping-autocorrect-as-ludwig-gets-best-score-blindfolded-3431914/). Here a guess only counts as right if it fits the structure on screen, so that trick gets nothing.

### Which question comes next

The game avoids repeats like a shuffled deck of cards.

- **Every mark in the chosen filters comes up once** before any comes back. The device remembers this between sessions and games.
- **After a full round,** a mark can’t return until at least half of the others have been shown.
- **The same structure in another scan** also waits, for up to 10 questions. Only the last question of a round can come sooner, when nothing else is left.
- **The one exception is Learn:** a structure the player got wrong comes back once, about 10 questions later, so they can fix it.
- **More scans of the same structure** keep it fresh. New marks go first to body systems with few names, such as GU, which has 7 names today.

### Counts and badges

Every right answer adds one to that structure, in every game. The numbers next to the names in a body system add up to its badge progress.

Kishan wants gold to be a real achievement without getting repetitive. So the numbers follow the size of each body system: gold is about 6 right answers for every mark, up to 1,000.

| Body system | Marks now, not yet reviewed | Marks planned at opening | Bronze | Silver | Gold | Time to gold |
| --- | --- | --- | --- | --- | --- | --- |
| Neuro | 119 | 180 | 50 | 300 | 1,000 | 2 h 15 min |
| MSK | 260 | 160 | 50 | 300 | 1,000 | 2 h 15 min |
| GI | 58 | 140 | 40 | 240 | 800 | 1 h 45 min |
| Chest | 29 | 100 | 30 | 180 | 600 | 1 h 20 min |
| Head and neck | 47 | 100 | 30 | 180 | 600 | 1 h 20 min |
| Vascular | 81 | 100 | 30 | 180 | 600 | 1 h 20 min |
| Spine | 46 | 90 | 25 | 150 | 500 | 1 h 5 min |
| GU | 19 | 80 | 25 | 140 | 450 | 1 h |
| Cardiac | 22 | 50 | 15 | 90 | 300 | 40 min |

Times assume about 8 seconds for each right answer. Gold everywhere takes about 13 hours.

- **If a body system opens with fewer marks than planned,** its numbers go down by the same rule. GU at today’s 19 marks would be gold at about 110.
- **After opening the numbers stay fixed,** so a badge is never taken away.
- **A new badge** appears over the scan the moment it is earned, and progress shows again when the session ends.

## 4. Screens

The look is settled in the clickable mockups, and the build follows them.

| Part | Design |
| --- | --- |
| Where it lives | The site still opens on the daily. A Mode button lists Daily, Featured Case and Learn Anatomy, with a yellow dot when a new Featured Case is out and a Beta tag on Learn Anatomy |
| Look | Red header on a white page. Organ icons only in the background, never behind panels. Game screens are soft red on desktop and phones, with small white icons in the empty space only |
| Anatomy menu | Learn with a gold border, Streak and Blitz beside it, Play a friend below. Then body system, scan type and difficulty as separate filled rows |
| Review | The pickers on top, then the scan on black with the names beside it, and the list of structures on the right. On phones the list is below, and the scan stays in view while it scrolls |
| All structures | One white panel per body system on soft red, with a metallic badge banner, a bar to the next badge and the names |
| Learn, Streak and Blitz | Scan in the middle, answer under it, scoreboard on top. On desktop, this session’s answers fill the left side. The right side shows badges in Learn and a height chart to beat your best in Streak and Blitz (The skeleton, below). Both sides are white panels, with blocks that stack up, pale at the bottom and darker as they climb. Kishan approved these game screens on December 25 |
| Play a friend | You on the left in red, your friend on the right in dark, score on top. On desktop, each player has a skeleton on a height chart, and each point adds a book with the structure’s name under them. A dashed line shows how tall the other one is |
| Spacing | 12 px between answers, 48 px buttons with a 4 px edge |

Three things the build has to handle:

- **This is the site’s first light page.** Shared buttons, panels and popups have white text built in, so they need light versions. The daily and Featured Case must look exactly the same afterwards.
- **Red already means wrong.** Right and wrong answers keep the site’s green and dark red, always with a check or a cross.
- **The Mode button replaces the Featured Case button** in the header. Its notifications and reminders stay.

### The skeleton

A short skeleton who wants to be tall. Each right answer puts something under him, and a height chart shows what he is now taller than, from a fridge to the Eiffel Tower. A miss in Streak brings it all down.
- After two books, every second thing is odd: first from his desk, then from the hospital, then anything at all. The others are books with the names of the player's answers.
- The best is a red line on the wall, at the height of his head on that run.
- He never helps with an answer.
- In a match he speaks at the start and when the lead changes, and the friend's never speaks.
- He is a picture. Everything that he shows is also there as text.

## 5. The library

A mark is one structure highlighted in one scan. The goal is 1,000 checked marks at opening.

### Coverage goals for opening

These are proposed targets, not counts of what exists. They total 1,000.

| Body system | Marks | Mostly from |
| --- | --- | --- |
| Neuro | 180 | Brain MR, open brain atlas |
| MSK | 160 | CT, X-ray, joint MR |
| GI | 140 | CT, body MR |
| Chest | 100 | CT with lung view, chest X-ray |
| Head and neck | 100 | CT, neck ultrasound |
| Vascular | 100 | CT with contrast |
| Spine | 90 | CT, lumbar MR |
| GU | 80 | CT, body MR, ultrasound |
| Cardiac | 50 | CT, chest X-ray |

Major organs isn’t in the table because it is a mix from the others. Single ribs and vertebrae stay under 10% of the total, so they don’t crowd out the rest.

### Where scans come from

1. **Radiopaedia cases,** which Kishan downloads with a local tool. Every use follows Radiopaedia’s permission and licence terms, and Claude doesn’t visit the site itself.
2. **Open collections** with outlines already drawn, for the brain, spine, knee, body CT and MR, and neck ultrasound. They allow reuse with credit.

Each scan gets a record when it arrives: contributor, link, case number, licence and what was changed. A scan without a complete record can’t be uploaded.

### How a mark gets into the game

1. **Look at the scan.** Claude checks that it seems normal, that the images run in the right direction, and that no answer is printed on them.
2. **Mark it.** The free tool TotalSegmentator outlines CT and body MR. Claude places arrows on the rest.
3. **First check.** Claude looks at every mark, drops bad ones and picks the clearest image.
4. **Kishan or a helper agrees or disagrees** on a review page. The names were already approved in the structure list, before any marking.
5. **Second checker** for weak spots: adrenals, duodenum, esophagus, prostate, small vessels, and every arrow placed by eye.
6. **Only agreed marks are uploaded.** Any later change to a mark sends it back to step 4.

The review page saves who decided, when and why. The share of agreed marks is reported for each scan type, so a weak one is stopped early: if fewer than 80% of its first 40 marks are agreed, marking stops there until the method is fixed.

## 6. Images and highlights

The scan and its highlight are separate files. That lets the player turn the highlight off, and lets one scan carry a hundred marks.

- **Images** use the Featured Case settings: black borders cropped, stacks at 768 px, single images at 1600 px, saved as WebP. A CT or MRI question only has the images that show the structure plus 5 on each side, and never more than 30. Longer structures keep the 30 around the marked image. Questions from the same scan share image files, and images no question uses are never uploaded.
- **Outlines** are shapes for each image in the stack, stored as points in the final picture’s own pixels. In the mockups, a typical outline file was about 0.6 KB compressed, and the largest, the liver, was 12 KB.
- **Arrows** are a tip, a direction and an image number, for structures too small or uncertain to outline.
- **Files** go in a new `anatomy/` folder in Cloudflare. Names are random codes, so they never give the answer away. Nothing is overwritten: a changed file gets a new name.

**Reading them.** A browser may show pictures from `images.radiordle.org`, but not read the JSON files there, because the storage doesn’t allow other sites to. Changing that would be a change to the live storage, so the JSON files come through the site’s own `/anatomy-files/…`.

**Arrows and smoothing.** The build puts each arrow’s tip just outside the outline, from the same side on every image. Arrows that a person placed keep their tip, and turn only when their tail would be cut off. After the overlap check below, outlines are smoothed for display, and must still overlap by 93%.

**Keeping highlights in the right place.** Marks are made on the untouched images. The upload then applies the same crop, resize and image selection to the scan and its marks in one step. It draws each finished outline again and compares it with the original. Less than 98% overlap stops the upload. Very small structures are checked by distance instead, at most 2 px.

**The arrow comes first.** An outline never moves or turns an arrow that someone placed. Review mode has no arrows. A question scrolls through the images from `first` to `last` in `marks.json` and shows the outlines on those, and Review mode shows them on the whole scan.

**In the viewer.** The highlight is a new layer inside the frame that already scrolls and zooms, so it moves with the picture. A yellow bar on the slider shows which images contain the structure.

**Speed.** A question opens on its marked image, and the few images around it load outward from there. In the 681 draft marks, trimming takes a typical question from about 96 images to 13, or roughly 0.3 MB. The next two questions load in the background, so Blitz never waits.

**Credit.** Contributor, source link and licence show after the answer and on the results screen. Marked-up Radiopaedia images carry the same licence, CC BY-NC-SA 3.0. It rules out commercial use, so Anatomy can’t go behind a paywall.

## 7. Database and saved data

The server does very little, to keep costs down. Games run on the player’s device, and the library is a file on Cloudflare next to the images. The database only holds what has to be shared: saved progress and friend matches.

Everything is new. No existing table, view or access rule changes, and nothing is added to the daily game’s name list, because names there show up in the live daily within a minute.

| New table | Holds | Size |
| --- | --- | --- |
| `anatomy_library` | Which version of the library file is in use, and marks taken out since | One row |
| `anatomy_progress` | Counts for every structure and bests, packed together | One row for each synced device, at most 20 KB, measured with all 1,826 names |
| `anatomy_matches` | A friend match: code, structures, who won each, times | One row for each match, deleted after a day |
| `anatomy_mark_totals` | How often each mark was answered right and wrong, without any player. A fifth table, `anatomy_reports`, holds one row for each report | One row for each mark |

- **Players can’t reach the tables directly.** Everything goes through the site’s server.
- **`anatomy_matches` has its own file**, `20261225180000_anatomy_matches.sql`, so that Learn, Streak and Blitz can go live before it. Friend matches are designed but not tested yet, and a live table can't be changed afterwards. The other four are in `20261225120000_anatomy_tables.sql`. It goes after the Save progress file, because it reads who is connected from there.
- **Totals and reports need a key that only the server has.** The site's public key can call every function of the site, so without it anyone could make up five devices and get a good mark taken out. The server makes the key from `SYNC_PEPPER`, and the row in `anatomy_library` holds its hash.
- **Only “the highlight is wrong” and “the name is wrong” take a mark out by themselves,** and at most 20 marks at a time. The other two reasons wait for Kishan.
- **The flag isn't in Blitz,** where the clock leaves no time for it. While it is open the next question waits.
- **What a report can't stop:** the device code is random, so someone who really tries can still act as five devices. That is why at most 20 marks can be out this way, and each one waits for Kishan.
- **Counts never go down.** For each device the database keeps the highest number it was sent, so sending twice, sending late or a cleared browser takes nothing away. When two profiles are combined, the site asks for Anatomy's progress right after, which moves it along.
- **Nothing is sent for each answer.** A session sends one small message when it ends or the page is closed. If that fails, the device keeps it and sends it next time.
- **The totals find bad marks.** A mark nearly everyone misses is often wrong. This replaces saving every finished game, so the database doesn’t grow with each game played.
- Players can report a mark. A small flag on every scan offers four reasons: the highlight is wrong, the name is wrong, my answer should count, or something else. A report saves the mark, the reason, the library version, the typed answer if there was one, and a random device code, with no name or account. One device counts once for each mark, with a daily limit. Kishan reads reports on the same review page used to check marks, most reported first. Suggested: a mark reported by 5 different devices is taken out until Kishan has looked. **A bad mark** can be taken out at once, without a new version of the site.
- **10,000 synced devices** would take 200 MB if every one had met every structure. Most players meet far fewer.
- **Cheating:** as in the daily, answers are checked on the player’s device, so a determined person could look them up. That is acceptable because there is no public leaderboard.

### On the device

Five new keys, and no existing key is ever written:

- `radiordle_anatomy_counts`: times seen and times right for each structure
- `radiordle_anatomy_bests`: best Streak and best Blitz, for each filter
- `radiordle_anatomy_settings`: last filters used and whether the highlight starts on
- `radiordle_anatomy_unsent`: answers that aren't in the totals of the marks yet
- `radiordle_anatomy_synced`: what the player's other devices have. Only written with Save progress

**Save progress.** Counts, badges and bests use the Google sign-in and the page that the daily already has, so there is no second account. Each device sends only its own counts, and the total is the sum of the devices. Sending twice therefore never counts anything twice. Bests use the highest. Without signing in, everything still works on that device.

### Rules for the live database

The Featured Case rules apply again: test on a local copy, confirm a fresh backup, get Kishan’s yes for that exact file, then compare the old tables and access rules before and after. Each new table starts with all rights removed. Kishan confirms the database is ready for new tables first.

## 8. Play a friend

It works with a link and needs no account. The site has nothing live today, so this is the largest new part and is built last.

1. The host picks Battle or Blitz, the body system, the scan type and the difficulty. For Battle they also pick 5, 10, 15 or 20 structures and 5, 7 or 10 seconds for each. For Blitz they pick 1, 1.5, 2 or 3 minutes. Then they send the link or the room code.
2. The friend opens the link, or types the code under Play a friend. Only two players fit in a match. Each can add a name of up to 16 characters, which only the other player sees, and which is erased with the match. When both press Ready, it starts.
3. Both devices load the pictures before the start, so a slow connection doesn’t cost anyone a structure.
4. **Battle:** both see the same structure at the same moment. The first to type it gets the point, both see who got it, and the next one starts 2 seconds later. Each wrong answer takes a point away, also below 0. The same wrong answer twice costs one point, and a close, too broad or too narrow one costs nothing.
5. **Blitz:** both get the same structures with the same choices. Each right answer gives a point and each wrong one takes one away. The most points when the time is up wins.

### Who was really first

The player who presses Enter first should win, not the one with the faster internet.

1. Each device measures the time from the moment the picture appeared to the moment Enter was pressed.
2. It checks the answer itself and sends only a right one, with that time.
3. The server checks the answer again. It waits a third of a second for the other player, then gives the point to the shorter time.
4. The database can record only one winner for each structure, even if both answers arrive together.
5. The server compares the reported time with when the answer arrived. A player gets at most half a second of allowance for a slow connection, and a time too short to type the answer is refused. A determined cheat could still read the answer on their own device, which is acceptable between friends.

**How the server does it:** a match is one row, and every call locks it and first catches up with the clock. So nothing has to run in the background, and a structure can't have two winners. A structure stays open 0.7 seconds after its time, for an answer that is still on its way.

The player’s own screen says “Checking” until the server confirms the point. This part is designed but not tested, so step A12 tests it with slow and uneven connections.

| If this happens | Then |
| --- | --- |
| Nobody solves it | The answer shows when time runs out and nobody scores. Suggested: a player who is already typing gets up to 3 more seconds, because 5 seconds is too short to type many names on a phone |
| A player loses connection | They come back to the same match with their score. After 15 seconds the other sees “Friend left” and can finish |
| Live updates are blocked, as on some hospital networks | The page asks the server every second instead |
| The link isn’t used | It expires after 24 hours |
| Someone creates many matches | At most 100 in 10 minutes from one address, because a hospital or a class shares one |
| The library is updated during a match | The match goes on with the version it began with |
| Playing a friend has to stop, for example because of too much traffic | `friends_on` in `anatomy_library` turns it off within about a minute. Matches that are on come to their end, and the rest of the site stays as it is |

### How the screens work

- The end shows both players’ points as two columns that grow side by side, with how many were right and wrong below, and a crown for the winner.
- It starts only when both are ready and both are there, so someone who was ready and went to another app doesn’t miss the start.
- The host picks everything first and then gets the link, because a match can't change once it is made. The address of the page becomes the link, so loading the page again comes back to the match.
- A match keeps its filters, so the friend sees what they will play. **Play again** puts both in the same new match, whoever presses it first.
- A phone opens its keyboard only after a tap, so the countdown asks for one.
- Naming a structure a moment after the friend gives no point, but counts for the badges. Being cut short by a faster friend counts for nothing, and time running out counts as asked. Friend matches don't change the bests of Blitz.
- Blitz's answers so far are kept on the device (`radiordle_anatomy_match`), so that loading the page again goes on at the same structure.

### What it costs

The page asks the server every second during a Battle and every 2 seconds during a Blitz, instead of getting live updates. That was the plan for hospital networks, and it turned out to be enough for everyone: who gets a point is decided by the times, not by how fast the news travels, and the friend hears of it within about a second. So there is one way to test instead of two, and no live connection to pay for.

A Battle of 20 structures takes about 3 minutes, which is about 360 requests to Vercel and as many calls to the database. Each reads one small row. It is written only when something changed, and otherwise every 5 seconds for each player. On a local Postgres, 500 Battles at once took about 3 ms for each call. That server is not the live one, which is smaller and shared with the daily game. Vercel’s free plan includes 1 million requests a month, which is about 90 such Battles a day and nothing else, and a site that goes over can be paused. So the plan has to be checked before friend matches open. If they become a problem, Supabase Realtime can be added later, and the page then asks less often.

## 9. Build steps

The library steps need no site code and run in parallel. Until the final highlights are approved, the site is built with invented scans in the repo and draft marks on a local copy only.

### Library

| Step | Does | Done when |
| --- | --- | --- |
| L1 | Kishan downloads the scans, with their credits | Each scan has a complete record and looks normal |
| L2 | Claude builds the full structure list, 1,000 or more, with approve or leave out and a difficulty already picked for each | It includes every structure the downloaded labelled cases name |
| L3 | Kishan reviews the structure list and changes what looks wrong | Every structure is approved or left out, with a difficulty |
| L4 | Claude rebuilds the highlights from the approved list and compares them with the labelled cases | The 98% overlap check passes |
| L5 | Kishan approves the highlights | 1,000 are approved, the coverage goals are met, and the library is final |

### Site

| Step | Does | Done when | Effort |
| --- | --- | --- | --- |
| A01 | Put this plan in the repo without private details. Extend the stats guard to Anatomy | The guard fails if Anatomy touches an existing key | Extra high |
| A02 | The five database tables and their access rules | Player and tamper access tested on a local copy | Extra high |
| A03 | Library file, with check and upload commands | 100 marks build into one file, and incomplete ones are refused | High |
| A04 | Red and white theme, light versions of shared parts, Mode button | The daily and Featured Case look the same as before | High |
| A05 | Highlight layer in the viewer | Highlights stay in place while scrolling and zooming, on a real phone too | High |
| A06 | Typed answers and question order | Every name is tested as right, close and wrong, also with spelling mistakes | Extra high |
| A07 | Learn, with the green, yellow and red tracker | A full session works with the phone keyboard open | Extra high |
| A08 | Anatomy menu, filters, All structures and badges | Badge progress always equals the sum of the counts | Extra high |
| A09 | Streak | Yellow never ends a run | Extra high |
| A10 | Blitz | The next image is ready before the answer has finished showing | Extra high |
| A11 | Counts and badges in Save progress | Combined totals are never lower than on any device | Extra high |
| A12 | Friend matches: server side | The faster player wins in tests with slow, uneven and lost connections | Extra high |
| A13 | Friend matches: screens | Two real phones finish a Battle and a Blitz | High |
| A14 | Privacy page: counts, totals, matches and reports | Kishan approves the wording | High |
| A17 | Arrow first, smooth highlight, Learn more, and sets | The arrow never hides the structure, and a set stays on one scan while it scrolls on | High |
| A18 | More close answers with exact messages | Every name on a close list gets the right message, the same as in the matcher the list was made with | High |
| A19 | Review mode, and the live site’s code | A missed structure opens on its own scan and the game goes on afterwards. Outside Anatomy the code is the same as on `main` | High |
| A20 | Friend matches ready for many players | A shared address can start 100 matches, an update doesn’t disturb a match, and `friends_on` turns them off alone | High |
| A21 | Review mode without arrows, and highlights through the whole scan | A highlight stays for as long as its outlines go on, and the images a question shows are the same as before | High |
| A22 | Normal and Hard instead of three levels | Locked structures show up nowhere, and Kishan has approved which ones are Hard | High |
| A23 | Fluoro as its own scan type | Angiograms and contrast studies are under Fluoro in the games, Play a friend and Review, and no longer under X-ray | Low |
| A24 | Fair questions on large structures | The edge of a marked large structure shows from the start, naming anything at the arrow’s tip gets another try, and Blitz never offers it as a wrong choice | Medium |
| A25 | Friend matches after the first real games | Room code, Ready, names, a point off for wrong answers, Blitz of 1 to 3 minutes, and the end as two columns | High |
| A26 | The skeleton, and a faster feel | He grows with every right answer, falls with a miss, never helps with an answer and rarely speaks in a match. Every press shows its result in the next frame, also while an effect plays | High |
| A15 | Load the approved marks | Kishan approves the live upload, and the old tables are unchanged | Extra high |
| A16 | Test on real devices, then open | Kishan has played it on their phone and merges it | Extra high |

A12 and A13 can follow later without holding up the rest.
