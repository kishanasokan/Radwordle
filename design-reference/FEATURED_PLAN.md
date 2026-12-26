# Radiordle next launch: build plan for Claude Code

_Version 3, December 23, 2026. Adds progress sync (§9), archive additions (§10), the site redesign (§11) and an effort level for every chunk. Everything goes live together in C19._

> **Claude Code: read this whole file before any chunk.** It is the single source of truth for this launch. Where it and anything else disagree, this file wins. Then the screenshots in `design-reference/featured/screens/`, then the prototype source in `design-reference/featured/prototype/`. Older notes and mockups (`Ladder`, `Main`, `Desktop`, `EntryPoints`, `Popups`, `Results`, `ArchiveCalendar`) are rejected options and must be ignored.

Status checklist (each chunk PR ticks its own box):

- [x] C00 Plan in repo
- [x] C01 Stats guard
- [x] C02 Database (the tables are in the live database, still empty)
- [x] C03 Puzzle file reader and checker
- [x] C04 Ingest, upload and scheduling
- [x] C05 Image viewer
- [x] C06 Featured theme and shell
- [x] C07 Lab card
- [x] C08 Featured guess logic (daily untouched)
- [x] C09 Featured page, mobile
- [x] C10 Featured page, desktop
- [x] C11 Saving progress and results
- [x] C12 Featured results card
- [x] C13 Daily page changes
- [x] C14 Archive
- [x] C15 Popups
- [x] C16 Stats modal and recovery
- [x] S01 Combining rules
- [x] S02 Sync database and server routes. **Its migration isn't on the live database yet:** that waits for a backup and Kishan's approval (§4.4)
- [x] S03 Sync on the device
- [x] S04 Save progress page. **Kishan still has to look at** the page on a phone and on desktop, and approve its privacy text
- [x] S05 Google sign-in, tested with a stand-in for Google. **Since December 24 it is the only way to sync** (§9.1). **Still open:** the rest of Kishan's Google setup (§8, item 5), then signing in on real devices, and approving the privacy text. Sync can't be turned on before the setup is on the website
- [x] S06 Privacy page
- [x] A01 Organ system data (loaded in C17)
- [x] A02 Random puzzle and organ systems in the archive
- [x] D01 Quick speed fixes
- [x] D02 Tokens and shared parts
- [x] D03 Sound
- [x] D04 Header
- [x] D05 Daily game, desktop
- [x] D06 Daily game, phone
- [x] D07 Results, stats and the other pages
- [x] D08 Speed and smoothness check, before C18. **C18 runs `pnpm speed` once more**, because the design may still change after Kishan's review
- [ ] C17 Cases loaded and scheduled (Kishan)
- [ ] C18 Device and regression pass
- [ ] C19 Go-live PR (Kishan merges)

---

### Effort level for each chunk
Kishan's rule: **extra high** for anything that touches player data, game logic or sync, **high** for everything else. Start each chunk at its level.

| Level | Chunks |
|---|---|
| Extra high | C01, C02, C08, C11, C13, C16, C17, C18, S01, S02, S03, S04, S05, D05, D06, D07 |
| High | C03, C04, C05, C06, C07, C09, C10, C12, C14, C15, C19, S06, A01, A02, D01, D02, D03, D04, D08 |

C13 is extra high because it edits the file that holds the daily game loop. C17 and C18 are because they touch the live database and are the last check on players' stats.

### Order of work
A chunk starts only when everything it needs is merged. Its own section may add detail.

| Stage | Chunks | Waits for |
|---|---|---|
| 1. Safety and base | C01, then D01, S06 | nothing |
| 2. Look | D02, then D03, then D04 | going through the look's details with Kishan (§8, item 8) |
| 3. Featured Case | C02 to C12, in order | C06 and later need D02 |
| 4. Daily game | D05, D06, D07, then C13 | D03, D04 |
| 5. Around the game | C14, C15, C16, A01, A02 | A01 needs C02 and the reviewed list; A02 needs C14, D07 and A01 |
| 6. Sync | S01, S02, S03, S04, S05 | S01 needs C11; S03 needs D05 to D07, C13 and C16; S05 needs Kishan's Google setup |
| 7. Release | C17, then C18 with D08, then C19 | everything above |

Stages 3 and 4 can overlap.

## 1. What we are building

This launch has four parts: the weekly Featured Case (§3 to §8), progress sync between devices (§9), a random puzzle button and organ systems in the archive (§10), and a lighter, faster look for the whole site (§11). Sections 1 to 6 describe the Featured Case unless they say otherwise.

The Featured Case is a weekly puzzle beside the daily game. Every Sunday at midnight US Eastern, a new **Radiopaedia Featured Case** goes live at `/featured` for 7 days, then moves to the archive at `/featured/[n]`. Radiopaedia has given permission for the name and co-branding.

- The player starts with **the clue** (a short patient presentation) and **at least one picture**.
- They get **6 guesses** (the daily has 5). Guesses use the same autocomplete and the same green / yellow / red feedback as the daily.
- Each wrong guess (1–5) unlocks the next **stage**. A stage is a picture, a picture plus a hint, or a hint only. A lab panel can be added to any stage.
- Pictures are either a **single image** (radiograph, pathology slide, specimen photo) or a **stack** that scrolls like a PACS viewer.
- Featured Case stats, streak and progress are **completely separate** from the daily's.

## 2. Goals and limits (every chunk)

**Goal:** add everything in §1 to the live site without changing the daily game's rules, what it saves, or anyone's stats. The limits below apply to every chunk. **Sync has one exception, for `radiordle_game_day_*`, set out in §9.2.** It never writes the stats keys, and no player may lose progress (§9.9). The redesign changes how the daily game looks, moves and sounds, not its rules or what it saves.

### 2.1 Never touch
| Area | Limit |
|---|---|
| Player data in the browser | Featured code never writes or deletes any existing `radiordle_*` key: `radiordle_statistics`, `radiordle_archive_statistics`, `radiordle_game_day_*`, `radiordle_player_hash`, `radiordle_cookie_consent`, `radiordle_feedback_cooldown`, `radiordle_recovery_attempted`, the `radiordle_pid` cookie and the `radiordle_identity` IndexedDB. It may read the hash through `getOrCreatePlayerHash()` and read the daily stats for the archive page |
| Existing database tables and views | `game_results`, `puzzles`, `puzzle_schedule`, `hints` and every existing view: no schema change, and no insert, update or delete from featured code. `conditions` may only receive **new rows** |
| Daily scheduling | Featured code never calls `getPuzzleForDay`, `getTodaysPuzzle`, `createScheduleEntry` or `updatePuzzleLastShown`. The first two write to `puzzle_schedule` and `puzzles` when a day has no entry |
| Daily game code | `lib/gameLogic.ts` existing functions, `lib/localStorage.ts`, `lib/playerIdentity.ts`, `lib/statsRecovery.ts`, `lib/statsCalculation.ts` and the game loop in `components/GameClient.tsx` keep their behaviour. The only daily files that change are listed in §2.3 |
| `main` and the live site | No push or PR to `main` except C19. Claude Code merges chunk PRs into `feature/featured-case` only, after Kishan approves that step (§2.4). **Claude never merges anything into `main`, by any command,** and never changes the live website's settings. The live database may only receive a create-only migration, after a fresh backup and Kishan's approval of that step (§4.4). C17 live steps and the C19 merge are Kishan's |
| Cloudflare R2 | Write only new objects under `featured/`. Never list-and-delete, overwrite, rename or change settings of anything else in the bucket |

