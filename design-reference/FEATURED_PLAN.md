# Radiopaedia Featured Case: build plan for Claude Code

_Version 2, December 23, 2026. Replaces the December 4 version._

> **Claude Code: read this whole file before any chunk.** It is the single source of truth for the feature. Where it and anything else disagree, this file wins. Then the screenshots in `design-reference/featured/screens/`, then the prototype source in `design-reference/featured/prototype/`. Older notes and mockups (`Ladder`, `Main`, `Desktop`, `EntryPoints`, `Popups`, `Results`, `ArchiveCalendar`) are rejected options and must be ignored.

Status checklist (each chunk PR ticks its own box):

- [x] C00 Plan in repo
- [ ] C01 Stats guard
- [ ] C02 Database
- [ ] C03 Puzzle file reader and checker
- [ ] C04 Ingest, upload and scheduling
- [ ] C05 Image viewer
- [ ] C06 Featured theme and shell
- [ ] C07 Lab card
- [ ] C08 Featured guess logic (daily untouched)
- [ ] C09 Featured page, mobile
- [ ] C10 Featured page, desktop
- [ ] C11 Saving progress and results
- [ ] C12 Featured results card
- [ ] C13 Daily page changes
- [ ] C14 Archive
- [ ] C15 Popups
- [ ] C16 Stats modal and recovery
- [ ] C17 Cases loaded and scheduled (Kishan)
- [ ] C18 Device and regression pass
- [ ] C19 Go-live PR (Kishan merges)

---

## 1. What we are building

A weekly puzzle beside the daily game. Every Sunday at midnight US Eastern, a new **Radiopaedia Featured Case** goes live at `/featured` for 7 days, then moves to the archive at `/featured/[n]`. Radiopaedia has given permission for the name and co-branding.

- The player starts with **the clue** (a short patient presentation) and **at least one picture**.
- They get **6 guesses** (the daily has 5). Guesses use the same autocomplete and the same green / yellow / red feedback as the daily.
- Each wrong guess (1–5) unlocks the next **stage**. A stage is a picture, a picture plus a hint, or a hint only. A lab panel can be added to any stage.
- Pictures are either a **single image** (radiograph, pathology slide, specimen photo) or a **stack** that scrolls like a PACS viewer.
- Featured Case stats, streak and progress are **completely separate** from the daily's.

## 2. Goals and limits (every chunk)

**Goal:** add the weekly Featured Case to the live site without changing how the daily game plays, what it saves, or anyone's stats.

### 2.1 Never touch
| Area | Limit |
|---|---|
| Player data in the browser | Featured code never writes or deletes any existing `radiordle_*` key: `radiordle_statistics`, `radiordle_archive_statistics`, `radiordle_game_day_*`, `radiordle_player_hash`, `radiordle_cookie_consent`, `radiordle_feedback_cooldown`, `radiordle_recovery_attempted`, the `radiordle_pid` cookie and the `radiordle_identity` IndexedDB. It may read the hash through `getOrCreatePlayerHash()` and read the daily stats for the archive page |
| Existing database tables and views | `game_results`, `puzzles`, `puzzle_schedule`, `hints` and every existing view: no schema change, and no insert, update or delete from featured code. `conditions` may only receive **new rows** |
| Daily scheduling | Featured code never calls `getPuzzleForDay`, `getTodaysPuzzle`, `createScheduleEntry` or `updatePuzzleLastShown`. The first two write to `puzzle_schedule` and `puzzles` when a day has no entry |
| Daily game code | `lib/gameLogic.ts` existing functions, `lib/localStorage.ts`, `lib/playerIdentity.ts`, `lib/statsRecovery.ts`, `lib/statsCalculation.ts` and the game loop in `components/GameClient.tsx` keep their behaviour. The only daily files that change are listed in §2.3 |
| `main` and the live site | No push or PR to `main` except C19. Claude Code never merges any PR and never applies a migration to the live database |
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

If a chunk seems to need any other daily change, stop and ask Kishan.

### 2.4 Working rules
1. **Branches.** Integration branch: `feature/featured-case` (off `main`). Each chunk: branch `fc/NN-slug` off the latest `feature/featured-case`, and a PR **into `feature/featured-case`**. Kishan merges.
2. **Green before every PR:** `pnpm lint && pnpm tsc --noEmit && pnpm test && pnpm e2e && pnpm build`. From C01 on, the stats guard must pass. Daily tests may only change where C13 or C14 moves something, and that PR must say which.
3. **Migrations.** Write them as files under `supabase/migrations/`. Do not run them against any remote database. Kishan applies them (§4.4).
4. **Local work uses the test database**, never the live one (§4.4). Playwright must block every write to `game_results`, `puzzles`, `puzzle_schedule` and `featured_results` with `page.route('**/rest/v1/<table>*')` and fail if one gets through.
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
- A stage may be **empty**. The wrong guess still counts, the bar shakes and the toast shows, and nothing else appears: no ring, no picture switch. None of the 69 puzzles has an empty stage today, but the code must allow it.
- A case with all series at stage 0 is an "all open" case; that needs no special code.
- **Unlock sequence after a wrong guess** (mobile and desktop):
  1. 0 ms: the guess bar shakes (0.32 s) and the result toast appears (shown 2.6 s).
  2. 380 ms: the new stage appears. New clue cards slide in (0.36 s). The new path dot pops (0.5 s). For 2.2 s, a ring marks the newest card: `0 0 0 2px rgba(201,178,245,.9), 0 0 18px rgba(201,178,245,.45)`.
  3. If the stage adds a picture, the viewer switches to it with a 0.34 s crossfade. A hint-only stage leaves the viewer on the picture the player had open.
- A correct guess ends the game: toast "Correct!", then the results card opens after 1200 ms. The 6th wrong guess ends the game the same way.
- When the game is over, every stage (0–5) is shown, so players can review the whole case.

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

## 4. Data

### 4.1 Database (C02)
The complete SQL is `design-reference/featured/featured_schema.sql`. Copy it unchanged into `supabase/migrations/<timestamp>_featured_case_tables.sql`. It has been run on Postgres 16 with all 69 real puzzles, and player, script and tamper access were each tested. New guess-list names are added by the upload command with the statement in `featured_conditions_template.sql`, not by a migration.

| Object | Purpose |
|---|---|
| `featured_cases` | One per case: answer, both vignettes and which one is the clue, status, `release_day`, `case_number`, full Radiopaedia citation, `storage_token`, `preview_path`, editor fields, `reviewed_at` |
| `featured_hints` | The 10 hint options per case; `stage_order` 1–5 on the ones used, null = unused |
| `featured_series` | One per picture: `picture_no`, `label`, `kind` (`stack`, `single`, `pathology`, `gross`), `stage_order`, `storage_prefix`, `slice_count`, `start_slice`, size, `caption` with its own `caption_stage_order`, and `source_*` fields (title, author, page, license, credit) when the image is not from this case |
| `featured_lab_panels` / `featured_lab_values` | Panels unlock as a block; values carry range and flag |
| `featured_results` | One per player per case; insert-only |
| views `featured_stats_by_case`, `featured_guess_distribution_by_case` | For "You beat N% of players" and first-solver |
| `featured_today()` | Eastern day number, used by row-level security |
| `featured_save_case(jsonb)` | Saves a whole case in one transaction. Service key only. Never changes status, release day, number or results |
| `featured_player_results(hash)` | One player's own results, for stats recovery (C16) |

Row-level security: players (anon key) can read a case and its parts only once `status in ('scheduled','retired')` and `release_day <= featured_today()`. Unused hints are never readable. A result can only be added for a released case, and can't be read back, changed or removed. Every `grant` is written out, because since October 30, 2026 Supabase no longer opens new tables to its API by itself.

Consequences for the code:
- `featured_results` can't be selected. Insert without `.select()`, and treat error `23505` (already saved) as success. Work out first-solver from `wins` in `featured_stats_by_case` before inserting.
- The live `conditions` table has only `id`, `name`, `created_at`. `CLAUDE.md` and the `Condition` type also mention `category` and `aliases`, which do not exist. Never insert or rely on them.

Origin values (`full_case`, `generated`, `mixed`) are editor-only and never shown to players.

### 4.2 Device storage (C11)
New keys only:
- `radiordle_featured_case_<caseNumber>`: `{ guesses: [{name, result}], startedAt, startedDay, finished, won, lastPictureNo, slices: {pictureNo: sliceIndex} }` (keyed by picture number, because re-uploading a case gives its series new ids)
- `radiordle_featured_statistics`: `{ played, won, distribution: [6 numbers], weeklyStreak, bestWeeklyStreak, lastLiveSolvedRelease }`
- `radiordle_featured_prompts`: `{ featureSeen: bool, lastReminderCase: number, remindersOff: bool }`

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

**Folder matching.** The case is matched on `c037` only, and the picture on its leading number only. The week prefix and labels are for people, so reordering weeks or a typo in a label breaks nothing. Two folders matching the same case or number is an error.

**Fields** (one object per puzzle) and where they go:

| puzzles.json | Database |
|---|---|
| `catalog_n`, `title`, `rid`, `case_url`, `doi`, `case_author`, `citation` | same case; `title` → `radiopaedia_title`, `case_url` → `radiopaedia_url`, `rid` (text) → int |
| `week` | `case_number` when scheduled. `release_date` in the file is a preview: the real date is start Sunday + (week − 1) × 7 days |
| `answer` | `answer` |
| `conditions_name` | the exact existing guess-list row, or null if the name must be added |
| `clue.which`, `clue.origin`, `vignettes` | `clue_vignette`, `clue_origin`, `vignette_broad`, `vignette_narrow`. `clue.text` must equal the chosen vignette |
| `series[]` | `picture_no`, `label`, `kind`, `stage` → `stage_order`, `study_id`, `start_slice` (1-based as counted on Radiopaedia; convert, see §5). `slices` is the expected image count |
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
- The image count matches `slices` (warning, not an error).
- Every `needs_source` picture has a source page, license and credit. A license with ND terms, or with NC terms that isn't Radiopaedia's own, stops that case until Kishan confirms.