### 2.2 The repository is public
Anyone can read every file, branch, commit message and PR on GitHub.
- **Never commit** keys or `.env` files, the catalog CSV (it holds Radiopaedia's text), or case images.
- Puzzle content (`puzzles.json`) lives next to the images in Kishan's local folder, where the commands read it, so it isn't needed in the repo. Kishan is fine with future answers being readable, so naming one in a test or PR is not a problem.
- The local folder's path is `FEATURED_DATA_DIR` in `.env.local`.
- Tests and demos use invented cases (`__tests__/fixtures/featured/`), so they don't break when a puzzle is edited.

### 2.3 The only changes allowed to daily code
1. `getAllConditions()` in `lib/supabase.ts` reads in pages of 1,000 (C02). Supabase returns at most 1,000 rows per request by default. The list has 917 names and grows to 955 with the featured answers, so the daily's guess list would silently lose the end of the alphabet soon after. The result must be identical to today's for a list under 1,000.
2. Header buttons, the mobile menu, and the daily results card's animation and two new buttons (C13).
3. The archive page (C14) and a Daily / Featured switch in the stats modal (C16).
4. `/featured` in `app/sitemap.ts` (C09), CI branch filters (C01) and `CLAUDE.md` (C00).
5. For sync (§9): `GamePage` passes its existing `onGameStateChange` events to `SyncProvider` and may reload an unplayed game (S03); the stats modal, results card and archive read their numbers through `getDisplayStatistics()` (S03); one header button, one menu item and one line in the stats modal (S04); the privacy text (S06).
6. For the archive (§10): Another random puzzle on the archive results card (A02).
7. For the redesign (§11): layout, styling and sound calls in `GamePage`, `GameClient`, `DiagnosisAutocomplete`, `TopBar`, `ImageZoomModal`, the modals, and the About, Install and archive pages (D02 to D07).
8. The time at which the daily results card opens (D05), and when the annotated image and the home page's own data are downloaded (D01).
9. Where `app/layout.tsx` loads the two fonts from: `app/fonts/` in this repo, so a build never waits on Google Fonts. The fonts themselves must stay the same.
10. The lost stats fix, approved by Kishan on December 24, 2026: `lib/playerIdentity.ts` no longer puts an ID from the backups in localStorage, because the game page did that before `lib/statsRecovery.ts` had looked. The recovery does it once the server has answered, and keeps what was played in between.

If a chunk seems to need any other daily change, stop and ask Kishan.

### 2.4 Working rules
1. **Branches.** Integration branch: `feature/featured-case` (off `main`). Each chunk: branch `fc/NN-slug` (`fc/s01-slug` and so on for the S, A and D chunks) off the latest `feature/featured-case`, and a PR **into `feature/featured-case`**.
   **Approval for each step:** when the checks are green, Claude Code gives Kishan a short plain summary (what changed, what to try, anything that touches daily code or player data) and waits. Once Kishan approves that step, Claude Code squash-merges its PR. An approval covers one step only. If the PR changes after approval, other than resolving a conflict with no change in behaviour, ask again.
   **Nothing built here may reach live players before C19.** A normal visit or a finished game writes to whichever database the site is connected to. The browser tests therefore run on made-up data, with no database and no keys, and fail if anything tries to reach an outside address. Nobody plays on a preview site until it is known not to use the live database (§8, item 1).
2. **Green before every PR:** `pnpm lint && pnpm tsc --noEmit && pnpm test && pnpm e2e && pnpm build`. From C01 on, the stats guard must pass. Daily tests may only change where C13, C14 or a D chunk moves something, and that PR must say which.
3. **Migrations.** Write them as files under `supabase/migrations/`. They only create new things, and `scripts/check-migrations.mjs` checks that in CI. Apply one to the live database only as §4.4 says.
4. **Local work uses made-up data**, never the live database: `pnpm dev:fake` instead of `pnpm dev`, or `pnpm dev:phone` to play on a real phone on the same Wi-Fi. `pnpm e2e` uses the same data (`e2e/fixtures/fakeSupabase.mjs`). It accepts and throws away a finished daily or Featured Case game, runs the `sync_*` functions in a Postgres of its own (`e2e/fixtures/syncDatabase.mjs`), refuses every other write, and fails the run if one was tried. A chunk that needs more made-up answers adds them there.
5. **No new runtime dependencies** in the app bundle without asking (no DICOM, chart, animation or video libraries). Dev-only tools for scripts are fine: `sharp`, `@aws-sdk/client-s3`, `zod`, `tsx`, `csv-parse`.
6. **Respect `prefers-reduced-motion`** everywhere (see §6.9).
7. Keep each chunk to its own scope. If something outside it looks wrong, note it in the PR description instead of fixing it.
8. Prototype-only things that are **not** built: the "Restart demo" link, the `[Sample]` and `[contributor]` placeholder text, the hard-coded stats, the colour options board, the scanner sweep, the palette tweak and all non-purple palettes, and the "R" square (replace it with the Radiopaedia logo PNG Kishan provides, `public/radiopaedia-mark.png`).

## 3. Game rules (exact)

### 3.1 Day clock and release
- Reuse `lib/gameLogic.ts` day numbers: day 0 = Mon Dec 29 2025, America/New_York. Sundays are days where `day % 7 === 6`. Example: Sun Dec 6 2026 = day 342.
- The **live case** is the scheduled case with the greatest `release_day <= today`, **if** `today - release_day <= 6`. Otherwise there is no live case, and `/featured` shows the most recent case with a "New case on Sunday" note.
- Add these helpers with unit tests: `weekStart(day)`, `isFeaturedLive(releaseDay, today)`, `nextSundayDay(today)`, `msUntilNextSundayEastern(now)`. The results countdown must use Eastern midnight, not the device's local midnight (the prototype used local time; that was a shortcut).
- `?day=N` overrides today on `/featured` in development only, as the daily does.

### 3.2 Stages and unlocking
- Stage 0 is visible from the start. Stage *k* (1–5) becomes visible after *k* wrong guesses.
- What a stage contains comes only from the data: every series, the hint and every lab panel with `stage_order = k`, and every caption with `caption_stage_order = k`. There is no case-type field.
- A **caption** (study description or slide caption) has its own stage, the same as its picture's or later. A stage with only a caption behaves like a hint-only stage.
- A stage may be **empty**. The wrong guess still counts, the nudge plays and the toast shows, and nothing else appears: no ring, no picture switch. None of the 69 puzzles has an empty stage today, but the code must allow it.
- A case with all series at stage 0 is an "all open" case; that needs no special code.
- **Unlock sequence after a wrong guess** (mobile and desktop):
  1. 0 ms: the card for the guess just made nudges sideways (0.28 s) and the result toast appears (shown 2.6 s).
  2. At the same moment, with no wait: the new stage appears. New clue cards fade in as in §11.6 (0.22 s). The new path dot pops (0.5 s). An amber border marks the newest card.
  3. If the stage adds a picture, the viewer switches to it with a 0.34 s crossfade. A hint-only stage leaves the viewer on the picture the player had open.
- A correct guess ends the game: toast "Correct!", then the results card opens after 900 ms. The 6th wrong guess ends the game the same way.
- When the game is over, every stage (0–5) is shown, so players can review the whole case.
- When a stage adds several pictures (17 of the 69 puzzles have such a stage), the viewer switches to the first of them.
- **In code (C08):** `useFeaturedGame(featuredCase, conditions)` in `hooks/useFeaturedGame.ts` holds the guesses, the open stages and the picture on screen. Its `stages` never contain a locked stage. Its `stage` (0–5) is the number of stages the guesses opened, which is what `featured_results.stages_unlocked` wants. Take captions from `stages`, because a picture's own `caption` can belong to a later stage. Use the case number as the `key` of the component that calls it, so a new case starts a new game. Toasts, sounds and timing are the page's (C09).

### 3.3 Feedback
- Every guess is judged only by the daily's `checkAnswer(guess, answer)`, unchanged: `correct`, `partial` or `incorrect`. It compares the wording of the two names. **There are no per-puzzle exceptions**: no list of close, correct or wrong answers. That is Kishan's decision.
- Toast text, exactly: correct → `Correct!`; partial → `Close! You’re on the right track`; incorrect → `Not quite - try again`. No other in-game messages.
- Guess bar messages (from the prototype): `Please choose a diagnosis from the list`, `You’ve already guessed that`; the autocomplete empty state is `No matching diagnosis`; the counter reads `Guess N/6`, with ` · last guess` before the 6th guess.
- **Card colours by result:** each clue card belongs to a stage. Once the guess made while that stage was newest is judged, the card takes that guess's colour: correct `#407763`, partial `#f6d656` (text `#1a1a1a`), incorrect `#9e4a4a`. Cards not yet judged use `rgba(143,99,220,.3)`. This mirrors the daily's hint colouring.
- **Viewer ring colour** = the last guess's result: correct `#5a9d86`, partial `#e6c84f`, incorrect `#c4736b`, no guess yet `#5b4a86`.

### 3.4 Answers and the guess list
- The autocomplete uses the shared `conditions` table, the same list as the daily.
- A case's `answer` must match a `conditions.name`, ignoring capitals and outer spaces. Some existing names end in a space ("Hydatid cyst "); leave those rows alone. Kishan imports the 38 new names himself from `new_conditions.csv` (one `name` column), so they should already be there. The upload command compares trimmed and without capitals, adds a name only if it is still missing, and never updates one.
- `/featured` reads the list with `getAllConditions()`. The daily's list grows by those rows; that was Kishan's decision.

### 3.5 Results, streak and stats
- One result per player per case, saved to `featured_results` when the game ends.
- `played_live` = true when the game was **started** during the case's live week (so a Saturday-night game finished after midnight still counts).
- **Weekly streak**: consecutive live cases solved while live. Missing a week, or losing, resets it to 0. Archive plays count toward Played and Win % but never touch the streak. The daily streak is never read or written.
- Share text, exactly (from the prototype):
  ```
  Radiordle · Radiopaedia Featured Case #12
  🟥🟨🟩 3/6
  radiordle.org/featured
  ```
  Use `X/6` for a loss, with one square per guess made.
- **In code (C11):** `lib/featuredStorage.ts` saves the game and works out the stats.
  - **When a game starts:** when the page is opened for its first guess. Looking at the pictures in the live week without guessing doesn't start it. The player's own device says which day it is.
  - The stats are worked out again from all saved cases each time one is finished, by `workOutStatistics()`. The order in which cases were finished therefore doesn't matter: a Saturday game that ends after the next case was solved still joins the streak. C16 and S01 use the same function.
  - `getFeaturedStatistics()` gives the stats as of today, with the streak at 0 once a week has been missed. Don't read the key directly.
  - The streak counts weeks, so a Sunday on which no case came out ends every streak.
  - A result is sent as soon as the game ends, and once more 3 seconds later if that failed. `time_to_complete_seconds` is sent for a win only, as on the daily.
  - A case that was already finished opens on its results card, as on the daily, without sound or animation.

## 4. Data

### 4.1 Database (C02)
The complete SQL is `design-reference/featured/featured_schema.sql`, and `supabase/migrations/20261223230000_featured_case_tables.sql` is the same file. It has been run on a scratch copy of the live setup (Supabase's own Postgres 17.6 image, the live version) with all 69 real puzzles, and player, script and tamper access were each tested. New guess-list names are added by the upload command with the statement in `featured_conditions_template.sql`, not by a migration.

| Object | Purpose |
|---|---|
| `featured_cases` | One per case: answer, both vignettes and which one is the clue, status, `release_day`, `case_number`, full Radiopaedia citation, `storage_token`, `preview_path`, editor fields, `reviewed_at` |
| `featured_hints` | The 10 hint options per case; `stage_order` 1–5 on the ones used, null = unused |
| `featured_series` | One per picture: `picture_no`, `label`, `kind` (`stack`, `single`, `pathology`, `gross`), `stage_order`, `storage_prefix`, `slice_count`, `start_slice`, size, `caption` with its own `caption_stage_order`, and `source_*` fields (title, author, page, license, credit) when the image is not from this case |
| `featured_lab_panels` / `featured_lab_values` | Panels unlock as a block; values carry range and flag |
| `featured_results` | One per player per case; insert-only |
| views `featured_stats_by_case`, `featured_guess_distribution_by_case` | For "You beat N% of players" and first-solver |
| views `featured_stats_overall`, `featured_daily_activity` | Total players and activity by Eastern day, for Kishan in Supabase. Private: no key can read them. Own migration, `20261226010000_featured_activity.sql` |
| `featured_today()` | Eastern day number, used by row-level security |
| `featured_save_case(jsonb)` | Saves a whole case in one transaction. Service key only. Never changes status, release day, number or results |
| `featured_player_results(hash)` | One player's own results, for stats recovery (C16) |

Row-level security: players (anon key) can read a case and its parts only once `status in ('scheduled','retired')` and `release_day <= featured_today()`. Unused hints are never readable. A result can only be added for a released case, and can't be read back, changed or removed. The live project still gives `anon`, `authenticated` and `service_role` every right on each new table (checked December 23, 2026), so **every migration first revokes everything on its new tables, then writes out each `grant`**. The two stats views run with their owner's rights on purpose, so players see counts but never the rows. Supabase's security check flags that; don't change it.

Consequences for the code:
- `featured_results` can't be selected. Insert without `.select()`, and treat error `23505` (already saved) as success. Work out first-solver from `wins` in `featured_stats_by_case` before inserting.
- The live `conditions` table has only `id`, `name`, `created_at`. `CLAUDE.md` and the `Condition` type also mention `category` and `aliases`, which do not exist. Never insert or rely on them.

Origin values (`full_case`, `generated`, `mixed`) are editor-only and never shown to players.

### 4.2 Device storage (C11)
New keys only:
- `radiordle_featured_case_<caseNumber>`: `{ releaseDay, guesses: [{name, result}], startedAt, startedDay, finished, won, lastPictureNo, slices: {pictureNo: sliceIndex} }` (keyed by picture number, because re-uploading a case gives its series new ids). `releaseDay` was added in C11, so the stats can be worked out from the saved cases alone. `slices` holds only pictures the player has opened. A saved result never changes, and a tab with fewer guesses can't overwrite one with more
- `radiordle_featured_statistics`: `{ played, won, distribution: [6 numbers], weeklyStreak, bestWeeklyStreak, lastLiveSolvedRelease }`
- `radiordle_featured_prompts`: `{ featureSeen: bool, lastReminderCase: number, remindersOff: bool }`
- `radiordle_featured_looked_up` (C16): `true` once this device has asked for lost cases. In sessionStorage, `radiordle_featured_recovery_refused` stops it from asking again on the same visit after an error
- `radiordle_viewer_hint` (C05): `seen` once the zoom hint has shown. A device setting like the sound choice, not player data

### 4.3 The puzzle file (C03)
The 69 finalized puzzles are in one file, `puzzles.json`, in Kishan's local folder (§2.2). It is the only source for puzzle content. There are no `case.yaml` files and nothing is typed in twice. To change a puzzle, edit this file and upload the case again.

```
<FEATURED_DATA_DIR>/
  puzzles.json                       the 69 puzzles
  pathology_sources.json             source, license and credit for images from outside the case
  radiopaedia_featured_catalog.csv   extra citation fields, joined by catalog_n = column n
  new_conditions.csv                 the 38 names Kishan adds to the guess list
  cases/
    W01-c037/                        one folder per puzzle: week, then c + 3-digit catalog number
      01 MRI Axial DWI/              one folder per picture: 2-digit picture number, then label
        0001.jpg 0002.jpg ...        any names; natural sort order = scroll order
      02 MRI/
      upload.json                    written by the upload command; keep it
```

**Folder matching.** The case is matched on `c037` only, and the picture on its leading number only. The week prefix and labels are for people, so reordering weeks or a typo in a label breaks nothing. Two folders matching the same case or number is an error. Always show the label from puzzles.json. Eight labels were corrected after the folders were made (weeks 1, 26, 33, 36, 48, 51, 59 and 65), so a label can differ from its folder name. That is not an error or a warning.

**Fields** (one object per puzzle) and where they go:

| puzzles.json | Database |
|---|---|
| `catalog_n`, `title`, `rid`, `case_url`, `doi`, `case_author`, `citation` | same case; `title` → `radiopaedia_title`, `case_url` → `radiopaedia_url`, `rid` (text) → int |
| `week` | `case_number` when scheduled. `release_date` in the file is a preview: the real date is start Sunday + (week − 1) × 7 days |
| `answer` | `answer` |
| `conditions_name` | the exact existing guess-list row, or null if the name must be added |
| `clue.which`, `clue.origin`, `vignettes` | `clue_vignette`, `clue_origin`, `vignette_broad`, `vignette_narrow`. `clue.text` must equal the chosen vignette |
| `series[]` | `picture_no`, `label`, `kind`, `stage` → `stage_order`, `study_id`, `start_slice` (1-based as counted on Radiopaedia; convert, see §5). `slices` is the number of files in the folder. `skip_slices` lists `[from, to]` ranges to leave out (blank, table only, planning image, exact repeat, or a pass Kishan chose to leave out), counted from 1 in natural filename order, both ends included. `slices_kept` is what remains. `skip_slices` is used only by the upload and isn't stored in the database |
| `captions[]` | `caption`, `stage` → `caption_stage_order`, `origin`, on the series with that `picture_no`. At most one per picture |
| `hint_options[]` | all 10 rows of `featured_hints`; `stage` null = unused. `hints[]` is the used subset and must agree |
| `labs[]` | `panel` → `name`, `stage`, `values[]`. Ranges arrive as text: a number → `ref_low`/`ref_high`; anything else, such as `< 10`, → `ref_text`. Empty text → null |
| `changes`, `flags`, `difficulty`, `projected_success`, `empty_stages`, `key`, `study_caption` and other fields | ignored; never shown to players |

Origin values: `case` → `full_case`; `generated` and `mixed` stay as they are.
From the catalog CSV: `co_author_credit`, `study_ids` (numbers separated by `;`), `published` (`7 Dec 2025`) → `published_on`, `citation_full`, `category`, `domain`.
From `pathology_sources.json`, matched on `catalog_n` and the picture number (or the label if no number is given), for every series with `needs_source: true`: `title`, `author`, `source_page_url` → `source_url`, `license`, `license_url`, `credit` → `source_credit`, `rid` → the `source_*` columns. Other fields (`answer`, `shows`, `check`, `fit`) are notes for Kishan. The 20 chosen images are already in their `cases/` folders.

**Checks** (each message names the week, case, field and what to do):
- `answer` present; clue is `broad` or `narrow`; stage 0 has at least one picture; pictures are numbered 1, 2, 3… without gaps.
- Stages: pictures, captions and labs 0–5, hints 1–5, at most one hint per stage. A caption is never earlier than its picture. **An empty stage 1–5 is allowed** and only listed as a note.
- `single`, `pathology` and `gross` folders hold exactly 1 image; `stack` holds 2 or more.
- The image count matches `slices` (a warning, but an error when the series has `skip_slices`, because the ranges would then remove the wrong images).
- `skip_slices` ranges are in order, don't overlap and stay within 1 to `slices`. `slices` minus the skipped images equals `slices_kept`. A `stack` keeps 2 or more.
- Every `needs_source` picture has a source page, license and credit. A license with ND terms, or with NC terms that isn't Radiopaedia's own, stops that case until Kishan confirms, by adding `"license_confirmed": true` to that entry in `pathology_sources.json`.

### 4.4 The database
Kishan decided on December 23 that the new tables go into the regular database, the one the live game uses, and not into a separate test project. They are all new, and nothing on the live site reads them before C19. That decision covers **adding** tables, views and functions. It doesn't cover changing or deleting anything that is already there, or adding rows to existing tables.

**Applying a migration** (C02, S02 and A01, once each):
1. Run the file on an empty local database first, after `design-reference/featured/local_database_setup.sql`, which builds the daily tables there. Test it there. Use the Docker image `supabase/postgres:17.6.1.063`: it is the live version and has the same roles and default rights, which plain Postgres doesn't.
2. `scripts/check-migrations.mjs` passes in CI.
3. Kishan confirms a fresh backup exists and approves applying that exact file.
4. Apply it in one transaction. Compare the existing tables, views, access rules and grants before and after: nothing may differ.

**While building:**
- `pnpm dev:fake` and `pnpm e2e` run the site on made-up data (§2.4, rule 4).
- Scripts read `.env.featured.local` (a local database) by default and `.env.featured.live` only with `--live`. They print the database address first, and `--live` asks the person to type `live`.
- Until C17, no script writes to the live database. That includes new names in `conditions`: the live daily shows them within a minute.

Never develop against the live database.

## 5. Image folders, upload and scheduling (C04)

### 5.1 How a picture gets from a folder to the page
1. Kishan puts images in the numbered folder (§4.3).
2. `pnpm featured:upload` checks, resizes, renames, uploads to Cloudflare R2, and saves the case row by row in the database.
3. The database holds only the folder path and the image count: `storage_prefix = featured/c037-x7k2p9/01-mri-axial-dwi/v1`, `slice_count = 34`.
4. The site builds each address from those two values. It never lists a folder (R2 public buckets can't be listed):

```ts
// lib/featuredImages.ts, the only place that builds image addresses
export const IMAGE_BASE = 'https://images.radiordle.org';
export const sliceUrl = (prefix: string, i: number) => `${IMAGE_BASE}/${prefix}/${String(i).padStart(4, '0')}.webp`; // i = 0 … slice_count - 1
export const thumbUrl = (prefix: string) => `${IMAGE_BASE}/${prefix}/thumb.webp`;
```

Dragging raw folders into the Cloudflare dashboard is **not** supported: names, sizes and the count would not match the database.

### 5.2 Image processing
- Accept PNG, JPG or WebP, in natural filename order. Ignore `source.json`, `.DS_Store` and other non-image files. Apply EXIF rotation.
- **Order:** remove `skip_slices` first, then crop, resize, thin stacks over 150, and pick the start image. Skipped images don't count toward the crop box or the 150. The files in Kishan's folder are never changed.
- **Crop** uniform black borders. Work out **one crop box for the whole series** (the union over all slices), so the anatomy doesn't jump while scrolling. All slices in a series must end up the same size; if source sizes differ, pad to the largest with black.
- **Resize**, never upscaling: stacks to 768 px on the long edge; `single`, `pathology` and `gross` to 1600 px, because players zoom into them. Convert to WebP quality 80, strip metadata.
- **Stacks over 150 images** (46 of the drafts had one): keep 150 evenly spaced, always including the first and last of the slices left after `skip_slices`.
- `start_slice` counts from 1 in the original folder, before anything is skipped. Convert it to the nearest image that is still there, counted from 0. Null stays null in the database and means the middle of the final set (`startIndex` in `lib/featuredImages.ts`).
- `thumb.webp` (160 px) per series, from the start image. One `preview-v<N>.webp` strip per case for the popups (up to 16 square frames of 240 px side by side, so width ÷ height is the number of frames). It shows the first stack on stage 0, or the first picture there if there is no stack (`previewPicture`), so it spoils nothing.

### 5.3 Upload
- Path: `featured/c<NNN>-<token>/<NN>-<label-slug>/v<N>/<0000>.webp`. The token is 6 random characters, made once per case and kept in `upload.json`. It stops people finding next week's images by guessing the address. `upload.json` also stores each folder's content hash and version, so a local database and the live one share the same images. The hash covers the images, `skip_slices`, `start_slice` and the processing settings, so changing a range makes a new `v<N>` even when no file changed. A new label alone keeps the old address. If `upload.json` is lost, the token comes from the database and the images go to the next free `v<N>`.
- S3 API with `@aws-sdk/client-s3`: endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, region `auto`. `.env.featured.local` and `.env.featured.live` (§4.4) each hold `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. The R2 key needs Object Read & Write on that one bucket. Send `Content-Type: image/webp` and `Cache-Control: public, max-age=31536000, immutable`, 8 at a time, retrying failures.
- Unchanged folders are skipped. Changed images go to a new `v<N>`; existing objects are never overwritten or deleted. Every upload carries `If-None-Match: *`, so R2 itself refuses to replace a file, and the R2 module accepts only names of Featured Case images and has no delete.
- **A local database still shares the live image storage,** so without `--live` the upload asks the person to type `upload` first. For a test with no Cloudflare at all, add `R2_ENDPOINT` and `IMAGE_BASE` to `.env.featured.local`; both must be on this computer. Without `--live`, a database that isn't on this computer is refused.
- **Order matters:** upload every image, then fetch the first, middle and last address of each series from `images.radiordle.org` and expect 200 and `image/webp`, and only then add a missing guess-list name and call `featured_save_case`. An interrupted upload therefore never leaves a broken case in the database.
- `reviewed_at` is the time of saving, because Kishan has already reviewed every line of `puzzles.json`. If the file's text for a scheduled or released case differs from the database, print the differences and ask before saving. A case that hasn't changed isn't saved again. `condition_description` and `editor_notes` aren't in the puzzle files, so whatever the database holds stays.

### 5.4 Commands (in `scripts/featured/`, wired in `package.json`)
`<which>` is a week (`W01`), a case (`c037`), or `all`.

| Command | Does |
|---|---|
| `pnpm featured:check <which>` | Reads everything, changes nothing. One line per case: ready, or exactly what is missing |
| `pnpm featured:upload <which> [--live]` | Check, process and upload images, verify, add the answer to `conditions` if it is missing, save the case. `all` skips cases that aren't ready and lists them at the end |
| `pnpm featured:schedule --start YYYY-MM-DD [--live]` | Gives every uploaded case its Sunday and number from its week. The start must be a Sunday that hasn't passed. Shows the full list and asks before saving. Never moves a case that is already released. Once one is, the start must stay the date it was counted from, so later batches keep their weeks; a case whose Sunday was missed is listed and left out |
| `pnpm featured:unschedule <which> [--live]` | Back to draft; only before its release day |
| `pnpm featured:status [--live]` | The next 8 Sundays and their cases; warns if any of the next 4 is empty |
| `/featured/preview/<week>` | Development-only page (404 in production) that plays an unreleased case with the service key, on the server. It takes a week or `c037`, and reads the local database unless `?live=1` is added. |

## 6. Design spec

**Read §11 with this section.** §11 decides surfaces: colour fills, borders, shadows, blur, background, button style, header size, motion and sound. This section decides Featured Case layout, content, order and wording. Where a value below or in the screenshots shows glass, blur, glow, gradients or the old full DICOM layer, use §11.2 instead. The lab card's own colours (§6.8) stay.

Match `design-reference/featured/screens/*.png` for content and order, and `design-reference/redesign/Featured.dc.html` and `FeaturedMobile.dc.html` for the look (Kishan approved them on Dec 23). Take exact values from the prototype source (file named in each chunk). **The redesign prototype is a simplified sample:** anything written in this section that it doesn't draw, such as the play button, full lab groups, image credits or the new-image dot, still gets built. Fonts stay **Baloo 2** (headings, buttons) and **Inter** (body).

### 6.1 Colour tokens (`[data-mode="featured"]`)
| Token | Value |
|---|---|
| Page background | Flat `--ground`, `#140b28` (§11.2) |
| Scan layer | Desktop: the light side rulers and labels from §11.2, in lavender. Phone: none |
| Header | Solid `--bar` with a `--bar-line` border, no blur (§11.2) |
| Sub bar | Flat `--case-bar`, `#5a369f` (approved prototype) |
| Entry overlay and wipe (§6.9) | Flat `--wipe`, `#3a1f6b`. The way back to the daily: `--wipe-back`, the daily's `#050a1b` |
| Clue card, not yet judged | `rgba(143,99,220,.3)`, border `1px rgba(255,255,255,.1)`, radius 12 |
| Result colours | correct `#407763`, partial `#f6d656` (dark text), incorrect `#9e4a4a` (same as daily) |
| Progress path | track `rgba(255,255,255,.12)` 2 px; fill `linear-gradient(90deg, #3f8a74, #5fc2a2)`; open dot `#5fc2a2`; current dot `#fbbf24` with `0 0 0 3px rgba(251,191,36,.35)`; desktop stubs `rgba(95,194,162,.6)`, current stub `#fbbf24` |
| Submit button | `linear-gradient(#fbbf24, #f59e0b)`, text `#000`, glow `rgba(245,158,11,.45)` |
| Desktop "Daily puzzle" button | same amber gradient, text `#000`, border `1px solid rgba(251,191,36,.6)` |
| Mobile "Daily" button | amber button (§11.2) |
| "See results" button | `linear-gradient(90deg, #8a5ad8, #b18cf0)`, text `#1a0d30` |
| Selected study box (desktop) | `linear-gradient(#8f63dc, #6a3fb0)`, border `#c4a6f5` |
| Menu panel | `rgba(36,20,64,.92)` + blur; Archive and Install items `#fbbf24` |
| Text muted | `#b9a8d9`, citation `#a995cc`, links `#c9b2f5` |

### 6.2 Header
- **Mobile** (Featured page): 52 px solid bar (the daily's is 64 px; lower here to leave the hints more room: Kishan, Dec 24): menu button (left), wordmark centred (icon 34 px + "Radiordle" Baloo 800 23 px), amber **Daily** button (right). The sound button is on the "What's the Diagnosis?" line (§11.3). Then a 26 px purple sub bar: Radiopaedia mark (14 px, on a small white tile), "Radiopaedia Featured Case", "·", "#12" (Baloo 700 13 px).
- **Desktop** (Featured page): 72 px solid bar with the same buttons as the daily (§11.3): left Archive (amber text), Stats, Save progress; wordmark centred (icon 46 px + 30 px text); right sound, About, Feedback, **Daily puzzle** amber button. Then a 36 px sub bar (15 px text).
- Mobile menu items, in order: Archive (amber, with icon), Save progress, Install (amber), Stats, About, Feedback. Stats before the game ends shows the toast "Your stats will appear once you finish the case".
- **In code (C06):** every Featured page puts its content in `components/featured/FeaturedShell.tsx`, which has the theme, header, scan layer, feedback popup, that toast and the entry overlay. Pass `onStats` once the case is finished. It must be the page's outermost element, so that `globals.css` also turns the space around the page, the popups and the cookie banner purple. C09 filled the frame at `/featured`.

### 6.3 Mobile Featured page (file: `Challenge.dc.html`; screen `01`)
Top to bottom, 20 px side padding, 350 px content width on a 390 px phone (fluid on other widths):
1. **Picture path** (32 px tall): one step per **picture** series in data order (hints never appear here). Open steps: dot + the study in short, as radiologists write it: XR, CT, MR, US, NM (600 11 px Inter). The full name is on the picture. Locked steps: a 16 px lock icon with "After 2" under it, the guess that opens it, and **never the picture's name**; screen readers hear "Locked, unlocks after guess 2". From 640 px there is room for full names and "After guess 2" (Kishan, Dec 24). Current step: amber dot 12 px, white label. The fill line runs to the last unlocked step (`transition: width .45s`). Tapping an open step shows that picture. For an all-open case the steps are the series names and all are open.
2. **Viewer**, 5:4, full content width (§6.6), so the clues have room. Then the "What's the Diagnosis?" line with the sound button.
3. **Clue bubbles** (scroll, no visible scrollbar), **newest first**, one per stage, numbered 1–6: that stage's clue, hint, labs and captions together, or "New image: CT chest" when it only adds a picture. A bubble takes the result colour and icon of the guess made after it. **Under 640 px it doesn't say "You guessed …"**, so the hints get the room (Kishan, Dec 24). The names aren't listed anywhere else either: the guess bar's list says "Already guessed" beside them. No blank bubbles on phones. Text 15 px / 1.38.
4. **Footer** (pinned, fades from transparent): guess bar (§6.7) while playing, or a "See results" button when over. **No credit, citation or source line appears while playing.** Once the game is over, the citation line (10 px) shows under the "See results" button: `Case courtesy of <author>, Radiopaedia.org, rID <rid>`, linked to the case. This matches the daily, which shows its citation only in the results card. The prototype shows the line during play; ignore that.
- Toast: centred, 104 px above the bottom, 14 px bold, result colour.
- Full screen: tapping expand opens a black overlay with a close (×) button top right, the viewer at full width, and chips for the open series below (only if more than one). The zoom hint "Drag to scroll · pinch or double-tap to zoom" shows **once per device**.
- **In code (C09):** `components/featured/FeaturedGame.tsx` is the page, made of `PicturePath`, the viewer, `ClueList` and `GuessBar`. `app/featured/renderCase.tsx` loads a case for `/featured`, `/featured/[n]` and the preview route.
  - The page fits the window and only the clues scroll. On a low screen the picture gives up height first, so the newest clue keeps its room.
  - A stage with nothing in it gets no bubble until a guess is made on it. The page scrolls to the last guess when the case ends.
  - `/featured` shows the newest case that is out. When no case is live this week, that is the last one, with the line "New case on Sunday". Before the first case it is a 404.
  - From 640 to 1023 px the same parts sit in one column and the page scrolls. From 1024 px it is §6.4.
  - `FeaturedResultsModal` is §6.5. Saving is in §3.5.
  - In development, `/featured?day=N` shows the page as of that day. The invented cases use pictures drawn by `/dev/featured/images`.
  - `FeaturedShell` uses `usePhoneKeyboard` (§11.5), so the page fits what the keyboard leaves. The header, the purple bar, the path and the title line then make way.

### 6.4 Desktop Featured page (file: `ChallengeDesktop.dc.html`; screens `02`–`04`)
- Two columns, centred, 40 px gap. Left: viewer 650 px; under it the **study row**: **a line that connects the boxes** (22 px tall: one 12 px dot above each box, a line through the dots, and a short stub down to each box), above one box per picture series (58 px tall, radius 14, 10 px gap). The line and dots are teal up to the last unlocked box, amber for the open one, and outlined after that; the fill grows over 0.45 s. Open box: label (Baloo 700 16) and nothing else (no image count: Kishan, Dec 24); a small yellow dot `#f6d656` marks a newly unlocked box until it is opened. **Locked box: dashed 2 px border `rgba(255,255,255,.16)`, bg `rgba(255,255,255,.03)`, a lock icon and when it unlocks: "After guess 2".** The number is the picture's stage. It never names the picture, because that would be a hint (Kishan, Dec 23).
- Right column (520 px): "What's the Diagnosis?", then **six bubbles, oldest first**, one per stage and numbered 1–6 (16 px text). Each holds its stage's clue, hint, labs and captions, or "New image: …" when it only adds a picture. Each guess shows inside the bubble it was made after, in its result colour, so there are no separate guess pills. Stages not yet reached are blank dashed bubbles with only their number. Then the guess bar. A bubble with text never shrinks below its text; only blank ones shrink, and the list scrolls if a long lab card doesn't fit. After the game only, the citation line with `CC BY-NC-SA 3.0` shows below the guess bar.
- Toast at the top of the viewer column, just below the picture's name.
- **In code (C10):** the same `FeaturedGame`, laid out as two columns from 1024 px, with `StudyRow` in place of `PicturePath` and the second list in `ClueList`.
  - The picture is a square of `min(49vw, 650px, 100vh − 242px)`, so a lower window makes it smaller, down to 640 px high. Below that the page scrolls. The right column is as tall as the picture and the study row together, so nothing moves during a game.
  - A box is as wide as the number of pictures allows, down to 70 px. Its text goes by its own width, and long names take up to three lines. The yellow dot is only for pictures a guess opened (`isNew` in `useFeaturedGame`).
  - Where the scan layer's labels would touch the game, between 1330 and 1419 px wide in a tall window, they are left out. The rulers stay.

### 6.5 Featured results card (file: `ChallengeResults.dc.html`; screens `01`, `04`, `08`)
Opens as a modal (backdrop `rgba(6,3,14,.86)` mobile, `.82` desktop). Width 358 mobile, 560 desktop. Order (spacing as in §11.9):
**Answer first** (Kishan, Dec 24, replaces the order in the screens):
1. Kicker "Radiopaedia Featured Case · #12"; close (×).
2. "Solved in 4 of 6", or "Game Over · The answer was".
3. The answer as the headline (white, Baloo, 40 px desktop, 32 px phone), and the citation in italics.
4. **One row of six squares**: result colour with its icon, and under each the stage it was guessed at (labels from series labels, `Clue` for a stage with only a hint or caption, `Labs` for a labs-only stage; none for an empty stage). Unused squares are `rgba(255,255,255,.1)`.
5. A light box: "You beat N% of players on this case" (from the view), or "N% of players solved this case" on a loss.
6. In the same box, Played, Win %, Weekly streak and Best streak in one row with thin dividers.
7. In the same box, guess distribution 1–6; this game's row is green.
8. "Next case in 2 days, 11 hours" goes below the links of item 9, on phones too. It counts down to the next Sunday 00:00 Eastern, and shows hours and minutes on the last day.
9. **Share** (amber), **Copy** (quiet) and **Full case ↗** (lavender, opens `radiopaedia_url` in a new tab). On desktop, Share is full width with Copy and Full case side by side below it. On phones, Share and Copy share a row and Full case is full width below. Then two quiet text links under a divider: **Daily puzzle →** and **Archive →**.
10. Credits for every picture with `source_*` fields: its `source_credit` line, linked to `source_url`, with the license linked to `source_license_url`. Open licenses require this; never hide it.

**Reveal animation:** the answer is there at once, the squares flip in one by one (70 ms apart), and from 120 ms after the last one the light box, the buttons and the links rise in (0.36 s, 80 ms apart). Stat numbers show at once and the distribution bars grow, using the times in §11.6. Reduced motion: everything appears at once.

**In code (C12):** `components/featured/FeaturedResultsModal.tsx`, with `GuessPath`, `NextCaseCountdown` and the shared `StatRow` and `GuessDistribution`.
- There is room for one short word per square, so "CT Axial C+ arterial phase" becomes "CT", a pathology slide "Slide" and a photo "Photo". A stage with several pictures is named after the first.
- The rest of the card starts to rise together with the path, not after it, so the whole reveal stays near the 1 second of §11.6. A case finished on an earlier visit opens without it.
- The "You beat N%" line is in a box of the `--panel-2` shade, like How You Compare on the daily card. It says "Not enough data yet" until at least two players have finished the case, because the player's own game is counted too.
- **Changed after Kishan’s review (Dec 24):** the answer is white, not lavender, "You beat N%" is above the stats, and the stats and guess distribution are in one light box (`.on-white` in `app/globals.css`), so the card isn’t all purple. The stats popup uses the same parts (`FeaturedNumbers.tsx`) and stays as it was.
- "Couldn’t copy" shows on the Copy button when the browser refuses. `lib/share.ts` has the share text and the copying.
- A credit that names its license links those words to the license, and the words before them to the source.

### 6.6 Viewer (file: `Viewer.dc.html`)
- `StackViewer` (kind `stack`): wheel, vertical drag, slider rail on the right (mobile) or scrub bar along the bottom (desktop), arrow keys / PageUp / PageDown, cine play button (~12 fps), slice position remembered per series. Starts on `start_slice` or the middle slice. Throttle to animation frames and use relative pointer movement (the site sets `html { zoom }` on desktop).
- Slice counter "Im 34/120" **fades in while scrolling and fades out 1 s after**.
- Series label top-left in a monospace 11 px font (e.g. "CT chest, lung window").
- `SingleImage` (kinds `single`, `pathology`, `gross`): the same frame, no rail or counter, tap or expand to zoom.
- Expanded view: pinch, double-tap and wheel zoom, two-finger pan, drag still scrolls slices. On a stack the wheel keeps scrolling, so zooming there is a double-click, a trackpad pinch or Ctrl + wheel. While zoomed in, dragging with a **mouse** moves the picture.
- One click of a mouse wheel is one image. A drag needs 3 to 8 px per image, less in a longer stack.
- Preloading: the starting slice first, then outward, 6 requests at a time, with a thin progress bar. Fetch a series only when its stage unlocks. Decode with `img.decode()` before swapping. No sprite sheets.
- **In code (C05):** pages use `PictureViewer`, which picks the right viewer, and put it in `FullScreenView` for the full-screen view, with the buttons for the other pictures as its `footer`. The page keeps each picture's slice (`startIndex` at first). `/dev/viewer` shows it all with generated pictures.
- `touch-action: none` on the image only. Screen-reader label: "<label>, image 34 of 120. Use arrow keys to change slice."

### 6.7 Guess bar (file: `GuessBar.dc.html`)
Off-white pill containing the input ("Diagnosis…") and the amber Submit button. Dropdown opens **upward**, purple `rgba(29,16,54,.96)` with border `rgba(177,140,240,.5)`, up to 8 matches (scrolls past 232 px), substring match, keyboard navigation as in the daily's `DiagnosisAutocomplete`. Already-guessed names are marked "Already guessed" and can't be picked. Label above: `Guess N/6`.

### 6.8 Lab card (file: `LabPanel.dc.html`; screen `08`)
Grouped by panel (uppercase 11 px panel name). Each row: test name; value in large type, coloured teal when normal, blue `↓` when low, red `↑` when high; unit; range text under it in small type; a slim track with the normal zone shaded and a dot at the value. Text-only results (e.g. "Pending", "E. coli") show as a plain row with no track.

**In code (C07):** `LabPanel` takes all the panels of one stage and draws one card. It keeps its own dark surface, so it reads the same inside a green, yellow or red bubble. The normal zone is always the middle of the track, and a result far outside it sits at the end. `lib/labs.ts` decides low, normal or high:
- It uses `ref_low` and `ref_high`, or a `ref_text` that is only a limit, such as `< 10`. Any other `ref_text` is shown as a note under the row, or as "Ref: …" when there is no track, and never used to judge a result.
- A result such as `<2` gets a color only when the range settles it. When it could be either, it stays white.
- A `flag` in the database wins over the range. The upload doesn't write one.
- Units typed on a plain keyboard are shown properly: `x10^3/uL` as ×10³/µL.

`/dev/labs` shows it with invented results.

### 6.9 Motion summary
| Moment | Animation | Time |
|---|---|---|
| Going to `/featured` from the daily, or back with a **Daily puzzle** link in the header or on the results card (Kishan, Dec 24: "as smooth as possible", and the quick speed both ways) | A circle grows from the link until it covers the page (`cubic-bezier(.5,0,.5,1)`), purple on the way there and navy on the way back; then navigate; it fades out once the next page is drawn | 260 ms, fade 140 ms |
| `/featured` opened any other way | Purple overlay fades out | 500 ms |
| Wrong or close guess | The card for that guess nudges; toast | 280 ms; 2.6 s |
| Stage unlock | see §3.2 | no delay, 220 ms fade, amber border on the newest card |
| Picture switch | Crossfade from 12% opacity and 1.02 scale | 340 ms |
| Results card | see §6.5 | |
| Daily results card | see §11.6 (D07) | |
Under `prefers-reduced-motion: reduce`: no wipe (navigate at once), no shake, fades of 120 ms at most, numbers shown final.

### 6.10 Daily page changes (files: `DailyMobile.dc.html`, `DailyDesktop.dc.html`, `DailyResults.dc.html`; screens `05`, `06`, `08`)
- **The header itself is §11.3 (D04).** C13 adds the Featured Case button to it.
- **Mobile header:** the right button becomes **Featured Case** (purple gradient, Baloo 700), with a 10 px yellow dot (`#f6d656`) while this week's case is unplayed. Archive moves into the menu as the first item (amber).
- **Desktop header:** right: **Featured Case** purple button with the same dot. No number (Kishan, Dec 24).
- Clicking Featured Case runs the purple wipe (§6.9).
- **Daily results card:** keeps everything it has, gets the §11.6 reveal in D07, and in C13 gets two text links at the bottom under a divider: **Featured Case →** (purple, with the same dot; Kishan, Dec 24) and **Archive →** (amber).
- Nothing about what the daily saves changes.
- **In code (C13):** `hooks/useFeaturedLink.tsx` has all of it: `action` for `TopBar`, `cardLink` for the results card, `link` for any other link to `/featured`, and `isLeaving`, so that no popup opens during the wipe. The popups (C15) use its `link`. The archive page's button stays a plain link, without the wipe or the dot (Kishan, Dec 24). `components/ui/TextLink.tsx` is the text link with an arrow.
  - The daily and archive day pages get the newest released case from `getNewestCase()`. **While no case is out, or when it can't be read, there is no button and no Featured Case link**, because `/featured` is a 404 until the first Sunday.
  - The dot stays until the case is finished, so it also shows on a half-played one (Kishan confirmed, Dec 24). In a week without a new case there is no dot. The player's device decides that, because an archive day can have been made up to weeks before it is opened.
  - From 768 px the button says "Featured Case", and "Featured" below that.
  - `hooks/useWipeLink.tsx` is the wipe itself, for both ways. **It lagged on Kishan's phone (Dec 24), so keep it this light:** the circle is 512 px and only scaled up, so nothing is drawn again while it grows; it is added outside React, so the game isn't drawn again before it starts; a flat colour takes its place before the next page opens, and only fades once that page has been drawn. `pnpm dev` shows a still colour for a second or more on the first click, while it builds the next page. Judge the speed on a production build.
  - The results card's link has the wipe too. A new tab (Ctrl or Cmd click) and reduced motion skip it.
  - `/featured` is not downloaded with the daily. It is fetched when the pointer, finger or keyboard focus reaches a link to it, so it is ready when the purple has covered the page.

### 6.11 Archive (files: `Archive.dc.html`, `ArchiveDesktop.dc.html`; screens `05`, `07`)
**This is the full archive redesign Kishan approved.** Its layout and content stay exactly as below. Only the surfaces change to the new look: flat fills, 2 px borders, pressed buttons, no blur or glow (§11.2), and the header from §11.3. The redesign prototype doesn't draw it.
- **Mobile:** back button, "Archive" title, filter tabs **All / Daily / Featured Case**, the line "Daily 212/341 · Featured Case 10/12", weekday header Sun–Sat. Then one section per week, newest first: the date range ("Nov 29 – Dec 5"), a purple banner "Radiopaedia Featured Case · #12" with a status pill (Play / ✓ 3/6 / Missed), and a row of 7 day tiles (day number plus Won, Lost or Today; unreleased days are plain numbers). The Daily filter hides banners; the Featured Case filter hides day rows.
- **Desktop:** header with "Daily puzzle" (back) left and "Featured Case #12" right. Left sidebar: "Archive", two stat tiles (Daily 212/341, "84% won · streak 17"; Featured Case 10/12, "8 solved · weekly streak 3"), the same three filters, a card for today's daily ("Review Day 341" / play) and a card for this week's case ("Play Case #12" or "Review Case #12"), and a legend (Won, Lost, Not played, Featured Case). Main area: month navigation (‹ › and a row of month chips) and **two months side by side**, each a Sun–Sat calendar with an extra **Case** column holding that week's case tile (#10, Missed / 3/6 / Play). Weeks before the first case have an empty Case cell.
- **As built (C14):** the phone layout is used under 1024 px. From 1024 to 1279 px the two months are stacked, the later one first. A tile opens its puzzle at once; the prototype selected it first and opened it from the sidebar. "Missed" is a case played and not solved, and an unplayed old case says "Play". The numbers count finished games. Today's tile says "Today" until it is finished, then its result, and keeps its amber border. The month chips are those of one year, plus the last month before it and the first after it, so the row never grows. Before the first case comes out, everything about cases is left out. Picture types aren't shown, because the plan doesn't name them and they would give away pictures that are still locked.
- **Changed after Kishan’s review (Dec 24):** a case not played yet has the dark middle of an unplayed daily and the purple outline. A finished one, solved or missed, is filled with purple. From 1024 px the calendar’s columns slide for 220 ms when the filter changes, and not at all under reduced motion. Kept as built: tiles open at once, "% won" counts every finished daily, no picture types, the strips. Not wanted: a "Continue" label and a month menu on phones.
- Daily days still open `/archive/[day]`; case tiles open `/featured/[n]`. Read-only: the archive writes nothing.

### 6.12 Popups (file: `Popup.dc.html`; screen `05`)
Built on the existing `ModalShell`. At most one per visit, never over the cookie banner or another modal, never on a first-ever visit.
- **Feature popup** (once per device): looping preview strip at the top (CSS `steps()` animation, paused under reduced motion) with the series label and "Im 42/120" overlay; kicker "NEW ON RADIORDLE"; title "Radiopaedia Featured Case"; body "Each week we feature a full, challenging, real-world case from Radiopaedia. Scroll through the imaging, read the clinical clues, and make your diagnosis in six guesses."; small text "It runs alongside the daily puzzle with its own stats, so your daily streak isn’t affected."; button "Play Featured Case #12"; link "Not now". Shown right after the player closes today's daily results, or on landing if they already finished today.
- **Sunday reminder** (each new case, if not turned off, skipped in the week the feature popup shows): shown when the player arrives, before the daily, or else after its results; title "This week’s Featured Case is here"; body "Case #12 is a new, challenging case from Radiopaedia, with scrollable imaging and clinical clues." plus " You’re on a 3-week streak." only when the streak is 1 or more; button "Play Case #12"; "Not now"; link "Turn off weekly reminders" (toggles to "Weekly reminders off · Undo"). It names no picture of the case (Kishan, December 24).
- All rules live in one tested hook `useFeaturedPrompts()`.
- **In code (C15):** `GamePage` calls the hook and shows `components/featured/FeaturedPopup.tsx`. `getCaseIntro()` in `lib/featured.ts` reads what they say on the server. `ModalShell` has a `flush` option for a picture that reaches its edges. Kishan reviewed the choices below on December 24.
  - The reminder comes half a second after arriving at a daily that isn't finished. It leaves a player alone who is already in the guess box, has guessed on this visit or has something else open, and then comes after the results. On a connected device it first waits for sync, because the case can have been played on another one.
  - Both popups can come half a second after the player closes today's results. A finished daily opens on its results, so that is also the moment for someone who comes back later that day.
  - "Never on a first-ever visit" means that the player has finished at least two dailies.
  - There is no popup once this week's case has been opened, or in a week without a new case. A player who opened or finished a case before ever seeing the feature popup gets reminders only.
  - The Featured Case side of the Stats popup has a "Weekly reminders" switch, so they can be turned back on.
  - A popup counts as seen when it appears. When that can't be saved, none is shown.
  - The button is purple, as everything that leads to the Featured Case (§11.2), and runs the purple wipe.
  - The strip's image number moves with it. A single picture stands still and has no number. Under reduced motion the strip is paused halfway.

## 7. Chunks

Each chunk lists: **Read**, **Build**, **Done when**, and the **kickoff prompt**. The general kickoff (paste, then the chunk line):

```
We're building the next Radiordle launch.
Read design-reference/FEATURED_PLAN.md (all of it) and design-reference/featured/README.md first.
The repo is public: never commit keys, the catalog CSV or case images.
Then do chunk <ID> only, following its Read / Build / Done when.
Branch off feature/featured-case as fc/<ID>-<slug>. Run the dev server and show me.
Open the PR into feature/featured-case, summarize it, and wait for my approval before you squash-merge it. Never touch main or the live site. Change the live database only as §4.4 says.
Never modify or delete existing stats keys or tables.
```

### C00 Plan in repo
- **Build:** create `feature/featured-case` from `main` and push it. Add this file, `design-reference/featured/` (prototype, screens, SQL, README) and a "Featured Case" section in `CLAUDE.md` that points to this plan and repeats §2.1 and §2.2. Add `cases/`, `puzzles.json`, `pathology_sources.json`, `radiopaedia_featured_catalog.csv` and `upload.json` to `.gitignore`. Add `.claude/settings.json` with `permissions.deny` for `Bash(git push origin main:*)`, `Bash(supabase db push:*)` and `Bash(supabase db reset --linked:*)`.
- **Done when:** the branch exists, the files are on it via PR `fc/00-plan`, and `git ls-files` shows no key, catalog or case image.

### C01 Stats guard
- **Effort:** extra high.
- **Read:** §2, `.github/workflows/*.yml`, `lib/localStorage.ts`, `lib/playerIdentity.ts`, existing e2e specs.
- **Build:** `__tests__/statsGuard.test.tsx` (Vitest) and `e2e/tests/stats-guard.spec.ts` (Playwright). They seed every existing key with realistic sample data (a 40-day history, a streak, archive stats, player hash in all three stores), then run: daily play, archive play, open/close every modal, and visit `/featured`, `/featured/1`, `/archive` (these routes may 404 for now; the test must still pass). Afterwards they assert each seeded key is **byte-for-byte identical**. Exception: keys the daily itself legitimately updates when the test plays today's daily; snapshot those after the daily step and compare from then on. Add `scripts/check-migrations.mjs`, run in CI, which fails if any file in `supabase/migrations/` contains `ALTER`, `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` on a table not created in that same file (case-insensitive; `alter table featured_*` and `enable row level security` on new tables are allowed).
  Run the migration check in CI. **Both workflows only run for `main` today: add `feature/featured-case` to their `push` and `pull_request` branches**, or no chunk PR is ever tested. The browser tests run on made-up data (§2.4, rules 1 and 4), never on a real database.
- **Done when:** the CI jobs run on the chunk's own PR; both tests pass; temporarily writing to `radiordle_statistics` in a scratch commit makes them fail (show this in the PR, then revert); the migration check catches a sample `UPDATE conditions`.

### C02 Database
- **Effort:** extra high.
- **Read:** §4.1, `design-reference/featured/featured_schema.sql`, `lib/supabase.ts`, `types/index.ts`.
- **Build:** the migration file; `getAllConditions()` paging (§2.3, with a test that a list under 1,000 gives the same result and one of 1,500 comes back whole); TypeScript types in `types/featured.ts`; `lib/featured.ts` with `getLiveCase(today)`, `getCaseByNumber(n, today)`, `getArchiveCases(today)` (numbers, release days, status only; no answers), `submitFeaturedResult(input)`, `getCaseStats(caseNumber)`. A fixture mode, `FEATURED_FIXTURES=1` (ignored when `NODE_ENV=production`), makes `lib/featured.ts` return invented cases, because pages load their case on the server where Playwright can't intercept it. Pure helpers from §3.1 in `lib/gameLogic.ts` with tests. Tests using a mocked Supabase client for: hidden before Sunday, unused hints never selected, duplicate result ignored, `played_live` passed through.
- **Done when:** the migration passes the C01 check; unit tests pass; on a local copy of the live version, player, script and tamper access are each tested. Then the migration is applied to the live database as §4.4 says.

### C03 Puzzle file reader and checker
- **Effort:** high.
- **Read:** §2.2, §4.3.
- **Build:** `scripts/featured/puzzleSchema.ts` (zod), `loadPuzzles.ts` (joins the three files, matches folders, maps to the `featured_save_case` payload), `pnpm featured:check`. Tests use invented puzzles and cover each check in §4.3, `;`-separated study ids, a `< 10` range, a name with a trailing space, duplicate labels, a caption on a later stage, an empty stage, a `skip_slices` range outside the folder, overlapping ranges, a wrong `slices_kept`, and a label that differs from its folder name.
- **Done when:** run locally against the real data folder, `featured:check all` reads all 69 puzzles, reports 226 pictures and 23 series with skipped slices, 734 images in total, and lists only missing images; a broken copy of the file gives a clear message for each rule.

### C04 Upload and scheduling
- **Effort:** high.
- **Read:** §4.3, §4.4, §5.
- **Build:** `featured:upload`, `featured:schedule`, `featured:unschedule`, `featured:status`, the R2 module, `lib/featuredImages.ts`, and the `/featured/preview/[week]` dev route (can render raw JSON until C09).
- **Done when:** an invented case with a single image, a 200-image stack, a pathology image with an outside source, a later caption, two hints and a lab panel goes into a local database, and every image address built by `lib/featuredImages.ts` loads. Also: the stack has 150 images of identical size including the first and last; a second run uploads nothing; replacing one image makes `v2` and leaves `v1`; stopping halfway leaves the database unchanged; scheduling refuses a Monday; adding a name that already exists with a trailing space adds nothing. A second invented stack of 400 images with `skip_slices` `[[1, 98], [354, 400]]` and no `start_slice` uploads 150 images, none of them from a skipped range, and starts in the middle of the kept part. Changing only its `skip_slices` makes `v2`. Clean up the invented case's database rows, and tell Kishan which test images to remove from R2.

### C05 Image viewer
- **Effort:** high.
- **Read:** §6.6, `Viewer.dc.html`.
- **Build:** `components/featured/StackViewer.tsx`, `SingleImage.tsx`, `ViewerFrame.tsx`, a dev page `/dev/viewer` with a 120-slice test stack and a single image.
- **Done when:** Kishan tries it on a real iPhone, an Android phone and desktop and approves; Vitest covers slice stepping, clamping and preload order. **C09 and C10 wait for this approval.**

### C06 Featured theme and shell
- **Effort:** high.
- **Read:** §6.1, §6.2, `Challenge.dc.html` header, `ChallengeDesktop.dc.html` header, §11.2, §11.3, `design-reference/redesign/Featured.dc.html`, `FeaturedMobile.dc.html`.
- **Build:** the Featured theme from D02's `[data-mode="featured"]` tokens; the light scan layer at the sides on desktop, using the shared `PageBackground` (§11.2); `FeaturedHeader` (D04's header + purple sub bar) for mobile and desktop; the purple entry overlay.
- **Done when:** a `/featured` shell page with the header and background matches the layout of screens `01` and `02` and the surfaces of `Featured.dc.html`; the scan layer shows at 1440 px, not under 1330 px and not on phones; the daily page looks the same as before this chunk (Playwright screenshot comparison).

### C07 Lab card
- **Effort:** high.
- **Read:** §6.8, `LabPanel.dc.html`.
- **Build:** `components/featured/LabPanel.tsx` with hand-built SVG/CSS tracks.
- **Done when:** it renders the sample panels from the prototype (normal, low, high, `<5`, text-only) to match screen `08`.

### C08 Featured guess logic (daily untouched)
- **Effort:** extra high.
- **Read:** §3.2–§3.4, `components/GameClient.tsx`, `lib/gameLogic.ts`, `components/DiagnosisAutocomplete.tsx`.
- **Build:** `hooks/useFeaturedGame.ts` with its own state (6 guesses, stages, results). It imports `checkAnswer` from `lib/gameLogic.ts` and uses its result as is (§3.3). **Do not refactor `GameClient.tsx`** or move its loop into a shared hook: a little repeated code is safer than changing the game that holds everyone's streaks.
- **Done when:** unit tests cover a win on each guess, a loss, repeats, a `partial` guess, an answer with a trailing space, and every kind of stage including empty; this chunk's own diff shows no change to any daily file.

### C09 Featured page, mobile
- **Effort:** high.
- **Read:** §3, §6.3, §6.7, §6.9, `Challenge.dc.html`, screen `01`, `design-reference/redesign/FeaturedMobile.dc.html`.
- **Build:** `/featured` in the sitemap; `app/featured/page.tsx` (live case, revalidate 60 s), `app/featured/[n]/page.tsx`, `components/featured/FeaturedGame.tsx` and children (`PicturePath`, `ClueList`, `GuessBar` styling via tokens, toasts, full-screen view). The game state can be in memory for now (C11 adds saving).
- **Done when:** on a phone-sized viewport, a fixture case plays through every stage type (picture, picture + hint, hint only, labs, caption only, empty), the unlock sequence timings match §3.2, an all-open case works, the end state shows every stage, and no credit text or case link is on the page before the game ends. Playwright test covers a 6-guess loss and a 3-guess win.

### C10 Featured page, desktop
- **Effort:** high.
- **Read:** §6.4, `ChallengeDesktop.dc.html`, screens `02`–`04`, `design-reference/redesign/Featured.dc.html`.
- **Build:** the desktop layout at ≥1024 px, the study row with its connecting line and "After guess N" locks, the six bubbles with their guesses, and the blank bubbles for stages not yet reached.
- **Done when:** the layout matches `Featured.dc.html` and §6.4 at 1440 × 900 under the site's `html { zoom }` rules; pointer scrolling on the viewer works at every zoom level.

### C11 Saving progress and results
- **Effort:** extra high.
- **Read:** §3.5, §4.2.
- **Build:** `lib/featuredStorage.ts` (the three new keys); resume mid-game after refresh (guesses, open picture, slice positions by picture number); submit `featured_results` once at game end (retry once on failure; never block the UI); weekly streak update rules with unit tests (live win, live loss, skipped week, archive play, game started Saturday finished Sunday).
- **Done when:** refresh resumes exactly; the stats guard proves no daily key changed; streak tests pass.

### C12 Featured results card
- **Effort:** high.
- **Read:** §6.5, §11.9, `ChallengeResults.dc.html`, screens `04` and `08`, `design-reference/redesign/Featured.dc.html`.
- **Build:** `components/featured/FeaturedResultsModal.tsx` with the §11.6 reveal, desktop countdown (Eastern), share and copy, Full case link, image credits, "You beat N%" from the view.
- **Done when:** the layout matches the redesign prototype and has every item in §6.5, including the path of stages; the countdown reads correctly at 23:59:59 Saturday Eastern from a device set to another time zone (unit test with a fixed clock).

### C13 Daily page changes
- **Effort:** extra high.
- **Read:** §6.9, §6.10, `DailyMobile.dc.html`, `DailyDesktop.dc.html`, `DailyResults.dc.html`, screens `05`, `06`, `08`.
- **Build:** the Featured Case header button with the unplayed dot and the wipe; the two new links on the daily results card. Needs D04 (header) and D07 (results card).
- **Done when:** stats guard green; daily e2e green; a Playwright test clicks Featured Case and lands on `/featured`.

### C14 Archive
- **Effort:** high.
- **Needs:** D02 and D04.
- **Read:** §6.11, §11.2, §11.3, `Archive.dc.html`, `ArchiveDesktop.dc.html`, screens `05` and `07`, `components/ArchiveBrowser.tsx`.
- **Build:** rebuild the archive as specified, reading existing daily keys and the new featured keys (read-only).
- **Done when:** both layouts match the screens, with the surfaces from §11.2; the stats guard confirms the archive writes nothing.

### C15 Popups
- **Effort:** high.
- **Read:** §6.12, `Popup.dc.html`, screen `05`, `components/CookieConsent.tsx`, `ui/ModalShell.tsx`.
- **Build:** `hooks/useFeaturedPrompts.ts`, `FeaturedPopup.tsx` (both variants), the preview strip player.
- **Done when:** unit tests cover every rule in §6.12 (first visit, consent pending, modal open, feature unseen, reminder for a newer case, reminders off, feature week skips reminder).

### C16 Stats modal and recovery
- **Effort:** extra high.
- **Read:** the existing `StatsModal`, `StatsRecoveryProvider`, `/api/player-stats`.
- **Build:** a Daily / Featured Case switch at the top of the stats modal (daily view unchanged); `/api/featured-stats` that rebuilds featured stats by calling `featured_player_results(hash)` with the anon key (no service key on the website), rate-limited like `/api/player-stats`; the recovery fills featured keys **only when they are empty** and never touches daily keys. Restore the saved cases as well as the stats: the next finished game works the stats out from the saved cases (§3.5), so stats restored on their own would drop.
- **Done when:** clearing only featured keys restores them; clearing daily keys still triggers the existing daily recovery unchanged.
- **In code:** `lib/featuredRecovery.ts` asks `/api/featured-stats`, and `restoreFeaturedGames()` in `lib/featuredStorage.ts` saves the cases and works out the stats.
  - A player who never finished a case looks the same as one who lost them, so each device with a player ID asks once. Stats of zero are then saved too.
  - A case with a guess on the device is never replaced. A page that is already open shows a restored game right away.
  - The database function gives how a game ended, not its guesses. A restored case therefore has the right result, number of guesses and streak, but its guesses have no name and a close one shows as wrong. When sync combines two copies of a case (S03), keep the one that has the names.
  - It only reads the player ID. The daily's recovery only runs while the ID is missing from localStorage, and is the only code that puts it back there.
  - `lib/rateLimit.ts` is the limit for new server routes, such as those of S02. `/api/player-stats` keeps its own.

### S01 Combining rules
- **Effort:** extra high. **Needs:** C11.
- **Read:** §9.9, §9.2, §9.3, `lib/localStorage.ts`, `lib/statsCalculation.ts`, `components/GameClient.tsx` (how stats are saved).
- **Build:** `lib/sync/combine.ts` and types, with no storage or network code.
- **Done when:** every proof in §9.9 that applies to this chunk passes, and every example in §9.3 is a test. Generated-data tests show that the result is the same in any order, that sending twice changes nothing, and that the §9.3 promise holds for 1,000 random sets of up to 5 devices.

### S02 Sync database and server routes
- **Effort:** extra high. **Needs:** S01, C02.
- **Read:** §9.9, §9.4, §9.5, `app/api/player-stats/route.ts`, `design-reference/featured/featured_schema.sql` (grants).
- **Build:** the migration; routes under `app/api/sync/` to create, connect, fetch, send, remove a device, disconnect, download and delete; `lib/sync/server/keys.ts`.
- **Done when:** every proof in §9.9 that applies to this chunk passes, and on a local copy of the live version (§4.4), the public key can't read or change any sync table directly, a player hash alone opens nothing, one profile can't reach another's rows, a finished row can't be changed, a wrong origin is refused, and a database dump contains no usable token or Google ID. The C01 migration check passes. Then the migration is applied to the live database as §4.4 says.
- **In code:** `supabase/migrations/20261224120000_progress_sync.sql`, `lib/sync/saved.ts` (what devices and the server send each other), `lib/sync/server/` and the routes. What S03 to S05 need to know is in §9.4 and §9.5.
  - The migration also has what S05 needs (`sync_add_account`, `sync_remove_account`, `sync_combine`), because it goes on the live database only once.
  - The tests run the real migration on a real Postgres inside the test run (PGlite, a dev-only tool), so CI checks every access rule. The same tests also passed on a copy of the live version, behind its real API.

### S03 Sync on the device
- **Effort:** extra high. **Needs:** S02, C13, C16, D05, D06, D07.
- **Read:** §9.9, §9.2, §9.6, `components/GamePage.tsx`, `components/StatsModal.tsx`, `lib/statsRecovery.ts`.
- **Build:** `SyncProvider`, the play log, sending and fetching, `getDisplayStatistics()`, the on/off setting.
- **Done when:** every proof in §9.9 that applies to this chunk passes, and the stats guard passes unchanged for a player who isn't connected, with no sync requests sent. When connected, the two stats keys change only through that device's own play. Playwright runs two browsers through: win on one and see it on the other, start on one and finish on the other, both offline on the same day, a recovered browser, an old result opened from the archive (adds nothing), and a server that is down (the game plays normally).
- **In code:** `lib/sync/` (what each file does is at the top of it), `hooks/useSyncedGame.ts` for the daily and archive game, `hooks/useFeaturedGame.ts` for the Featured Case, `hooks/useDisplayStatistics.ts`, `components/SyncProvider.tsx`. How it works and what S04 needs to know is in §9.6.
  - `pnpm dev:fake` and `pnpm dev:phone` save to a Postgres inside the command, so a phone and a computer can be tried together. It is empty again when the command stops.
  - `__tests__/integration/syncDevice.test.ts` stops the page or the server at every step. `syncDevice.generated.test.ts` plays made-up players on several devices: 12 in CI, or as many as `SYNC_PLAYERS` says.

### S04 Save progress page
- **Effort:** extra high. **Needs:** S03, D02, D04.
- **Read:** §9.9, §9.1, §9.3 (shared computers), §9.7.
- **Build:** `/sync` with every state in §9.7 except the Google buttons, the top bar and menu items, and the line in the stats modal. Keep `/sync` out of the sitemap and search engines.
- **Done when:** every proof in §9.9 that applies to this chunk passes, and Kishan approves the page on a phone and on desktop. Playwright covers save, connect, combine, use only saved progress, remove a device, disconnect (its own numbers return) and delete.
- **In code:** `app/sync/page.tsx` and `components/sync/`, where `SavePage.tsx` has the steps. `lib/sync/manage.ts` has what a connected device can do with the saved progress, `hooks/useConnection.ts` tells a component about the connection. What S05 needs to know is in §9.7.
  - `e2e/tests/save-progress.spec.ts` plays all of it with two browsers. Other tests connect a browser with `e2e/fixtures/syncDevices.ts`.

### S05 Google sign-in
- **Effort:** extra high. **Needs:** S04, and Kishan's Google setup (§8, item 5).
- **Read:** §9.9, §9.5, §9.7.
- **Build:** the start and callback routes, the button, adding a second account, and combining two profiles.
- **Done when:** every proof in §9.9 that applies to this chunk passes, and tests with a fake Google cover a wrong `state`, `nonce`, audience and expired token, a cancelled sign-in, an account already connected elsewhere, and a failure halfway through combining two profiles (nothing is lost). Kishan signs in on a real iPhone in Safari **and in the installed home-screen app**, on Android and on desktop. **If the installed iPhone app can't finish the sign-in, stop and ask Kishan before launch:** nothing else can sync that app.
- **In code:** `lib/sync/server/google.ts` (what the site asks Google and how it checks the answer), the routes under `app/api/sync/google/`, and in `components/sync/` the steps `BackFromGoogle`, `SaveWithGoogle`, `AddAccount` and `CombineProfiles`. How it works is in §9.5 and §9.7.
  - `e2e/fixtures/fakeGoogle.mjs` stands in for Google in the tests, in `pnpm dev:fake` and in `pnpm dev:phone`. `pnpm dev:google` is `dev:fake` with the real Google and the setup in `.env.local`: use it to try the setup before anything is on the website.
  - **Still to do, once the setup exists:** sign in on a real iPhone in Safari and in the installed app, on Android and on desktop.
  - Google refuses addresses such as `http://192.168.1.20:3000`, so a phone can't use the real one before the site is on a web address. `pnpm dev:phone` can show already whether the installed iPhone app finds its way back from another site.

### S06 Privacy page
- **Effort:** high. **Needs:** nothing. Do it before Kishan's Google setup, which needs the page.
- **Read:** §9.8, `components/LegalModals.tsx`.
- **Build:** `/privacy` with the updated text, shared with the popup so there is one copy, and in the sitemap.
- **Done when:** Kishan approves the wording.

### A01 Organ system data
- **Effort:** high. **Needs:** C02.
- **Read:** §10.2, §4.4.
- **Build:** the migration for `puzzle_systems` and `archive_systems()`; `pnpm archive:systems check` and `load [--live]`, which read the CSV from `FEATURED_DATA_DIR` and match on puzzle number **and** answer, so a renumbered puzzle can't get the wrong system. The CSV stays out of the repo.
- **Done when:** the public key can't read the table, today's and future systems aren't returned, a mismatched answer is reported and not loaded, a puzzle with two systems returns both, a repeated or unknown system name in the file is reported, loading the same file twice changes nothing, and `check` lists every past puzzle with no system.

### A02 Random puzzle and organ systems in the archive
- **Effort:** high. **Needs:** A01, C14, D07.
- **Read:** §10, §6.11.
- **Build:** the button, the chips with progress, and Another random puzzle on the archive results card.
- **Done when:** tests cover random picks (never today, never finished, within the chosen system, a puzzle with two systems offered under both but no more likely than others without a filter, none left), one random game adds 1 to archive stats and leaves the daily stats identical, and no system name appears on or in the page source of an unsolved puzzle in the normal archive.

### D01 to D08 Site redesign
See §11.10.

### C17 Cases loaded and scheduled (Kishan, with Claude Code helping)
- **Effort:** extra high.

1. Kishan takes a fresh backup of the live database. Check that the featured, sync and archive migrations are all in it (§4.4).
2. `featured:check all`, then `featured:upload all --live`. The cases are saved as drafts, which players can't see. Any of the 38 new guess-list names still missing are added now, and the live daily shows those at once. Play at least the first 8 weeks at `/featured/preview/<week>`.
3. `featured:schedule --start <Sunday> --live`. If the start isn't January 3, first run the clash check in §8, item 2.
4. Put `organ_systems.csv` in `FEATURED_DATA_DIR`, then `pnpm archive:systems check --live` and `load --live`. Kishan adds the sync settings (§9.5) to the live website, with `NEXT_PUBLIC_SYNC_ENABLED` on. All four settings go in together: with sync on and one of the others missing, the site doesn't build, and says which one.
- **Done when:** `featured:status --live` shows at least 8 filled Sundays. The other puzzles can be uploaded later in batches.

### C18 Device and regression pass
- **Effort:** extra high.
- Starts only when every C, S, A and D chunk before it is merged.
- **Upgrade test:** open the current live version of the site in a browser, play until it has real saved games, then load the new version in the same browser. Every stat, streak and past day must be the same, connected or not. Repeat every proof in §9.9 on the final build.
- Full `pnpm lint && pnpm test && pnpm e2e && pnpm build`; manual pass on iPhone Safari, Android Chrome, iPad and desktop Chrome/Safari/Firefox using the checklist in the PR; the speed limits in D08 are met.

### C19 Go-live
- **Effort:** high.
- Open the PR `feature/featured-case → main` with the full test output. Kishan checks that `featured:status --live` is filled, takes a database backup, merges before the start Sunday, and checks the site that Sunday. If something is wrong with sync only, turn `NEXT_PUBLIC_SYNC_ENABLED` off and redeploy; everyone sees their device's own stats again. The same goes for Google sign-in, and when its setup isn't finished: sync then waits, and the privacy policy needs its text about Save progress taken out. For anything else, reverting the merge brings the old site back; the new tables can stay. **Claude Code does not merge.**

## 8. Decided defaults and open items

Decided (do not re-ask): 6 guesses; Sunday 00:00 Eastern release; one hint per stage; stage types as in §3.2; single vs stack pictures; new answers go into the shared `conditions` list; separate weekly streak by start time; results share text as in §3.5; purple theme with amber Submit and desktop Daily buttons, teal-and-amber path; only the light scan layer at the sides on desktop (§11.2); no scanner sweep.

Also decided: the repo is public, so keys, the catalog and images stay out of it (§2.2), while readable answers are fine; the 69 finalized puzzles in `puzzles.json` are the content; empty stages are allowed; pathology slides may come from any open-license source with a credit; images are saved with the downloader in Kishan's local folder, with Radiopaedia's permission; the logo is a PNG; all credits (Radiopaedia and outside images) appear only after the game, as on the daily.

Open items for Kishan (the plan works with the defaults shown):
1. **Preview sites.** Decided December 23: no separate test database, the new tables go into the regular one (§4.4). Still open: which database the Vercel preview sites use. Checked December 24: the Supabase account has only one Radiordle database, the live one, so **treat every preview as connected to it** and don't play on one. Kishan can confirm it in Vercel, under Settings, Environment Variables. Settle this before Kishan first plays on a phone, which is D06 at the latest. Until then Kishan sees a step as a page that holds only the parts, or as pictures.
2. **Launch date.** Decided December 24: Sunday, January 3, 2027, two weeks earlier than first planned. Case 69 comes out on April 23, 2028. The dates are in the live database and in `puzzles.json`.
   - The order was chosen so that no answer falls within 28 days of the same daily answer. Checked again for January 3 against the real schedule, assuming new dailies keep running in number order (puzzle 518 on June 15, 2027). Paget disease of bone would have come 20 days after daily puzzle 496, so weeks 24 and 26 were swapped with Kishan's approval. No other case has a clash.
   - If the start moves again, repeat that check, and swap weeks where needed.
3. **Logo.** Settled in C06: `public/radiopaedia-mark.png` is the symbol cut from the logo Kishan supplied. Its lower half is dark purple, so it sits on a small white rounded square.
4. **Sync codes.** Decided December 24: there are none, and Google is the only way to sync (§9.1).
5. **Google setup,** needed before sync can be turned on. In Google Cloud, Kishan creates a project, an External consent screen with the Radiordle name, logo, home page and `/privacy` address, and a web client with the callback addresses below. The Radiordle Gmail owns the project, because players can see its address, and Kishan's own account is a second owner. Kishan verifies radiordle.org in Google Search Console, publishes the app and submits the branding for review. Google says the automatic check usually takes minutes, and a manual one 2 to 3 business days.
   - Add `radiordle.org` to the authorized domains before the callback addresses. Google shows the client secret only once, and wants the home page and `/privacy` address before **Publish app** works.
   - **The callback addresses:** `https://www.radiordle.org/api/sync/google/callback` (radiordle.org sends players there), `https://radiordle.org/api/sync/google/callback` and, for `pnpm dev:google`, `http://localhost:3000/api/sync/google/callback`.
   - **The logo and the branding check wait for the launch.** `/privacy` and the text about Google aren't on the live site before C19, and Google also wants the home page to link to the privacy policy, which it does from then on. Until it passes, players can sign in, but Google's page shows radiordle.org in place of the name and logo.
   - Only `openid` and `email` are asked for, so there is no list of test users, no warning page and no limit on the number of players.
6. **Organ systems.** Settled December 23: a puzzle can have more than one (§10.2). Nothing is needed before A01.
7. **Privacy wording.** Kishan approves it in S06.
8. **The new look.** Approved by Kishan on December 23. Details in §11.
9. **Sound on by default.** Decided December 23: yes, quiet, with a one-tap mute.
10. **The Featured page differs from its approved screens:** flat surfaces, a light scan layer at the sides instead of the full DICOM background, guesses shown inside their clue bubbles, and a 5:4 picture on phones. Approved by Kishan on December 23. The archive keeps its approved redesign (§6.11).
11. **Picture file names contain the diagnosis,** and anyone who opens the picture in a new tab can see it. Default: leave the existing files, and use neutral names for new ones. Not part of any chunk.

## 9. Progress sync

### 9.1 What the player gets
- A **Save progress** page at `/sync`, reached from the desktop top bar and the mobile menu.
- One way to connect devices: **Continue with Google.** Any number of devices, and more than one Google account if the player wants.
- Once connected, daily results, archive results, Featured Case results, streaks and unfinished games follow the player to every connected device.
- Signing in is always optional. A player who never signs in sees the same game as before and sends nothing new to the server.

**Why no sync codes.** The first design also had a code such as `KISHAN-7KQ4-M2XW-9TRP`. Kishan dropped it on December 24 to keep things simple. What it was also good for, and what does that now:

| The code also helped | Now |
|---|---|
| A player whose browser lost everything | Signing in again brings all of it back. While the browser still has its cookies, it does so by itself (§9.6) |
| A player who loses their Google account, such as one from a school or a job | A second account can open the same progress, added from any synced device (§9.7) |
| A lost answer while the progress is saved for the first time | Better than before: the next sign-in finds what was saved. A code nobody had seen yet was lost |
| Players without a Google account, or on a network that blocks Google | **Nothing.** They play and keep their stats on each device, as today |
| A shared computer where the player doesn't want to sign in to Google | **Nothing,** apart from "Use only my saved progress" and "Stop syncing" for those who do |

### 9.2 What changes in the player data limits
The first plan said no new code may write any existing `radiordle_*` key (§2.1). Sync needs **one exception**:

| Existing data | Sync may | Sync may never |
|---|---|---|
| `radiordle_game_day_<N>` | Add a day this device doesn't have, or move an **unfinished** game forward to a version with more guesses or a finished one | Change or delete a finished day |
| `radiordle_statistics`, `radiordle_archive_statistics` | Read | Write or delete |
| Player hash, cookie, IndexedDB, consent, feedback and recovery keys | Read the hash | Write or delete |
| `game_results` and every existing table and view | Read the player's own rows once when connecting | Any write or schema change |

Each device keeps its own original counts, untouched. The combined numbers are worked out separately and only **shown** in their place. Disconnecting a device, or turning sync off for the whole site, brings back that device's own numbers.

### 9.3 How progress is combined
All rules live in one pure, tested file, `lib/sync/combine.ts`. The server stores plain facts and does no arithmetic. Every rule gives the same answer whatever order devices connect or come online in.

**Facts stored for each device** (a device's existing player hash is its label here; it never grants access):
- **Starting point:** its daily counts, archive counts, current streak, best streak and last played day, copied each time it connects and never updated. **Only the first one of a hash is counted.** If the same hash connects again (cleared browser, then recovered stats), nothing counts twice. A later starting point is used for the streak only, so that connecting again can't lower it either.
- **Games:** one record per mode (`daily`, `archive`, `featured`) and day, marked as finished before or after the starting point. A repeated send changes nothing.

**Totals**
- Played, won and guess distribution = the sum of all starting points, plus every game finished after them.
- **Same day finished on two devices:** counted once, keeping the better result (a win over a loss, then fewer guesses). This applies only when both records are known to be the same mode. Older day records don't say whether they were played as the daily or from the archive. When connecting, compare with the player's own `game_results`: played on that day (Eastern) means daily, later means archive, no match means unknown. Each day is its own game, even when a puzzle ran on two days (1 to 16 did), so match on puzzle number and date. If it isn't clear which day a result belongs to, treat it as unknown. Unknown games are never deducted, so any error favours the player.
- Average guess time adds each device's latest totals, using the larger value if a device ever reports less.

**Daily streak**
- Keep today's behaviour exactly: a win adds 1, a loss resets to 0, and **a missed day does not reset it** (`updateStatistics` never checks for gaps).
- Never rebuild a streak from history. Old history is incomplete, and `calculateStatsFromResults` does break a streak on a missed day, so rebuilding would lower real players' streaks.
- For each starting point, take its streak, then apply every daily finished on any connected device **after that starting point**, for days later than its last played day, in day order. The shown streak is the **highest** of these. Best streak is the highest value ever reached or brought in. A loss from before a device connected therefore never ends that device's streak.

**Promise to test:** right after connecting, combined played, won, current streak and best streak are never lower than on any of the connected devices.

**Featured Case:** its results are complete from the first week, so its stats and weekly streak are worked out again from all saved cases using the C11 rules. No starting point is needed. One exception to the promise follows from that: if this week's case was lost on one device and not played on the other, the weekly streak ends when they are combined, as it would have on one device. Played, won and the best weekly streak never drop.

**In code (S01):** `combineProgress(facts)` gives the combined daily, archive and Featured Case numbers, in the same shapes the site already shows. `furthestGame()` picks which device's version of a game to keep. `findModes()` tells dailies from archive games in old day records.
- A finished day that the first starting point can't contain, because it has more games of that result than its counts say, is added. This covers lost stats with saved days, and Safari and its Dock app on a Mac, which share a player hash.
- A result sent in the first hour after midnight for the day before is `unknown`, because it can be a daily left open since the evening.
- **S02 must** store the time of each starting point by the server's clock, correct `finished_at` for a device's wrong clock and never store one later than the moment it arrives, and save a starting point and the games sent with it in one step. Those games, and only those, get `before_start`.
- **S03 must** give games sent while connected no `before_start`, also after connecting again. A device that chose "Use only my saved progress" sends its guess time without what it had at that moment. If the player's `game_results` can't be read, wait with connecting: every old game would be `unknown` and none could be recognised on another device.
- **S03 corrected** one rule in `combine.ts`, found in S02. A device that connected with "Use only my saved progress", disconnected, and connects again with "Combine them" has its zero starting point counted and not the real one. Its older games without a day record are then missing: 10 played on a laptop and 100 on the phone gave 10 to 70, and not 110. Now the first starting point of a hash that isn't zero counts, with the games it sent before that as part of it. If the hash also played while only its zero one was there, the first one with more games than those counts.
- **S03 also covers** a browser that was cleared while disconnected, which no longer has the games it hadn't sent. When a known hash connects again, it sends the games in its own `game_results` that are newer than its first starting point and missing from the profile. Otherwise they are only in its recovered stats, and the combined count is lower.

| Example | Combined result |
|---|---|
| Phone: 100 played, 90 won, streak 40. Laptop: 20 played, 15 won, streak 3. Five shared dailies, all won on both | 115 played, 100 won, streak 40 |
| Same as above, and the laptop lost yesterday (streak 0) before connecting | Streak stays 40 |
| Connected. Phone offline wins day 400, laptop wins day 401, then the phone reconnects | Both count, whichever arrives first |
| Both offline on day 402: phone loses, laptop wins in 3 | One game, a win in 3 |
| Browser cleared, stats recovered, same hash connects again | Same totals as before clearing |

**Shared computers.** Reading-room and library computers often hold someone else's games. Before anything is combined, the page shows both sides and asks:
> This device: 12 played, streak 3. Your saved progress: 340 played, streak 41.
> **Combine them** · **Use only my saved progress**

The second choice connects the device with a zero starting point and doesn't upload its earlier games.

### 9.4 Database (own migration, new objects only)

| Table | Holds |
|---|---|
| `sync_profiles` | `id`, `rev`, `created_at`, `deleted_at`, `combined_into` |
| `sync_accounts` | The Google accounts that open a profile: the hash of each, and its shortened address (`k•••@gmail.com`) |
| `sync_devices` | `id`, profile, source, the hash of its token (unique), `name` ("iPhone, Safari"), `created_at`, `last_seen_at` |
| `sync_sources` | One each time a device connects to a profile: player hash, time, the starting point, and latest guess-time totals. Never changed, except for the guess time |
| `sync_plays` | Primary key profile, player hash, mode (`daily`, `archive`, `featured` or `unknown`), day (or case number) and result. `finished`, `won`, `guess_count`, guesses, results, hints shown, seconds, `finished_at`, `before_start`, for a Featured Case also its release day and the day it was started, `rev` (rising number, so a device fetches only what is new) |

- Row-level security is on with **no policies and no grants** for `anon` or `authenticated`. The tables are reachable only through a few `security definer` functions with `set search_path = ''`.
- No existing table is altered or referenced by a foreign key.
- Unfinished rows can move forward. Finished rows never change. Profiles are hidden before they are erased (§9.9).
- Size limits on every field, at most 20 devices per profile, and range checks (days 0 to today, guesses 1–5, or 1–6 for featured).

**In code (S02),** where it goes further than the first design:
- **Accounts have their own table,** so that a profile can have several. After two profiles are combined, the accounts of both open the one that is left. An account can be taken off again, except the last one.
- **Both results are kept** when the same browser finishes a game twice (cleared, or Safari and its Dock app). `combine.ts` counts the better one.
- **The 21st device takes the place of the one not seen for the longest.** Refusing it would lock out a player whose browser is cleared often. A device that lost its place goes back to its own numbers, and can connect again.
- **Combining two profiles** also keeps the streak each showed, as two starting points without games. Otherwise a loss in one could end the streak of the other.
- Triggers refuse changes to finished games and starting points, and early deletion, for the owner of the tables too.
- Erasing after 30 days happens when any player connects, creates or deletes. Nothing has to run on a schedule.

**The routes,** all under `/api/sync`. The types are in `lib/sync/saved.ts`.

| Route | Does |
|---|---|
| `POST google`, `GET google/callback` | The address of Google's sign-in page. Where Google sends the player back to, which goes on to `/sync?google=done`, `cancelled` or `failed` |
| `POST google/check` | Which account has signed in, and what it opens, or `null`. Connects nothing: for "Asking to combine" |
| `POST profile`, `DELETE profile` | Saves this device's progress with the account that has signed in, with `startOver: true` to leave deleted progress behind. Deletes the saved progress |
| `POST connection`, `DELETE connection` | Connects to what the account opens, with `restore: true` for deleted progress. Disconnects |
| `POST google/add`, `POST google/combine` | Adds the account to this device's progress, also with `startOver`. Combines what the account opens into it |
| `GET progress?after=<rev>`, `POST progress` | What is new. Sends games, and answers the same way |
| `DELETE accounts/<id>`, `DELETE devices/<id>` | Takes a Google account off, except the last one. Removes another device |
| `GET download` | The player's own copy |

**S03 and S04 must**
- Send `clock` (`Date.now()`) with games, and all games from before connecting in the one request that connects.
- Keep games listed in `refused` on the device: they can't be right, such as a day still to come. The others in the same request are saved. S03 tries a refused game once more on each visit, so that a mistake of the server's can never lose one for good.
- Fetch again at once while `more` is true, with the `rev` of the last answer. An item that arrives again replaces the earlier copy.
- Tell the answers apart: 401 means not connected any more. 502, 503 and no answer mean try later and change nothing. 409 and 410 are about the Google account (§9.5).
- Send a restored Featured Case (C16) with empty `guesses` and `results`, because only their number is known. Each browser's copy is kept, so show the one with the names.
- Know that an iPad calls itself a Mac, so its name in the list is "Mac, Safari".

### 9.5 Keys and security
- **Player hash:** never treat it as a secret. Nothing in sync may grant access, find a profile or return data because someone knows a hash.
- **Storage:** no Google ID or device token is stored readable. The website server computes `HMAC-SHA256(SYNC_PEPPER, kind + value)`, and the database function hashes that again before storing or comparing. A copy of the database therefore can't be used to sign in, and calling the database functions directly helps nobody to guess one.
- The routes use the existing public Supabase key, so **no service key goes on the website** (same rule as C16). `SYNC_PEPPER`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are server-only. Losing or changing the pepper breaks every sign-in and connection, so Kishan keeps a copy in a password manager.
- **Device connection:** a random 256-bit token in a cookie, `radiordle_sync`: `HttpOnly`, `Secure`, `SameSite=Lax`, one year, renewed on use. Page scripts can't read it. A second cookie, `radiordle_connected=1`, comes and goes with it. Page scripts can read that one, it is the same for everyone, and it opens nothing (§9.6).
- Every changing route needs `POST` or `DELETE`, JSON and a matching `Origin`. Responses are `no-store`.
- **To turn it on:** `NEXT_PUBLIC_SYNC_ENABLED=true`, `SYNC_PEPPER` (at least 32 random characters), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. `next.config.ts` refuses to build with sync on and one of them missing. While it is off, every route answers 503 and devices keep their connection.
- Tokens and Google IDs never appear in web addresses, logs or analytics.

**Google sign-in** is done directly in route handlers: authorization code flow with PKCE, `state` and `nonce`, no new dependency. The ID token comes straight from Google's token endpoint; check `iss`, `aud`, `exp` and `nonce`. Supabase Auth isn't used, because without a paid custom domain Google's screen would name `<project>.supabase.co` instead of radiordle.org, and it would keep every player's email address.
- Ask only for `openid email`. Keep the Google account ID as a key and the shortened address as a hint. Don't keep the full email, name, photo or any Google token.
- If the Google account is already connected to a profile, connect this device to it, after the question in §9.3. If this device belongs to a different profile, offer to combine the two profiles, following §9.9.

**In code (S05):**
- **Signing in and connecting are two steps,** because the page has to ask first (§9.3). In between, the account waits in a cookie, `radiordle_google`: 15 minutes, `HttpOnly`, only sent to `/api/sync`, and gone once it is used. It is encrypted with a key made from `SYNC_PEPPER`, because the hash in it opens the account's progress. The same cookie first holds the `state`, `nonce` and PKCE secret.
- The server never logs what Google answers, apart from its error code.
- 410 means that the sign-in is over or was used, so the player signs in again. 409 means that the account opens something else than the page showed, such as after an answer that got lost, so the page looks again.
- The page tells two profiles apart by the time they were made.

### 9.6 On the device
- New keys only (besides `radiordle_sound`, which sync ignores): `radiordle_sync_backup` (§9.9), `radiordle_play_log` (mode, day, won, number of guesses, finished time and seconds of each game finished from this release on) and `radiordle_sync_state` (last saved copy, `rev`, connected or not). The log is kept for every player, stays on the device until they connect, and is what makes later combining exact.
- `components/SyncProvider.tsx` listens to `GamePage`'s existing `onGameStateChange`. It records a finish only when it sees a game go from unfinished to finished, never when an old result is opened. **The game loop in `GameClient.tsx` doesn't change.**
- **Send:** after each guess (1 second delay) and at the finish. If offline, keep it in the log and retry on the next load, on `online`, and when the tab is shown again. The game never waits for sync.
- **Fetch:** on load and when the tab is shown again, at most once a minute. If today's game arrives from another device before the player has guessed here, the game reloads with it, with no sounds or animations. If they have guessed here, leave the game alone; the combining rules handle it.
- **Showing numbers:** `getDisplayStatistics()` returns `getStatistics()` unchanged when not connected, and the combined numbers when connected. It counts games not yet sent, so a win shows at once. The stats modal, the results card and the archive totals use it. `getDisplayProgress()` adds the archive and the Featured Case, for the Save progress page.
- If the server says the device is no longer connected, go back to its own numbers and show "Sync is off on this device" once.
- `NEXT_PUBLIC_SYNC_ENABLED` turns everything off, including the page and buttons, without a rollback.

**In code (S03):**
- The log has no sent mark. What still has to be sent is worked out by comparing the log with the last saved copy, so a lost answer or a closed page can't leave a wrong mark. `settled` in the connection lists what was in the log when the device connected: those games came along then, or were left out by "Use only my saved progress".
- A game that another device finished is saved here with `fromOtherDevice: true`. This device never sends it as its own, and its own Featured Case stats leave it out. So disconnecting really brings back its own numbers.
- A game of another device whose guesses aren't known counts in the numbers but isn't saved as a day, because the daily can't show it.
- A device connects only when its player ID is in localStorage, or nowhere at all. If it is only in the cookie or IndexedDB, the daily's recovery isn't done yet, and connecting would put the ID back too early.
- **A browser that Safari cleared syncs again by itself** (Kishan, December 24). Safari clears what a site saved in it after a week without a visit, but not the cookies that the server set. When sync's own key is missing and `radiordle_connected` is there, the device picks up its connection and fetches everything (`reconnect()` in `lib/sync/client.ts`). It brings no new starting point, because for the server it was connected all along.
  - `lib/sync/lostGames.ts` finds the games it had finished and lost before sending them, in the player's own results. They go in the play log, so they are sent like any other game.
  - It waits, and changes nothing, until the server, those results and the backup copy have all worked.
  - A device that was disconnected still has sync's key, so it stays disconnected. Connecting writes that key just before the request, so a connect that was cut off isn't taken for a cleared browser.
  - What can't come back: a game in progress that hadn't been sent, and a game finished offline that never reached the site at all. If the cookies are gone too, the player signs in again.
- If the server's answer is about another profile (two were combined) or older than the last one (a backup was put back), the device fetches everything again and replaces its copy.
- **The page uses** `startGoogle()`, `lookUpGoogle()`, `createWithGoogle()`, `connectWithGoogle()` and `disconnect()` in `lib/sync/connect.ts`. Each gives `{ ok: true }` or a reason to show. `getConnection()` has the devices and the accounts, and `subscribeToSync()` says when they changed. "Try again" is `syncAgain()`, which also asks within the minute.
- **The page must** not call `connectWithGoogle()` on a device with games of its own before the player has chosen, after `lookUpGoogle()`, between "Combine them" and "Use only my saved progress". `disconnect()` first sends what is left, and answers `unreachable` when it can't: say so, and that nothing is lost.
- An unfinished game goes to the other devices after a guess, or when it is opened again. One that was started offline and never opened since stays on its own device.

### 9.7 The page and its buttons
- **Desktop top bar:** "Save progress" with a cloud icon, in the left group after Stats, in gold like Archive. **Mobile menu:** "Save progress" directly under Archive, in gold like Archive and Install. Both are there only while this device isn't synced (Kishan's review, December 24).
- **Once synced**, "Sync status" takes their place: on desktop a small white icon button with circle arrows, like Sound and About, and in the mobile menu a white row after Stats. It opens the page, where players see the status and can stop syncing (Kishan, December 24).
- One quiet line at the end of the stats modal. When synced: "This device is synced. Manage sync". When not, and at least 5 games are played: "Playing on another device? Save your progress". No popup.
- The page says "sync", never "connect" or "disconnect" (Kishan's review).
- Built from the shared parts in §11.2, one centred column up to 560 px.

| State | Content |
|---|---|
| Not connected | Title "Save your progress". Line "Keep your streak and stats on every device." This device's played, win % and streak, and under them how many archive games and Featured Cases it has, as large as the rest (Kishan, December 24; left out at 0). The box has the same row in every other step and once synced. **Continue with Google** in an amber frame tagged "Recommended", with "Everything you’ve played on this device comes along. Nothing here is lost." |
| Asking to combine | The two sides and two buttons from §9.3. Only when both sides have games |
| Synced | "Synced 2 minutes ago". Combined stats. Google account, with **Use another account too**, and **Remove** when there are several. Device list with **Remove**. **Stop syncing this device**. **Delete saved progress** |
| Offline or failed | "Can’t reach the server. Your games are safe on this device and will sync later." with **Try again** |

- **Stop syncing** says what will happen: "This device goes back to its own stats: 100 played, streak 40. Your saved progress stays."
- **Delete saved progress** asks for confirmation, says every device goes back to its own stats and combined numbers are lost, says it can be restored for 30 days, and suggests downloading a copy (JSON) first.
- Keyboard and screen-reader friendly: real labels, focus moved to each new state's title, status messages in an `aria-live` region.

**In code (S04):**
- One step at a time takes the place of the whole page, also the questions before disconnecting or deleting. There are no popups. A step is a component in `components/sync/` that puts its title in `Step.tsx`, which moves the focus. The texts for everything that can fail are in `words.ts`.
- The question from §9.3 is asked only when there is something to choose: a device without a single game connects at once.
- Deleting and downloading first send what is left. If that fails, nothing is deleted and the page says so.
- While sync is off, `/sync` doesn't exist and nothing links to it.

**In code (S05):**

| Back from Google | The page |
|---|---|
| Nothing is saved with the account yet, and this device isn't connected | Names the account and asks before it saves, also on a device without games. A player who picked another account than on their other device would otherwise start a second, separate progress and not notice. Kishan chose this on December 24 |
| It has saved progress, and this device isn't connected | The question of §9.3 |
| This device is connected, and the account has nothing | Adds the account without a question |
| Both have progress of their own | Shows both sides, then combines them or keeps them apart |
| What it had was deleted | Offers to bring it back, or to leave it deleted and go on without it |
| Cancelled, failed or too late | Says so, and that nothing has changed |

- `public/google-g.png` is the logo cut from Google's own button files (signin-assets.zip at developers.google.com/identity/branding-guidelines). Google allows no redrawn or outdated one, so replace the file if Google changes it.
- The button follows all of Google's rules (Kishan, December 24): their colors, outline and spacing, and Google Sans Medium. `app/fonts/google-sans-button.woff2` has only the letters of "Continue with Google", under the font's own open licence.
- The home page has a line with the privacy policy under the game, because Google asks for that link before it shows the name and logo. It isn't on archive games, and goes away while the phone keyboard is open.

### 9.8 Privacy
The privacy policy says game data "never leaves your device unless you choose to share your results", while finished games are already sent with an anonymous ID. Correct that sentence, and add what sync stores, why, for how long (until the player deletes it, then 30 more days) and how to delete it. The policy is a popup today. Google needs a public address on the same site, so give it its own page, `/privacy`, and keep the popup link working. Kishan approves the wording.

The text is in `components/PrivacyPolicyContent.tsx`, the one copy for the page and the popup. It describes only what the site does today. **Each chunk that changes what is saved, sent or shared updates it in its own PR,** and Kishan approves the new wording with that step: C11 (Featured Case results), D03 (the sound setting), S03 and S04 (sync, and how to delete it), S05 (Google sign-in). C19 sets the date at the top to the launch day.

### 9.9 Never losing progress
Kishan's rule: **no player may lose progress, ever.** Kishan approved the exception in §9.2 on that condition. If any test below fails, sync doesn't ship: `NEXT_PUBLIC_SYNC_ENABLED` stays off, and the rest of the launch goes ahead without it. The privacy policy then needs its text about Save progress taken out.

**On the device**
- Before the first connection writes anything, copy every existing `radiordle_*` value into one new key, `radiordle_sync_backup`, and read it back to check it. If that fails (storage full, private browsing), don't connect, and change nothing. The copy is never overwritten or removed by the site.
- Only one function may write `radiordle_game_day_*` for sync. It reads the key again immediately before writing, refuses if the saved game is finished, unreadable or further along, and checks the new record's shape first. A value it can't read is left exactly as it is.
- Sync code contains no `removeItem` or `clear` for any existing key. Disconnecting removes only sync's own state, never games, the backup or the play log.
- A failed, slow or odd server answer changes nothing on the device.

**On the server**
- Finished games and starting points can be added but never edited. The database refuses it, not just the website.
- **Combining two profiles** copies everything into one, in one transaction, and compares the counts before finishing. The other profile is marked as combined and kept for 30 days.
- **Delete saved progress** hides the profile at once and keeps it for 30 days, during which signing in offers to restore it. After that it is erased. The page says so. Nothing else ever deletes a profile, however long it is unused.
- Every migration only adds objects, and is applied only after a fresh backup (§4.4). Kishan takes another live backup before C17.

**Proof required** (S01 to S05, and again in C18)
- The §9.3 promise holds for 1,000 random sets of devices, with sends repeated, reordered and lost.
- Stop the page or the server at every step of connecting, sending, fetching, combining and disconnecting. After a reload, no existing value has changed except as §9.2 allows, and no finished game is missing.
- Full storage, broken saved data, two open tabs, a wrong device clock and a cleared browser each keep every game.
- **A player who has games and continues with Google for the first time** (Kishan's strongest point, December 24): every made-up player has a twin, the same browser with the same games that never signs in. While pages and the server stop halfway, over a year of play with long breaks, both show the same numbers at every moment, and what the site had saved is the same byte for byte. The device stays synced without signing in again, also after Safari cleared it, and a new device gets everything. In `syncFirstTime.generated.test.ts`.
- Turning sync off for the site brings back each device's own numbers exactly.
- A search of the code in CI fails if a sync file deletes an existing key or writes the stats keys.

**One limit to tell players:** a player who loses their only Google account, and no longer has any synced device, can't get back in. The page offers a second account for that.

## 10. Archive additions

These build on the archive from C14 (§6.11) and cover **daily puzzles only**. Featured Cases aren't part of random play or organ systems.

### 10.1 Random puzzle
- A **Random puzzle** button at the top of the archive (desktop sidebar above the filters, mobile under the title).
- It picks evenly among past days (never today) that the player hasn't finished, then opens the normal `/archive/[day]` page. It saves and counts exactly like any archive puzzle: archive stats go up, the daily streak doesn't change.
- With an organ system chosen it picks from that system and reads "Random GI puzzle".
- The results card for an archive game gets **Another random puzzle**, which keeps the chosen system.
- Each day counts as its own puzzle. If a puzzle ran on two days, the player can get both (Kishan, December 23).
- When none are left: "You’ve finished every puzzle here", and the button is disabled.
- When connected, games finished on other devices count as finished.

### 10.2 Organ systems
- Ten systems: **Chest, Cardiovascular, Neuro, Head and neck, GI, GU, OB/GYN, Breast, MSK, Endocrine**. A puzzle has every system it really involves, and most have one. Don't stretch it (Kishan, December 23).
- Ten buttons, or on phones a list, each with progress ("GI 24/77"), filters the archive. A puzzle with two systems appears under both and counts in both, but only once in the overall progress and in an unfiltered random pick. It works together with the All / Daily / Featured Case tabs: choosing a system switches to Daily.
- **Spoilers:** a system is a hint. The normal archive never shows the system of an unsolved puzzle, and neither does the puzzle page or an unfiltered random puzzle. No day on the calendar names its systems, not even a finished one (Kishan, December 24). Beside the choice, once one is made: "Knowing the organ system is a small hint."
- **Data:** new table `puzzle_systems` (one row per puzzle and system: `puzzle_number` and `system` together are the primary key, with a check on the ten names), no foreign key, so `puzzles` is untouched. Players can't read the table. The function `archive_systems()` returns one row per day and system, with the day, puzzle number and system, for past days only. Progress counts days, not puzzles.
- **The list:** `organ_systems.csv`, kept outside the repo in `FEATURED_DATA_DIR`, covers 518 puzzles, sorted from their answers alone. It includes every past daily. Puzzles 1 to 16 were each the daily on two days, so they have two dates. The `organ_systems` column lists the main system first, separated by `; `. 49 puzzles have two systems. A second system is listed only when that organ is part of the diagnosis itself (pulmonary embolism is Chest and Cardiovascular), not when it is only a cause, a neighbour or a possible complication.
- A puzzle with no system still appears in the normal archive and in unfiltered random play. `pnpm archive:systems check` lists any that are missing.
- **In code (A01):** the ten names are in `lib/organSystems.ts`. `load` makes the table the same as the file: it shows what it will add and remove, asks, and stops if the file has a mistake. Anyone can call `archive_systems()`, so A02 fetches it in the browser and keeps it out of the page source (see Spoilers above). Supabase returns at most 1,000 rows at a time, so A02 reads it in pages, as `getAllConditions()` does.

### 10.3 As built (A02)
- **Where:** the button is large and amber, in the sidebar above the filters and at the top of the phone page. So that it is the only amber one, "Play Day 341" in the sidebar is quiet. The systems are below the calendars from 1024 px, five to a row. Under 1024 px they are a field, "Organ system: All", that opens a list over the page. The button and field scroll away with the page, and the filter, totals and weekday names stay under the title. (Changed after Kishan's review on December 24. The systems were above the calendars, a row that scrolled sideways on phones, and named on finished days.)
- **Choosing:** a system shows only its days. The other days are plain numbers, as unreleased ones are, and weeks with none are left out on phones. Today is always one of the plain numbers, because its system isn't known yet. Tapping it again, "All systems" in the phone list, or going to All or Featured Case lets go of the system.
- **Another random puzzle** reads "Another GI puzzle" with a system chosen, because longer names don't fit on a phone with "random" in them.
- A half-played puzzle isn't finished, so it can come up and continues where it was.
- The chosen system is kept in memory only, as the filter is, so a reload forgets it. It is not in the address, where a shared link would give it away.
- **In code:** `lib/archiveSystems.ts` loads the list, remembers the choice and picks the day; `RandomPuzzleButton` is the button for both places. It reads the saved games through `readFinishedDays()` in `lib/archive.ts`, so S03 adds the games of other devices there. While the list is empty (before C17) the systems are left out.

## 11. Site redesign (chunks D01–D08)

Ships in the same release as the weekly Featured Case. **Kishan approved the look on Dec 23**, after two rounds of changes, so D02 can start.

- **Prototype:** the "Radiordle new look" canvas, https://claude.ai/artifact/NcmBGkEULRDc4nRKUiHniz. Source files are in `design-reference/redesign/`: `Main.dc.html` (daily, desktop, playable), `Mobile.dc.html` (daily, phone, playable), `Featured.dc.html` and `FeaturedMobile.dc.html` (Featured Case, playable, with drawn stand-in pictures) and `Sounds.dc.html`. The other files are fixed states of these. In the source, `/_blob/def6…` is `logo.webp`. `/_blob/9a61…` is a sample case picture, which isn't in the repo because the repo is public (§2.2); use `public/placeholder-ct.png`.
- **Where this section and §6 differ, this section wins on surfaces** (colour fills, borders, shadows, blur, background, button style, motion). §6 still wins on Featured Case layout, content, order and wording.

### 11.1 Direction
Playzebra.io is the reference for spacing and speed, not for looks. What makes it feel fast, checked on the live site: no blur anywhere, flat fills with 2 px borders, one narrow column with generous gaps, buttons that move under the finger in 80 ms, and result animations of 0.3–0.45 s with a slight overshoot. Radiordle keeps its own identity: navy, amber, Baloo 2 and Inter, its logo, and the green / yellow / red results. Don't copy Zebra's cream paper, monospace labels, ticket shapes or artwork.

What slows radiordle.org today (one desktop load of the live site, Dec 23 2026):
| Finding | Fix |
|---|---|
| `radle_icon.svg` is the biggest download on the page: 148 KB, a PNG wrapped in an SVG, shown at 46 px | 138 px WebP, 6 KB |
| The home page downloads its own data a second time (35 KB), because the wordmark links to `/` and Next prefetches it | `prefetch={false}` on the wordmark |
| The annotated image downloads at page load, before anyone has guessed | Request it when the guess box is first focused, or on the first guess if that comes sooner |
| Header and menus use `backdrop-filter` blur | Solid fills |

### 11.2 Tokens and shared parts (D02)
CSS variables in `globals.css`, with the Featured values under `[data-mode="featured"]`. These replace the glass tokens. The sync page (§9) and the archive (§10) build on these too.

| Token | Daily | Featured |
|---|---|---|
| `--ground` page | `#050a1b` | `#140b28` |
| `--bar` header, modals | `#111b38` | `#1d1238` |
| `--bar-line` | `#22305a` | `#38265f` |
| `--panel` buttons, menus, dropdown | `#18244a` | `#2a1b4d` |
| `--panel-2` open bubble, stat tile | `#1b2850` | `#2a1b4d` |
| `--line` borders, empty bubbles | `#2d3e6e` | `#46307a` |
| `--hover` | `#22315a` | `#38265f` |
| `--muted` text | `#a9b8dc` | `#c6b4ec` |
| `--dim` numbers in empty bubbles | `#8b9cc4` | `#a48fd2` |
| Quiet button / its edge | `#2a3b69` / `#18244a` | `#3d2a6c` / `#22153f` |
| `--scrim` behind modals | `rgba(5,6,16,.82)` | `rgba(6,3,14,.82)` |
| Amber button / its edge | `#fbbf24` / `#b45309`, text `#1a1a1a` | same |
| Purple button / its edge | `#7c4fd0` / `#4a2a85`, text `#fff` | same |
| Pale button (Learn More) / its edge | `#a9c5f2` / `#6184bd`, text `#10203f` | `#d3c2f8` / `#8f74c9`, text `#1a0d30` |
| Graph bars, and the bar of the game just won | `#3d5190`, `#4f9179` | `#6748ad`, `#4f9179` |
| Results | `#407763`, `#f6d656` (dark text), `#9e4a4a` | same |

- **Softer Featured colours on desktop** (Kishan, Dec 24): from 1024 px wide, `--bar` `#1a1230`, `--bar-line` `#2c2148`, `--panel` and `--panel-2` `#251b3f`, `--line` `#3b2f5c`, `--hover` `#30254f`, `--muted` `#c3bad6`. The header buttons have no visible border, bubbles not reached yet have a fainter one (`#2f2549`) and no circle around the number, and the open picture's box has a `#8f63dc` border. The ground, the purple bar and the scan layer stay as they are, so the bar and the open picture are the bright purple on the page. Phones keep the table's values.
- **Darker navy** (Kishan, Dec 24): the daily's `--ground` was `#0b1328`. Kishan picked `#050a1b` from five darker shades. Every navy page shares it, so the colour doesn't jump between them. The bar, panels and lines keep their colours, and the Featured theme its own ground.
- **Background:** the flat `--ground` colour. The grain, vignette and glow go everywhere. **The desktop daily and desktop Featured pages keep a light scan layer**, so their sides don't look empty. On the daily it is a thin ruler down each side, small R and L letters, one short label in each corner, and one faint curve under the picture. It is a single still layer behind the game, `aria-hidden`, and hidden when the page is under 1330 px wide. On the **Featured page** (Kishan, Dec 23) it is the sides only, in lavender: the rulers (lines `rgba(185,150,245,.24)`), R and L, and the corner labels (text `rgba(205,185,255,.38)`), starting below the purple sub bar. No curve, because the study row is there. Its labels are the case number ("Case 1"), "2.0 mm", "WL 40 / WW 400" and "kVp 120 / mA 200", the bottom ones on two lines so they stay clear of the picture. They are decoration, and apart from the number they are the same for every case, so they never name a picture type or a plane. Both pages use one shared part, `PageBackground`. The daily on phones has its own version (§11.5). The other phone pages and the archive have none.
- **Shape:** radius 12 buttons, 16 bubbles and guess bar, 18 picture, 22 modals; 2 px borders. A soft shadow only on things that float (menu, dropdown, toast).
- **Spacing:** steps of 4; 8 between buttons, 10 between bubbles, 16 between blocks, 40 between columns.
- **Components in `components/ui/`:** `Button` (amber, purple, pale, quiet; a solid 4 px bottom edge that it presses into), `IconButton` (44 × 44), `Panel`, `ModalShell` (same props as today), `Bubble`. `AccentButton` and `GlassIconButton` are replaced everywhere and deleted. A button's edge is part of it: 44 px of face is 48 px in all, and the small one is 40 + 4.
- **Final sizes:** the class `actual-size` cancels the `html { zoom }` rules, so sizes inside it are the ones seen on screen. `Button` and `IconButton` carry it. A new page or modal puts it on its outermost element; inside another `actual-size` it does nothing. Don't use `vh` or `--full-vh` sums on the same element without checking them.
- Every control is at least 44 px, has a visible amber focus outline, and text contrast is at least 4.5:1. Results never rely on colour alone: each bubble also has a check, wave or cross.

### 11.3 Header (D04)
- **Desktop, 72 px:** left Archive (amber text), Stats, **Save progress** (built by §9); centre wordmark; right sound button, About, Feedback, Featured Case (purple, C13). Up to 1180 px wide the left buttons show icons only.
- **Phone, 64 px:** left menu, centre wordmark, right Featured. The **sound button** sits at the right of the "What's the Diagnosis?" line. Menu order: Archive, Save progress, Install, Stats, About, Feedback. The prototype leaves out Install; keep it.
- The sound button is always visible, so muting is one tap on every game screen. The Featured header has the same buttons with "Daily puzzle" on the right.
- `TopBar` shows a button only when its page exists. "Save progress" ("Sync status" once synced) shows while sync is on, C13 and C06 pass `action` (the button on the far right, with a short label for phones). `/dev/header` (development only) shows the header with all of them, in both themes. About, Install and Privacy use `PageHeader`: a Back to Game button in the same frame (`HeaderBar`). So does the archive, whose name takes the place of the wordmark under 1024 px.

### 11.4 Daily game, desktop (D05)
From 1024 px wide, two columns, vertically centred, 44 px gap. From 640 to 1023 px: the same parts in one column, picture first, without blank bubbles.
- **Left:** a square picture frame, `min(49vw, 640px, 100vh − 136px)`. The picture keeps its shape inside (`object-contain`). 3 px border: `--line` before the first guess, then the first guess's ring colour, as today. Zoom button bottom right. The toast sits at the top of the picture.
- **Right (max 520 px):** "What's the Diagnosis?", **five bubbles**, then the guess bar. The column is as tall as the picture, and the bubbles share the space equally.
- The page fits without scrolling at 1280 × 720 and larger. In a window under 840 px high (`low:` in Tailwind), the hints are 15 px instead of 16 px and the scan layer's labels move out of the way. If long hints still don't fit, the list of bubbles scrolls and keeps the newest one in view. Under 640 px high the page scrolls instead of shrinking the picture further.
- The sizes above are the approved prototype's (`Main.dc.html`), except that the picture may be 40 px taller in a low window, which leaves more room for the hints.
- These are final on-screen sizes. The site scales itself with `html { zoom }` (0.7 / 0.8 / 0.9), so put `actual-size` (§11.2) on the page, or divide by that factor, and use `--full-vh`, not `100vh`. Don't remove the zoom rules in this release; every page depends on them.

**The five bubbles** are the five guesses, all on the page from the start:
| Bubble | Before it's reached | Now | After its guess |
|---|---|---|---|
| First (picture icon, no number) | — | "Make your first guess from the image", amber border | Result colour, "First guess, from the image", "You guessed …", result icon |
| 1–4 | Empty, dashed, only its number | Hint 1–4, amber border | Result colour, hint, "You guessed …", result icon |

The first bubble is only a label. There are still five guesses, hints keep the numbers 1–4 they have today, and puzzle numbers, guess counts, `hints_used`, the saved game and the submitted result don't change.

This is today's colour rule made visible: a hint already takes the colour of the guess made after reading it. When the game ends, unused bubbles show their hints in the neutral style, as today. On desktop, space is reserved, so filling a bubble doesn't move the page. A long hint may grow its own bubble; it is never cut off. A puzzle with fewer than four hints shows the bubble with no hint text when it is reached. Screen readers hear the new hint through a polite live region.

### 11.5 Daily game, phone (D06)
Same parts in one column: header, picture (4:3), title, bubbles, guess bar. **No blank bubbles on phones** (Kishan's decision): only guesses already made and the current hint show, so before the first guess there is no bubble at all, and each new one is added below the last. Spacing: 20 px at the sides, 18 px between blocks, 15 px hint text. When the game ends, the unused hints show as today. The bubbles scroll between the picture and the guess bar, and the current one scrolls into view after each guess and when the keyboard opens. The picture and the guess bar stay in place as they do now. Check at 390 × 664 (iPhone Safari with its bars) and 375 × 553, with the keyboard open and closed.

As built (D06):
- `hooks/usePhoneKeyboard.ts` fits the page to what the keyboard leaves of the screen. Older iPhones slide the whole page up instead of making it shorter. The weekly challenge uses the same hook.
- While the keyboard is open and little room is left, the header and the title line are hidden, so the picture, the current hint and the guess bar fit.
- On low screens the picture gives up height, so about 96 px always stays for the hints.
- The "Correct" and "Not quite" message shows over the top of the picture, not above the guess bar as in the prototype, where it would cover the new hint.
- The guess bar is 54 px high, so Submit is 44 px high and easy to tap.
- **No "You guessed ..." on phones** (Kishan, Dec 24), so the hints get that room. The first bubble would have nothing left to say, so it is left out too: the picture's border shows how the first guess went. Screen readers still get both. From 640 px nothing changes.
- **Scan layer on phones** (Kishan, Dec 24): `components/PhoneScan.tsx`, in the colours of §11.2. Thin rulers with R and L in the 20 px margins, and a table curve with a scale and the labels "Day 360 / WL 40 / WW 400" and "2.0 mm / kVp 120 / mA 200" at the bottom of the space between the title and the guess bar. It only uses space that the hints leave free. With less than 64 px left the table and labels are gone. The rulers, R and L are hidden while the keyboard leaves little room.

### 11.6 Motion
Only `transform` and `opacity` animate. Feedback starts in the same frame as the tap. Nothing loops.
| Moment | Animation | Time |
|---|---|---|
| Press | Moves down 4 px into its edge | 80 ms |
| Wrong or close | That bubble nudges sideways | 280 ms |
| Next hint | Bubble fades in from 96% scale | 220 ms, `cubic-bezier(.3,1.4,.5,1)` |
| Correct | Bubble pops, 95% to 102.5% to 100% | 320 ms, same curve |
| Menu, modal | Rises 16 px; backdrop fades 140 ms | 260 ms |
| Results | Opens 900 ms after the last guess; squares flip 70 ms apart, then bars grow | about 1 s |

Changes to §3.2 and §6.9: the Featured page uses this table for press, wrong, unlock and results, **with no 380 ms wait before a new stage and no 2.2 s ring** (the amber border marks the newest card). It keeps the 0.34 s picture crossfade and the wipe (§6.9). The results card replaces the 1200 ms delay with 900 ms, and stat numbers show at once instead of counting up. Reduced motion: no movement, fades of 120 ms at most.

### 11.7 Sound (D03)
- `lib/sound.ts`, generated in the browser with Web Audio. No audio files and no new dependency. Take the notes from `Sounds.dc.html`: tap, wrong, close, new hint, correct, out of guesses, results. The Featured game uses the same set.
- **On by default, quiet** (Kishan's decision), muted with one tap. Nothing sounds before the player's first tap or key press, and nothing plays on page load, when a saved game is restored, or when synced progress arrives.
- The choice is saved on the device in one new key, `radiordle_sound` (`on` or `off`). It isn't player data: stats, recovery and sync ignore it.
- If audio is missing or blocked, the game carries on silently. A sound never delays a guess.
- Components use `useSound()` (`play`, `soundOn`, `toggleSound`) and place `SoundButton`, which D04 and D06 put in the header and on the phone's title line. Call `play` where the player acts, such as in the guess handler. Never call it from an effect that also runs for a restored or synced game: `play` can't tell the difference.
- **When:** the guess's sound with the guess, then the new hint 200 ms later, or the results sound as the card opens at 900 ms. Tap is for picking a diagnosis and opening or closing things.
- On an iPhone, silent mode also silences the game, and the player's own music keeps playing. That is the iPhone's default for sounds like these.

### 11.8 What stays the same
The changes this redesign makes to §2.3, §3.2, §6 and the C chunks are already written into those sections.
- **§2.1 stays in force.** `checkAnswer`, `handleSubmit`'s saving and submitting, `lib/localStorage.ts`, `lib/playerIdentity.ts`, stats and recovery keep their behaviour. The game is saved and submitted at the guess, never after an animation. `GamePage`'s `onGameStateChange` and `GameClient`'s props stay, because sync (§9) uses them.
- **Wording that players and tests rely on stays:** "What's the Diagnosis?", "Diagnosis...", "Submit", "View Results", and the toast texts.
- When a game reloads with progress from another device (§9.6), it plays no sounds and no animations.

### 11.9 Results cards (D07, C12)
- 560 px wide on desktop, 358 px on phones, with 24 px (phones 22) between groups; the Featured card uses 20 and 18.
- Daily order: title; squares; answer and citation; "About this condition", closed until tapped; four numbers in one row with thin dividers, no tiles; guess distribution; "You beat N%"; the buttons **Share**, **Copy** and **Learn More**; then the text links Featured Case → (C13) and Archive →. On desktop, Share is full width with Copy and Learn More side by side below it (Kishan, Dec 23). On phones, Share and Copy share a row and Learn More is full width below.
- **Learn More works exactly as it does today**, and How You Compare keeps all its content, even though the prototype draws only one line of it.

As built (D07):
- `components/ResultsModal.tsx` is the daily card, moved out of `GameClient`. C13 adds its two text links at the end of it. C12 can build the Featured card from the same parts: `StatRow`, `GuessDistribution`, `Button` with `variant="pale"` for Learn More, and `HowYouCompare`.
- The labels stay as players know them: Played, Win %, Streak, Max Streak. So do the emojis in the title. How You Compare sits above the buttons at every width, in a box of its own with the `--panel-2` shade (Kishan, Dec 24). The stats popup has the same box.
- `ModalShell` never gets taller than the screen. Its contents scroll and the X stays in its corner. On windows up to 840 px high the gaps get smaller, so Share still shows without scrolling at 1280 × 720.
- `components/ui/Toast.tsx` is every floating message, and `Panel` with `card` is a section of a page.
- The privacy page and the two legal popups have the new look too. Their text is unchanged.

### 11.10 Chunks
Effort, per Kishan: **extra high** for D05, D06 and D07, because they touch the files that hold the game; **high** for the rest.

#### D01 Quick speed fixes (high)
- **Build:** the three download fixes in §11.1 (logo, wordmark prefetch, annotated image).
- **Done when:** a Playwright test shows that a fresh load requests no annotated image and no second copy of `/`; focusing the guess box requests the annotated image; a finished game that is reopened still shows it; the logo is under 10 KB and looks the same at 46 px on a 2× screen.

#### D02 Tokens and shared parts (high)
- **Read:** §11.2, `globals.css`, `components/ui/*`, `PageBackground.tsx`.
- **Build:** the tokens, the components, the plain background, and a `/dev/ui` page (development only) showing every component in both themes.
- **Done when:** Kishan approves `/dev/ui`; no `backdrop-filter` is left in the app; the stats guard and daily e2e tests pass.

#### D03 Sound (high)
- **Read:** §11.7, `Sounds.dc.html`.
- **Build:** `lib/sound.ts`, `hooks/useSound.ts`, `components/ui/SoundButton.tsx`.
- **Done when:** unit tests cover muted, saved choice, missing audio, and silence before the first tap; Kishan has listened on an iPhone and a laptop.

#### D04 Header (high)
- **Read:** §11.3, `TopBar.tsx`.
- **Build:** the new header and phone menu, with room for §9's Save progress and C13's Featured Case.
- **Done when:** it matches the prototype at 1440, 1180, 1024 and 390 px with nothing overlapping at 360 px; every item works by keyboard; e2e specs that used the old Archive button are updated and listed in the PR.

#### D05 Daily game, desktop (extra high)
- **Read:** §11.2 (scan layer), §11.4, §11.6, `Main.dc.html`, `GamePage.tsx`, `GameClient.tsx`, `DiagnosisAutocomplete.tsx`.
- **Build:** the two columns, the bubbles, the guess bar, sound calls, and the 900 ms results timing. Archive days use the same page.
- **Done when:** e2e covers a win on guess 1, a win on guess 3 with a close guess, a loss, and a refresh in the middle of a game and during the 900 ms wait (the result is already saved); filling a bubble causes no layout shift; it fits at 1280 × 720; portrait, square and wide pictures look right; the saved game, stats and submitted result are identical to `main` for the same guesses (stats guard).

#### D06 Daily game, phone (extra high)
- **Read:** §11.5, `Mobile.dc.html`.
- **Done when:** a full game works at both phone sizes in §11.5; no blank bubble ever shows; the picture and guess bar never leave the screen with the keyboard open; Kishan has tried it on a real iPhone and an Android phone.

#### D07 Results, stats and the other pages (extra high)
- **Build:** the results card, stats, feedback, cookie banner, recovery message, zoom view, About and Install in the new style. The results card keeps everything it has today, including the citation, About this condition, How You Compare and Learn More (layout in §11.9).
- **Done when:** every modal and page is checked at 1440 and 390 px, and no old style is left; Learn More opens the same link as on `main`.

#### D08 Speed and smoothness check (high, with C18)
- **Done when,** compared with `main` on the same machine and puzzle: the first load downloads at least 150 KB less, not counting the Featured Case button; JavaScript on the daily page grows by no more than 15 KB compressed; layout shift during a full game on desktop is 0.02 or less, and on phones only the bubble list moves; a guess shows its result within 100 ms at 4× CPU slowdown; the mobile Lighthouse score is no lower.