### 4.4 Test database, then live
Kishan has agreed to a separate test project. It doesn't exist yet. It is a second Supabase project with the same structure, the guess list, two invented daily puzzles and no player data:
1. Kishan creates the project and runs `design-reference/featured/test_project_setup.sql` in its SQL editor, then imports a CSV export of the live `conditions` table, and `new_conditions.csv`.
2. `.env.local` points at the test project while building. After C02, Kishan applies the migration there.
3. Scripts read `.env.featured.test` by default and `.env.featured.live` only with `--live`. They print the project address first, and `--live` asks the person to type `live`.
4. Kishan applies the migration to the live database only in C17, after a backup. It creates new objects and changes none.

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
- **Crop** uniform black borders. Work out **one crop box for the whole series** (the union over all slices), so the anatomy doesn't jump while scrolling. All slices in a series must end up the same size; if source sizes differ, pad to the largest with black.
- **Resize**, never upscaling: stacks to 768 px on the long edge; `single`, `pathology` and `gross` to 1600 px, because players zoom into them. Convert to WebP quality 80, strip metadata.
- **Stacks over 150 images** (46 of the drafts had one): keep 150 evenly spaced, always including the first and last.
- `start_slice` counts from 1 in the original series. Convert it to the nearest kept image, counted from 0. Null = middle.
- `thumb.webp` (160 px) per series, from the start image. One `preview-v<N>.webp` strip per case for the popups (12–16 frames of 240 px, from a stage 0 picture only, so it spoils nothing).

### 5.3 Upload
- Path: `featured/c<NNN>-<token>/<NN>-<label-slug>/v<N>/<0000>.webp`. The token is 6 random characters, made once per case and kept in `upload.json`. It stops people finding next week's images by guessing the address. `upload.json` also stores each folder's content hash and version, so the test and live databases share the same images.
- S3 API with `@aws-sdk/client-s3`: endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, region `auto`. Env: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Send `Content-Type: image/webp` and `Cache-Control: public, max-age=31536000, immutable`, 8 at a time, retrying failures.
- Unchanged folders are skipped. Changed images go to a new `v<N>`; existing objects are never overwritten or deleted.
- **Order matters:** upload every image, then fetch the first, middle and last address of each series from `images.radiordle.org` and expect 200 and `image/webp`, and only then call `featured_save_case`. An interrupted upload therefore never leaves a broken case in the database.
- `reviewed_at` is set from `puzzles.json`, because Kishan has already reviewed every line in it. If the file's text for a scheduled or released case differs from the database, print the differences and ask before saving.

### 5.4 Commands (in `scripts/featured/`, wired in `package.json`)
`<which>` is a week (`W01`), a case (`c037`), or `all`.

| Command | Does |
|---|---|
| `pnpm featured:check <which>` | Reads everything, changes nothing. One line per case: ready, or exactly what is missing |
| `pnpm featured:upload <which> [--live]` | Check, add missing names to `conditions`, process and upload images, verify, save the case. `all` skips cases that aren't ready and lists them at the end |
| `pnpm featured:schedule --start YYYY-MM-DD [--live]` | Gives every uploaded case its Sunday and number from its week. The start must be a Sunday that hasn't passed. Shows the full list and asks before saving. Never moves a case that is already released |
| `pnpm featured:unschedule <which> [--live]` | Back to draft; only before its release day |
| `pnpm featured:status [--live]` | The next 8 Sundays and their cases; warns if any of the next 4 is empty |
| `/featured/preview/<week>` | Development-only page (404 in production) that plays an unreleased case with the service key, on the server |

## 6. Design spec

Match `design-reference/featured/screens/*.png`; take exact values from the prototype source (file named in each chunk). Fonts stay **Baloo 2** (headings, buttons) and **Inter** (body).

### 6.1 Colour tokens (`[data-mode="featured"]`)
| Token | Value |
|---|---|
| Page background | `radial-gradient(120% 100% at 50% 30%, #2b1650 0%, #160b2a 58%, #0b0616 100%)` with a glow `linear-gradient(90deg, transparent 8%, rgba(177,140,240,.075) 42%, rgba(177,140,240,.075) 58%, transparent 92%)` |
| DICOM layer | **Desktop only**: the existing `PageBackground` annotation overlay, tinted lavender (`rgba(205,185,255,a)` and `rgba(190,170,255,a)`). **Mobile: none** (plain purple background, no vignette, no grain) |
| Glass header | `rgba(255,255,255,.06)`, `backdrop-filter: blur(14px) saturate(140%)`, bottom border `1px rgba(255,255,255,.14)`, shadow `0 4px 24px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.16)` |
| Sub bar | `linear-gradient(90deg, #3f2470, #6a3fb0 50%, #3f2470)` |
| Clue card, not yet judged | `rgba(143,99,220,.3)`, border `1px rgba(255,255,255,.1)`, radius 12 |
| Result colours | correct `#407763`, partial `#f6d656` (dark text), incorrect `#9e4a4a` (same as daily) |
| Progress path | track `rgba(255,255,255,.12)` 2 px; fill `linear-gradient(90deg, #3f8a74, #5fc2a2)`; open dot `#5fc2a2`; current dot `#fbbf24` with `0 0 0 3px rgba(251,191,36,.35)`; desktop stubs `rgba(95,194,162,.6)`, current stub `#fbbf24` |
| Submit button | `linear-gradient(#fbbf24, #f59e0b)`, text `#000`, glow `rgba(245,158,11,.45)` |
| Desktop "Daily puzzle" button | same amber gradient, text `#000`, border `1px solid rgba(251,191,36,.6)` |
| Mobile "Daily" button | glass: `rgba(255,255,255,.08)`, border `1px rgba(255,255,255,.16)`, white text |
| "See results" button | `linear-gradient(90deg, #8a5ad8, #b18cf0)`, text `#1a0d30` |
| Selected study box (desktop) | `linear-gradient(#8f63dc, #6a3fb0)`, border `#c4a6f5` |
| Menu panel | `rgba(36,20,64,.92)` + blur; Archive and Install items `#fbbf24` |
| Text muted | `#b9a8d9`, citation `#a995cc`, links `#c9b2f5` |

### 6.2 Header
- **Mobile** (Featured page): 56 px glass bar: menu button (44 px, left), wordmark centred (icon 34 px + "Radiordle" Baloo 800 23 px), glass **Daily** button (right). Then a 30 px purple sub bar: Radiopaedia mark (16 px), "Radiopaedia Featured Case", "·", "#12" (Baloo 700 13 px).
- **Desktop** (Featured page): 84 px glass bar: left group Stats, About (i), Feedback, **Archive** (amber outline `#f59e0b`, bg `rgba(245,158,11,.12)`, text `#fbbf24`); wordmark centred (icon 46 px + 30 px text); right **Daily puzzle** amber button. Then a 34 px sub bar (15 px text).
- Mobile menu items, in order: Archive (amber, with icon), Install (amber), About, Feedback, Stats. Stats before the game ends shows the toast "Your stats will appear once you finish the case".

### 6.3 Mobile Featured page (file: `Challenge.dc.html`; screen `01`)
Top to bottom, 24 px side padding, 342 px content width on a 390 px phone (fluid on other widths):
1. **Picture path** (32 px tall): one step per **picture** series in data order (hints never appear here). Open steps: dot + label (600 10 px Inter). Locked steps: a 12 px lock icon and **no label**. Current step: amber dot 12 px, white label. The fill line runs to the last unlocked step (`transition: width .45s`). Tapping an open step shows that picture. For an all-open case the steps are the series names and all are open.
2. **Viewer**, square, full content width (§6.6).
3. **Clue list** (scrolls), **newest first**: the clue card, then hint cards, lab cards and captions in stage order, reversed so the newest stage is on top. Text 14 px / 1.4, padding 10 × 14.
4. **Footer** (pinned, fades from transparent): guess bar (§6.7) while playing, or a "See results" button when over. **No credit, citation or source line appears while playing.** Once the game is over, the citation line (10 px) shows under the "See results" button: `Case courtesy of <author>, Radiopaedia.org, rID <rid>`, linked to the case. This matches the daily, which shows its citation only in the results card. The prototype shows the line during play; ignore that.
- Toast: centred, 104 px above the bottom, 14 px bold, result colour.
- Full screen: tapping expand opens a black overlay with a close (×) button top right, the viewer at full width, and chips for the open series below (only if more than one). The zoom hint "Drag to scroll · pinch or double-tap to zoom" shows **once per device**.

### 6.4 Desktop Featured page (file: `ChallengeDesktop.dc.html`; screens `02`–`04`)
- Two columns, centred, 40 px gap. Left: viewer 650 px; under it the **study row**: a dot-and-stub path (18 px) above one box per picture series (58 px tall, radius 12, 10 px gap). Open box: label (Baloo 700 16) and a sub line (e.g. "120 images", "PA chest"); a small yellow dot `#f6d656` marks a newly unlocked box until it is opened. **Locked box: dashed 2 px border `rgba(255,255,255,.16)`, bg `rgba(255,255,255,.03)`, a lock icon only, no text.**
- Right column (520 px): guess pills (one per guess, result colour, "1. Community-acquired pneumonia"), then clue and hint cards **oldest first** (16 px text), then lab cards, then captions. Before any guess, a dashed box under the clue reads exactly: `Each wrong guess unlocks more: a clue, new imaging, labs or a pathology slide.` Then the guess bar. After the game only, the citation line with `CC BY-NC-SA 3.0` shows below it.
- Toast at the top of the viewer column.

### 6.5 Featured results card (file: `ChallengeResults.dc.html`; screens `01`, `04`, `08`)
Opens as a modal (backdrop `rgba(6,3,14,.86)` mobile, `.82` desktop). Width 358 mobile, 440 desktop. Order:
1. Kicker "Radiopaedia Featured Case · #12"; title "Congratulations!" or "Game Over"; close (×).
2. Six result squares (unused = `rgba(255,255,255,.1)`).
3. **Path of stages seen**: one node per stage reached (labels from series labels, `Clue` for a stage with only a hint or caption, `Labs` for a labs-only stage; an empty stage gets no node). Teal line and outlined nodes; the last node is filled green `#5a9d86` (won) or `#c4736b` (lost).
4. **Desktop only:** "Next case in" with DAYS / HRS / MIN / SEC tiles counting down to the next Sunday 00:00 Eastern, ticking every second (each digit flips when it changes).
5. "The correct answer was", the answer (lavender, Baloo), the citation in italics.
6. Stats: Played, Win %, Weekly streak, Best streak.
7. Guess distribution 1–6; this game's row is green.
8. "You beat N% of players on this case" (from the view), or "N% of players solved this case" on a loss.
9. Share (purple gradient) and Copy; **Full case ↗** (lavender `linear-gradient(90deg, #d9c8fa, #c0a5f2)`, text `#1a0d30`, opens `radiopaedia_url` in a new tab); then two buttons: **Daily puzzle** and **Archive** (amber outline).
10. Credits for every picture with `source_*` fields: its `source_credit` line, linked to `source_url`, with the license linked to `source_license_url`. Open licenses require this; never hide it.

**Reveal animation:** squares flip in one by one (start 220 ms, every 140 ms, 0.42 s each); the path draws left to right (0.5 s), starting 120 ms after the last square; the rest rises in, in order (0.36 s, 80–90 ms apart); stats and distribution bars **count up** from 0 over 900 ms (cubic ease-out) once the rows have risen. Reduced motion: everything appears at once with final numbers.

### 6.6 Viewer (file: `Viewer.dc.html`)
- `StackViewer` (kind `stack`): wheel, vertical drag, slider rail on the right (mobile) or scrub bar along the bottom (desktop), arrow keys / PageUp / PageDown, cine play button (~12 fps), slice position remembered per series. Starts on `start_slice` or the middle slice. Throttle to animation frames and use relative pointer movement (the site sets `html { zoom }` on desktop).
- Slice counter "Im 34/120" **fades in while scrolling and fades out 1 s after**.
- Series label top-left in a monospace 11 px font (e.g. "CT chest, lung window").
- `SingleImage` (kinds `single`, `pathology`, `gross`): the same frame, no rail or counter, tap or expand to zoom.
- Expanded view: pinch, double-tap and wheel zoom, two-finger pan, drag still scrolls slices.
- Preloading: the starting slice first, then outward, 6 requests at a time, with a thin progress bar. Fetch a series only when its stage unlocks. Decode with `img.decode()` before swapping. No sprite sheets.
- `touch-action: none` on the image only. Screen-reader label: "<label>, image 34 of 120. Use arrow keys to change slice."

### 6.7 Guess bar (file: `GuessBar.dc.html`)
Off-white pill containing the input ("Diagnosis…") and the amber Submit button. Dropdown opens **upward**, purple `rgba(29,16,54,.96)` with border `rgba(177,140,240,.5)`, up to 8 matches (scrolls past 232 px), substring match, keyboard navigation as in the daily's `DiagnosisAutocomplete`. Already-guessed names are marked "Already guessed" and can't be picked. Label above: `Guess N/6`.

### 6.8 Lab card (file: `LabPanel.dc.html`; screen `08`)
Grouped by panel (uppercase 11 px panel name). Each row: test name; value in large type, coloured teal when normal, blue `↓` when low, red `↑` when high; unit; range text under it in small type; a slim track with the normal zone shaded and a dot at the value. Text-only results (e.g. "Pending", "E. coli") show as a plain row with no track.

### 6.9 Motion summary
| Moment | Animation | Time |
|---|---|---|
| Entering `/featured` from the daily's Featured Case button | Purple circle wipe grows from the button (`clip-path: circle()` 0 → 150%, `cubic-bezier(.65,0,.35,1)`), then navigate | 550 ms, navigate at 560 ms |
| `/featured` first paint | Purple overlay fades out | 500 ms |
| Wrong or close guess | Guess bar shake; toast | 320 ms; 2.6 s |
| Stage unlock | see §3.2 | 380 ms delay, 360 ms slide, 2.2 s ring |
| Picture switch | Crossfade from 12% opacity and 1.02 scale | 340 ms |
| Results card | see §6.5 | |
| Daily results card | same flip, rise and count-up as §6.5, applied to the daily | |
Under `prefers-reduced-motion: reduce`: no wipe (navigate at once), no shake, fades of 120 ms at most, numbers shown final.

### 6.10 Daily page changes (files: `DailyMobile.dc.html`, `DailyDesktop.dc.html`, `DailyResults.dc.html`; screens `05`, `06`, `08`)
- **Mobile header:** the right button becomes **Featured Case** (purple gradient, Baloo 700), with a 10 px yellow dot (`#f6d656`) while this week's case is unplayed. Archive moves into the menu as the first item (amber).
- **Desktop header:** left group Stats, About, Feedback, Archive (amber outline, unchanged position); right: **Featured Case #12** purple button with the same dot.
- Clicking Featured Case runs the purple wipe (§6.9).
- **Daily results card:** keeps everything it has, adds the §6.5 reveal and count-up, and adds two buttons at the bottom under a divider: **Radiopaedia Featured Case · #12 →** (purple) and **Play more in the Archive** (amber outline).
- Nothing about what the daily saves changes.

### 6.11 Archive (files: `Archive.dc.html`, `ArchiveDesktop.dc.html`; screens `05`, `07`)
- **Mobile:** back button, "Archive" title, filter tabs **All / Daily / Featured Case**, the line "Daily 212/341 · Featured Case 10/12", weekday header Sun–Sat. Then one section per week, newest first: the date range ("Nov 29 – Dec 5"), a purple banner "Radiopaedia Featured Case · #12" with a status pill (Play / ✓ 3/6 / Missed), and a row of 7 day tiles (day number plus Won, Lost or Today; unreleased days are plain numbers). The Daily filter hides banners; the Featured Case filter hides day rows.
- **Desktop:** header with "Daily puzzle" (back) left and "Featured Case #12" right. Left sidebar: "Archive", two stat tiles (Daily 212/341, "84% won · streak 17"; Featured Case 10/12, "8 solved · weekly streak 3"), the same three filters, a card for today's daily ("Review Day 341" / play) and a card for this week's case ("Play Case #12" or "Review Case #12"), and a legend (Won, Lost or missed, Not played, Featured Case). Main area: month navigation (‹ › and a row of month chips) and **two months side by side**, each a Sun–Sat calendar with an extra **Case** column holding that week's case tile (#10, Missed / 3/6 / Play). Weeks before the first case have an empty Case cell.
- Daily days still open `/archive/[day]`; case tiles open `/featured/[n]`. Read-only: the archive writes nothing.

### 6.12 Popups (file: `Popup.dc.html`; screen `05`)
Built on the existing `ModalShell`. At most one per visit, never over the cookie banner or another modal, never on a first-ever visit.
- **Feature popup** (once per device): looping preview strip at the top (CSS `steps()` animation, paused under reduced motion) with the series label and "Im 42/120" overlay; kicker "NEW ON RADIORDLE"; title "Radiopaedia Featured Case"; body "Each week we feature a full, real-world case from Radiopaedia. Scroll through the imaging, read the clinical clues, and make your diagnosis in six guesses."; small text "It runs alongside the daily puzzle with its own stats, so your daily streak isn’t affected."; button "Play Featured Case #12"; link "Not now". Shown right after the player closes today's daily results, or on landing if they already finished today.
- **Sunday reminder** (each new case, if not turned off, skipped in the week the feature popup shows): title "This week’s Featured Case is here"; body "Case #12 includes a chest X-ray and two CT series." plus " You’re on a 3-week weekly streak." only when the streak is 1 or more; button "Play Case #12"; "Not now"; link "Turn off weekly reminders" (toggles to "Weekly reminders off · Undo"). The imaging sentence is built from the series kinds and labels.
- All rules live in one tested hook `useFeaturedPrompts()`.

## 7. Chunks

Each chunk lists: **Read**, **Build**, **Done when**, and the **kickoff prompt**. The general kickoff (paste, then the chunk line):

```
We're building the Radiopaedia Featured Case on Radiordle.
Read design-reference/FEATURED_PLAN.md (all of it) and design-reference/featured/README.md first.
The repo is public: never commit keys, the catalog CSV or case images.
Then do chunk C<NN> only, following its Read / Build / Done when.
Branch off feature/featured-case as fc/<NN>-<slug>. Run the dev server and show me.
Wait for my OK before opening the PR into feature/featured-case. Never touch main.
Never modify or delete existing stats keys or tables.
```

### C00 Plan in repo
- **Build:** create `feature/featured-case` from `main` and push it. Add this file, `design-reference/featured/` (prototype, screens, SQL, README) and a "Featured Case" section in `CLAUDE.md` that points to this plan and repeats §2.1 and §2.2. Add `cases/`, `puzzles.json`, `pathology_sources.json`, `radiopaedia_featured_catalog.csv` and `upload.json` to `.gitignore`. Add `.claude/settings.json` with `permissions.deny` for `Bash(gh pr merge:*)`, `Bash(git push origin main:*)`, `Bash(supabase db push:*)` and `Bash(supabase db reset --linked:*)`.
- **Done when:** the branch exists, the files are on it via PR `fc/00-plan`, and `git ls-files` shows no key, catalog or case image.

### C01 Stats guard
- **Read:** §2, `.github/workflows/*.yml`, `lib/localStorage.ts`, `lib/playerIdentity.ts`, existing e2e specs.
- **Build:** `__tests__/statsGuard.test.ts` (Vitest) and `e2e/stats-guard.spec.ts` (Playwright). They seed every existing key with realistic sample data (a 40-day history, a streak, archive stats, player hash in all three stores), then run: daily play, archive play, open/close every modal, and visit `/featured`, `/featured/1`, `/archive` (these routes may 404 for now; the test must still pass). Afterwards they assert each seeded key is **byte-for-byte identical**. Exception: keys the daily itself legitimately updates when the test plays today's daily; snapshot those after the daily step and compare from then on. Add `scripts/check-migrations.mjs`, run in CI, which fails if any file in `supabase/migrations/` contains `ALTER`, `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` on a table not created in that same file (case-insensitive; `alter table featured_*` and `enable row level security` on new tables are allowed).
  Run the migration check in CI. **Both workflows only run for `main` today: add `feature/featured-case` to their `push` and `pull_request` branches**, or no chunk PR is ever tested.
- **Done when:** the CI jobs run on the chunk's own PR; both tests pass; temporarily writing to `radiordle_statistics` in a scratch commit makes them fail (show this in the PR, then revert); the migration check catches a sample `UPDATE conditions`.

### C02 Database
- **Read:** §4.1, `design-reference/featured/featured_schema.sql`, `lib/supabase.ts`, `types/index.ts`.
- **Build:** the migration file; `getAllConditions()` paging (§2.3, with a test that a list under 1,000 gives the same result and one of 1,500 comes back whole); TypeScript types in `types/featured.ts`; `lib/featured.ts` with `getLiveCase(today)`, `getCaseByNumber(n, today)`, `getArchiveCases(today)` (numbers, release days, status only; no answers), `submitFeaturedResult(input)`, `getCaseStats(caseNumber)`. A fixture mode, `FEATURED_FIXTURES=1` (ignored when `NODE_ENV=production`), makes `lib/featured.ts` return invented cases, because pages load their case on the server where Playwright can't intercept it. Pure helpers from §3.1 in `lib/gameLogic.ts` with tests. Tests using a mocked Supabase client for: hidden before Sunday, unused hints never selected, duplicate result ignored, `played_live` passed through.
- **Done when:** the migration passes the C01 check; unit tests pass; the PR description lists the exact steps for Kishan to apply the migration to the test project (§4.4).

### C03 Puzzle file reader and checker
- **Read:** §2.2, §4.3.
- **Build:** `scripts/featured/puzzleSchema.ts` (zod), `loadPuzzles.ts` (joins the three files, matches folders, maps to the `featured_save_case` payload), `pnpm featured:check`. Tests use invented puzzles and cover each check in §4.3, `;`-separated study ids, a `< 10` range, a name with a trailing space, duplicate labels, a caption on a later stage and an empty stage.
- **Done when:** run locally against the real data folder, `featured:check all` reads all 69 puzzles, reports 226 pictures and lists only missing images; a broken copy of the file gives a clear message for each rule.

### C04 Upload and scheduling
- **Read:** §4.3, §4.4, §5.
- **Build:** `featured:upload`, `featured:schedule`, `featured:unschedule`, `featured:status`, the R2 module, `lib/featuredImages.ts`, and the `/featured/preview/[week]` dev route (can render raw JSON until C09).
- **Done when:** an invented case with a single image, a 200-image stack, a pathology image with an outside source, a later caption, two hints and a lab panel goes into the test project, and every image address built by `lib/featuredImages.ts` loads. Also: the stack has 150 images of identical size including the first and last; a second run uploads nothing; replacing one image makes `v2` and leaves `v1`; stopping halfway leaves the database unchanged; scheduling refuses a Monday; adding a name that already exists with a trailing space adds nothing. Clean up the invented case's database rows, and tell Kishan which test images to remove from R2.

### C05 Image viewer
- **Read:** §6.6, `Viewer.dc.html`.
- **Build:** `components/featured/StackViewer.tsx`, `SingleImage.tsx`, `ViewerFrame.tsx`, a dev page `/dev/viewer` with a 120-slice test stack and a single image.
- **Done when:** Kishan tries it on a real iPhone, an Android phone and desktop and approves; Vitest covers slice stepping, clamping and preload order. **C09 and C10 wait for this approval.**

### C06 Featured theme and shell
- **Read:** §6.1, §6.2, `Challenge.dc.html` header, `ChallengeDesktop.dc.html` header, `PacsBg.dc.html` (variants `featured` and `featured-plain`).
- **Build:** `[data-mode="featured"]` tokens in `globals.css`; `PageBackground` variant `featured` (desktop with lavender DICOM layer, mobile plain); `FeaturedHeader` (glass bar + purple sub bar) for mobile and desktop; the purple entry overlay.
- **Done when:** a `/featured` shell page with the header and background matches screens `01` and `02`; the daily page is pixel-identical to before (Playwright screenshot comparison).

### C07 Lab card
- **Read:** §6.8, `LabPanel.dc.html`.
- **Build:** `components/featured/LabPanel.tsx` with hand-built SVG/CSS tracks.
- **Done when:** it renders the sample panels from the prototype (normal, low, high, `<5`, text-only) to match screen `08`.

### C08 Featured guess logic (daily untouched)
- **Read:** §3.2–§3.4, `components/GameClient.tsx`, `lib/gameLogic.ts`, `components/DiagnosisAutocomplete.tsx`.
- **Build:** `hooks/useFeaturedGame.ts` with its own state (6 guesses, stages, results). It imports `checkAnswer` from `lib/gameLogic.ts` and uses its result as is (§3.3). **Do not refactor `GameClient.tsx`** or move its loop into a shared hook: a little repeated code is safer than changing the game that holds everyone's streaks.
- **Done when:** unit tests cover a win on each guess, a loss, repeats, a `partial` guess, an answer with a trailing space, and every kind of stage including empty; `git diff` shows no change to any daily file.

### C09 Featured page, mobile
- **Read:** §3, §6.3, §6.7, §6.9, `Challenge.dc.html`, screen `01`.
- **Build:** `/featured` in the sitemap; `app/featured/page.tsx` (live case, revalidate 60 s), `app/featured/[n]/page.tsx`, `components/featured/FeaturedGame.tsx` and children (`PicturePath`, `ClueList`, `GuessBar` styling via tokens, toasts, full-screen view). The game state can be in memory for now (C11 adds saving).
- **Done when:** on a phone-sized viewport, a fixture case plays through every stage type (picture, picture + hint, hint only, labs, caption only, empty), the unlock sequence timings match §3.2, an all-open case works, the end state shows every stage, and no credit text or case link is on the page before the game ends. Playwright test covers a 6-guess loss and a 3-guess win.

### C10 Featured page, desktop
- **Read:** §6.4, `ChallengeDesktop.dc.html`, screens `02`–`04`.
- **Build:** the desktop layout at ≥1024 px, the study row with locked boxes, guess pills, the empty-state text.
- **Done when:** matches screens `02` and `03` at 1440 × 900 under the site's `html { zoom }` rules; pointer scrolling on the viewer works at every zoom level.

### C11 Saving progress and results
- **Read:** §3.5, §4.2.
- **Build:** `lib/featuredStorage.ts` (the three new keys); resume mid-game after refresh (guesses, open picture, slice positions by picture number); submit `featured_results` once at game end (retry once on failure; never block the UI); weekly streak update rules with unit tests (live win, live loss, skipped week, archive play, game started Saturday finished Sunday).
- **Done when:** refresh resumes exactly; the stats guard proves no daily key changed; streak tests pass.

### C12 Featured results card
- **Read:** §6.5, `ChallengeResults.dc.html`, screens `04` and `08`.
- **Build:** `components/featured/FeaturedResultsModal.tsx` with the reveal, count-up, desktop countdown (Eastern), share and copy, Full case link, image credits, "You beat N%" from the view.
- **Done when:** matches the screens; the countdown reads correctly at 23:59:59 Saturday Eastern from a device set to another time zone (unit test with a fixed clock).

### C13 Daily page changes
- **Read:** §6.9, §6.10, `DailyMobile.dc.html`, `DailyDesktop.dc.html`, `DailyResults.dc.html`, screens `05`, `06`, `08`.
- **Build:** the Featured Case header button with the unplayed dot and the wipe; Archive into the mobile menu; the daily results card reveal and count-up; the two new buttons on the daily results card. Update `e2e/archive-mode.spec.ts` and any spec that clicked the old Archive button, and list them in the PR.
- **Done when:** stats guard green; daily e2e green; a Playwright test clicks Featured Case and lands on `/featured`.

### C14 Archive
- **Read:** §6.11, `Archive.dc.html`, `ArchiveDesktop.dc.html`, screens `05` and `07`, `components/ArchiveBrowser.tsx`.
- **Build:** rebuild the archive as specified, reading existing daily keys and the new featured keys (read-only).
- **Done when:** both layouts match the screens; the stats guard confirms the archive writes nothing.

### C15 Popups
- **Read:** §6.12, `Popup.dc.html`, screen `05`, `components/CookieConsent.tsx`, `ui/ModalShell.tsx`.
- **Build:** `hooks/useFeaturedPrompts.ts`, `FeaturedPopup.tsx` (both variants), the preview strip player.
- **Done when:** unit tests cover every rule in §6.12 (first visit, consent pending, modal open, feature unseen, reminder for a newer case, reminders off, feature week skips reminder).

### C16 Stats modal and recovery
- **Read:** the existing `StatsModal`, `StatsRecoveryProvider`, `/api/player-stats`.
- **Build:** a Daily / Featured Case switch at the top of the stats modal (daily view unchanged); `/api/featured-stats` that rebuilds featured stats by calling `featured_player_results(hash)` with the anon key (no service key on the website), rate-limited like `/api/player-stats`; the recovery fills featured keys **only when they are empty** and never touches daily keys.
- **Done when:** clearing only featured keys restores them; clearing daily keys still triggers the existing daily recovery unchanged.

### C17 Cases loaded and scheduled (Kishan, with Claude Code helping)
1. Kishan backs up the live database and applies the migration to it (§4.4). Nothing on the live site changes, because no live code uses the new tables yet.
2. `featured:check all`, then `featured:upload all` to the test project. Play at least the first 8 weeks at `/featured/preview/<week>`.
3. `featured:upload all --live`, then `featured:schedule --start <Sunday> --live`.
- **Done when:** `featured:status --live` shows at least 8 filled Sundays. The other puzzles can be uploaded later in batches.

### C18 Device and regression pass
- Full `pnpm lint && pnpm test && pnpm e2e && pnpm build`; manual pass on iPhone Safari, Android Chrome, iPad and desktop Chrome/Safari/Firefox using the checklist in the PR; Lighthouse on the daily page shows no regression of more than 5 points versus `main`.

### C19 Go-live
- Open the PR `feature/featured-case → main` with the full test output. Kishan checks that `featured:status --live` is filled, takes a database backup, merges before the start Sunday, and checks the site that Sunday. If something is wrong, reverting the merge brings the old site back; the new tables can stay. **Claude Code does not merge.**

## 8. Decided defaults and open items

Decided (do not re-ask): 6 guesses; Sunday 00:00 Eastern release; one hint per stage; stage types as in §3.2; single vs stack pictures; new answers go into the shared `conditions` list; separate weekly streak by start time; results share text as in §3.5; purple theme with amber Submit and desktop Daily buttons, teal-and-amber path; no DICOM layer on mobile; no scanner sweep.

Also decided: the repo is public, so keys, the catalog and images stay out of it (§2.2), while readable answers are fine; the 69 finalized puzzles in `puzzles.json` are the content; empty stages are allowed; pathology slides may come from any open-license source with a credit; images are saved with the downloader in Kishan's local folder, with Radiopaedia's permission; the logo is a PNG; all credits (Radiopaedia and outside images) appear only after the game, as on the daily.

Open items for Kishan (the plan works with the defaults shown):
1. **Test database.** Agreed; Kishan creates it before C02 (§4.4).
2. **Start Sunday.** Default: January 17, 2027, which is what the dates in `puzzles.json` assume. It is one setting in `featured:schedule`; pick it when C16 is done.
3. **Logo.** `public/radiopaedia-mark.png`, needed before C06. It shows at 16 px, so 64 px or larger with a transparent background is best. If the background is white, put it on a small white rounded square.
