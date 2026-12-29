# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## This branch is Learn Anatomy's test site

It is never merged. It is the top Anatomy step (`anatomy/19-review-mode` or later) with the test-site parts of the weekly challenge's test site: a password (`proxy.ts`, checked by `rehearsal.anatomy_password` in the database, so never write it here), and a database schema of its own, `rehearsal` (`lib/rehearsal.ts`), so nothing played here reaches players. To update it, merge the newest Anatomy step into it.

test.radiordle.org shows the branch `claude/project-thread-qqdxeo`, which follows `anatomy/test-site`. To update the address, merge `anatomy/test-site` into that branch. Before Anatomy it was at `0f73b5c`, the weekly challenge's test site.

### To do in the database (left by Tanmay, December 29, 2026)

Both change the live database, so each needs a fresh backup and Kishan's yes first. Delete each point once it is done. The site works without them.

1. **Two functions of the test site are still the old ones**, which write on every request: `rehearsal.anatomy_keep` and `rehearsal.anatomy_match_turn`. Take the new ones from `supabase/migrations/20261225120000_anatomy_tables.sql` and `20261225180000_anatomy_matches.sql` (PR #135), change `create function` to `create or replace function rehearsal.` and every `public.` in them to `rehearsal.`, and run only those two. On December 29 the old ones matched the old migration that way, line for line. Replacing keeps their access rights. Don't run the whole files: the tables are there already.
2. **The index in PR #136** on `game_results`, which makes the count of all guesses faster. That PR says how to run it.

When adding database code, keep in mind that the test site reads the live `game_results`, about 356,000 rows:
- Don't count or list the whole table for each visitor. Keep the answer, as `app/api/global-stats` does.
- A function that a page calls again and again should write only when something changed.
- `anon` requests are stopped after 3 seconds.

## Project Overview

RadWordle is a medical diagnosis guessing game where players identify radiological conditions from X-ray images. Similar to Wordle, players have 6 guesses with progressive hints revealed after each incorrect guess.

## Development Commands

```bash
cd radwordle              # Main application directory
pnpm install              # Install dependencies
pnpm dev                  # Start development server (http://localhost:3000)
pnpm dev:fake             # The same, on made-up data: no database, no keys, nothing saved
pnpm dev:phone            # The same, for a phone on the same Wi-Fi. Prints the address to open
pnpm dev:google           # dev:fake with the real Google sign-in, set up in .env.local
pnpm build                # Production build
pnpm lint                 # Run ESLint
pnpm test                 # Run all tests (vitest)
pnpm test:watch           # Run tests in watch mode
pnpm test:coverage        # Run tests with coverage report
pnpm speed                # Compare the daily game's speed with main, about ten minutes
pnpm featured:check all   # Check the local Featured Case files (W01 or c037 for one case). Reads only
pnpm featured:upload W01     # Upload images to R2 and save the case as a draft (W01, c037 or all)
pnpm featured:schedule --start 2027-01-03   # Give uploaded cases their Sundays
pnpm featured:unschedule W05 # Back to draft, before its Sunday only
pnpm featured:status         # The next 8 Sundays
pnpm archive:systems check   # Compare organ_systems.csv with the database (load saves it)
                             # These five use a local database. --live is for Kishan's launch steps only (plan C17)
```

## Architecture

### Data Flow
- **Server Component** (`app/page.tsx`): Fetches today's puzzle using the scheduling system
- **Client Components** (`components/GamePage.tsx`, `GameClient.tsx`): Handle game state and user interactions
- **Local Storage** (`lib/localStorage.ts`): Persists per-day game state and statistics client-side

### Key Modules

- `lib/supabase.ts` - Supabase client, database queries, puzzle scheduling functions
- `lib/gameLogic.ts` - Day number calculation (EST-based, hardcoded epoch), answer validation
- `lib/localStorage.ts` - Per-day game state persistence, daily statistics, archive statistics
- `lib/playerIdentity.ts` - Player hash management with 3-way redundant storage (localStorage/cookie/IndexedDB)
- `lib/statsCalculation.ts` - Stats calculation from game results (streaks, distribution) — extracted from player-stats API route
- `lib/statsRecovery.ts` - Stats recovery from server when localStorage cleared
- `lib/featuredRecovery.ts`, `app/api/featured-stats/` - The same for finished Featured Cases, on its own keys. `lib/rateLimit.ts` limits how often a visitor can use a server route
- `app/fonts/` - Inter and Baloo 2, stored here with their licences, and the letters of the Google button in Google Sans. Don't use `next/font/google`: it makes builds fail at random
- `components/GameClient.tsx` - Core game logic, guess handling, win/loss detection. A finished game is saved and sent at once; the results open 900 ms later
- `components/ResultsModal.tsx`, `StatsModal.tsx`, `HowYouCompare.tsx` - The results card and the stats popup, and the comparison with other players they share. They only read the statistics. Once a Featured Case is out, the popup has a switch to its stats
- `components/HeaderBar.tsx` - The frame of the daily pages' header. `TopBar` fills it on the game pages and `PageHeader` on the archive, About, Install and Privacy
- `components/ModeButton.tsx` - The Mode button on the right of the daily's header: Daily, Featured Case and Learn Anatomy
- `hooks/useFeaturedLink.tsx` - The way from the daily pages to the Featured Case: the Mode button's list and the results card's link, both with a dot until the case is finished. Without a released case none of it shows
- `hooks/useWipeLink.tsx` - The circle that covers the page on the way, purple to the Featured Case and navy back. Its cover is outside React, so it starts at the tap and stays while one page replaces the other. Only its scale and opacity may change, or phones lag
- `hooks/useFeaturedPrompts.ts`, `components/featured/FeaturedPopup.tsx`, `PreviewStrip.tsx` - The popups that tell daily players about the Featured Case: the weekly reminder on arrival, and the one about the Featured Case itself after they close today's results. The Stats popup can turn the reminders off and on. The hook has every rule about who sees one and when. `getCaseIntro()` in `lib/featured.ts` gives them only what is open from the start
- `components/ui/` - The shared parts of the new look (buttons, popups, cards, numbers, messages). See them all at `/dev/ui` in development
- `components/GuessBubbles.tsx` - The five guesses, each with the hint it was made from. Under 1024px the ones not reached yet are left out, and phones have no blank ones at all. Phones also leave out the guesses and the first bubble, to give the hints room. Screen readers still get them
- `hooks/usePhoneKeyboard.ts` - Fits the phone game to what the on-screen keyboard leaves, so the picture and guess bar stay on screen. Needed on iPhones before Safari 27.3
- `components/PageBackground.tsx` - The light scan layer at the sides of the desktop game pages, for the daily and the Featured Case
- `components/PhoneScan.tsx` - The daily's scan layer on phones: rulers, R and L in the margins, and a CT table in the space the hints leave free
- `components/DiagnosisAutocomplete.tsx` - Searchable dropdown for condition selection with keyboard navigation
- `components/ArchiveBrowser.tsx`, `components/archive/`, `lib/archive.ts` - The archive: every past daily and Featured Case with how the player did. A list of weeks under 1024px, a sidebar and two months from there. It only reads what is saved
- `components/StatsRecoveryProvider.tsx` - Auto-recovery on page load, for the daily and the Featured Case. Shows toast on success
- `components/CookieConsent.tsx` - Mandatory data storage consent banner
- `lib/sound.ts`, `hooks/useSound.ts`, `components/ui/SoundButton.tsx` - Game sounds made with Web Audio, and the mute button. Nothing plays before the first tap
- `components/featured/PictureViewer.tsx`, `FullScreenView.tsx` - The Featured Case image viewer (stacks and single images). `lib/viewer.ts` has its arithmetic, `lib/sliceLoader.ts` downloads the images. Try it at `/dev/viewer` in development
- `components/anatomy/AnatomyViewer.tsx`, `HighlightLayer.tsx` - Learn Anatomy's scan and its highlight. Try it at `/dev/anatomy` in development, on invented scans, or on the built library with `ANATOMY_DATA_DIR` set
- `lib/anatomy/` - Learn Anatomy's rules: `judge.ts` (typed answers), `questions.ts` (which question comes next, Blitz's choices), `session.ts` (one game), `storage.ts` (the only file that saves on the device)
- `components/anatomy/AnatomyApp.tsx` - `/anatomy`: the menu, the game and its end on one page. `hooks/useAnatomyGame.ts` plays a game. Its look is in `anatomy.module.css`. On the live site the page is a 404 until there is a library (`lib/anatomy/source.ts`)
- `components/anatomy/AnatomyReview.tsx`, `ReviewScan.tsx`, `lib/anatomy/review.ts` - Review mode: a scan with its structures named, from the menu or after a miss. It lies over the screen it was opened from and saves nothing
- `components/anatomy/FriendMatch.tsx` - Play a friend, at `/a/<code>`: the lobby, Battle (`BattleGame.tsx`) or Blitz (`AnatomyGame.tsx`), and the end. `hooks/useAnatomyMatch.ts` follows a match by asking `app/api/anatomy/match` again and again, and the database decides who was first
- `components/anatomy/pet/`, `lib/anatomy/pet.ts`, `hooks/useAnatomyPet.ts` - The skeleton beside Streak, Blitz and friend matches. He stands on a pile of right answers in front of a height chart. `pet.ts` has his heights and lines, `art.tsx` the drawings, and in a match he speaks only when the lead changes. Without room for the sides he stands small beside the question
- `lib/anatomy/feel.ts`, `components/anatomy/Scraps.tsx` - How Learn Anatomy feels: a result shows first and its effect plays on top, never in the way of the next press. Scraps, slam and shake are only for a new best or badge
- `lib/archiveSystems.ts`, `components/archive/RandomPuzzleButton.tsx`, `SystemChips.tsx`, `SystemList.tsx` - Random puzzles and organ systems in the archive (`SystemList` is the one for phones). A system is a hint, so the list is fetched in the browser, never on the server, and no day names its own
- `lib/organSystems.ts`, `scripts/archive/` - The ten organ systems of the archive, and the command that loads them into `puzzle_systems`. Players can't read that table; `archive_systems()` gives past days only
- `components/featured/FeaturedShell.tsx`, `FeaturedHeader.tsx` - The frame of every Featured Case page: purple theme, header, scan layer.
- `hooks/useFeaturedGame.ts` - The Featured Case's guessing rules: 6 guesses, and stages that open after wrong ones. Picks up a saved game, saves each guess at once, and sends a finished game once. Shares only `checkAnswer` and the player hash with the daily game
- `lib/featuredStorage.ts` - What the device keeps about the Featured Case, and how its stats and weekly streak are worked out from the saved cases
- `lib/sync/combine.ts` - Every rule for combining a player's progress from several devices (plan §9.3). Only calculates: no storage, no network
- `components/SyncProvider.tsx`, `hooks/useSyncedGame.ts`, `lib/sync/client.ts`, `connect.ts`, `state.ts`, `playLog.ts`, `deviceGames.ts` - Sync on the device (plan §9.6). It sends finished games and guesses and adds what other devices played. `deviceGames.ts` is the only sync code that writes a game day. `lostGames.ts` finds games that a cleared browser had finished but not sent. A cookie that pages can read, `radiordle_connected`, tells it that it was synced
- `app/sync/`, `components/sync/`, `lib/sync/manage.ts`, `hooks/useConnection.ts` - The Save progress page (plan §9.7): sign in with Google, combine, add or remove an account, remove a device, stop syncing, download, delete. It exists only while sync is on. The header leads to it: Save progress until this device is synced, then a small Sync status button. Try it with `pnpm dev:fake`, also with a phone (`pnpm dev:phone`)
- `lib/sync/server/google.ts`, `app/api/sync/google/` - Google sign-in, the only way to sync (plan §9.1, §9.5). `next.config.ts` refuses to build with sync on and a setting missing. Locally, `e2e/fixtures/fakeGoogle.mjs` stands in for Google
- `lib/sync/display.ts`, `hooks/useDisplayStatistics.ts` - The numbers to show: this device's own, or those of all the player's devices while it is connected. Anything that shows stats reads them here, and not from `getStatistics()`
- `app/api/sync/`, `lib/sync/server/`, `lib/sync/saved.ts` - The server side of sync (plan §9.4, §9.5). Every route answers 503 unless `NEXT_PUBLIC_SYNC_ENABLED` is `true`. `keys.ts` makes tokens and hashes, `database.ts` is the only way to the `sync_*` functions, `route.ts` has the rules for every route. Never log a token or request body
- `components/featured/FeaturedGame.tsx` - The Featured Case page, with `ClueList`, `GuessBar`, and `PicturePath` or from 1024px `StudyRow`. `app/featured/renderCase.tsx` loads the case for `/featured` and `/featured/[n]`. `FeaturedResultsModal` is its results card, with `GuessPath` and `NextCaseCountdown`. `lib/share.ts` has its share text
- `components/featured/LabPanel.tsx`, `lib/labs.ts` - The Featured Case lab results card, and how a result is read as low, normal or high. Try it at `/dev/labs` in development
- `components/PrivacyPolicyContent.tsx` - The one copy of the privacy policy, for `/privacy` and the About popup. Update it in any change to what is saved, sent or shared

### Puzzle Scheduling System

The game uses a schedule-based puzzle selection system instead of modulo calculation:

**Day Number Calculation:**
- Epoch: December 29, 2025 (hardcoded - Day 0)
- Timezone: EST (America/New_York) - simple, no UTC conversion
- Day 0 = Dec 29, 2025, Day 1 = Dec 30, 2025, etc.
- Display: Day numbers shown to users are `dayNumber + 1` (Day 1 = first puzzle)

**Puzzle Selection Algorithm (in priority order):**
1. Never-shown puzzles first (`last_shown_day = -1`), sorted by `puzzle_number`
2. Then previously-shown puzzles, sorted by `last_shown_day` ASC (least recent first)
3. Only considers puzzles with `status = 'active'`

**Key Functions in `lib/supabase.ts`:**
- `getTodaysPuzzle()` - Main entry point for today's puzzle
- `getPuzzleForDay(dayNumber)` - Get puzzle for any specific day
- `getScheduledPuzzle(dayNumber)` - Check if schedule exists
- `getNextPuzzleToSchedule()` - Pick next puzzle using algorithm
- `createScheduleEntry()` / `updatePuzzleLastShown()` - Update database

**Schedule Generation:**
- Schedules are generated on-demand when a user loads the game
- Only saves to database for today or past days (not future dev testing)
- Manual scheduling possible via Supabase dashboard (`is_manual = true`)

### Archive Feature

- URL: `/archive` - Browse all past puzzles and Featured Cases. The filter, the chosen months and the chosen organ system last until the site is reloaded, and aren't saved
- URL: `/archive/[day]` - Play specific day's puzzle
- Archive games use separate statistics (no streak tracking)
- Per-day localStorage keys: `radiordle_game_day_0`, `radiordle_game_day_1`, etc.

## Environment Variables

Required in `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=<supabase-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
```

For sync, which is off without them:
```
NEXT_PUBLIC_SYNC_ENABLED=true
# Needed as soon as it is on. All three are server only
SYNC_PEPPER=<at least 32 random characters. Changing it breaks every sign-in and connection>
GOOGLE_CLIENT_ID=<from Google Cloud>
GOOGLE_CLIENT_SECRET=<from Google Cloud>
```

Note: `NEXT_PUBLIC_GAME_EPOCH` is no longer used. The epoch is hardcoded in `lib/gameLogic.ts`.

## Database Schema (Supabase)

```
conditions
├── id (uuid, PK)
├── name (text, unique)
├── category (text)
├── aliases (text[], nullable)
└── created_at (timestamptz)

puzzles
├── id (uuid, PK)
├── puzzle_number (int4)
├── image_url (text)
├── answer (text)
├── difficulty (text)
├── is_active (bool)
├── status (text) ← 'active' | 'retired' | 'draft'
├── last_shown_day (int4) ← -1 = never shown, otherwise day_number
├── hint_1 (text, nullable) ← First hint revealed after wrong guess
├── hint_2 (text, nullable) ← Second hint
├── hint_3 (text, nullable) ← Third hint
├── hint_4 (text, nullable) ← Fourth hint
└── created_at (timestamptz)

puzzle_schedule
├── id (uuid, PK)
├── day_number (int4, unique) ← days since epoch (Dec 28, 2025)
├── puzzle_id (uuid, FK → puzzles.id, nullable)
├── is_manual (bool) ← true if manually scheduled via dashboard
└── created_at (timestamptz)

game_results
├── id (uuid, PK)
├── puzzle_number (int4)
├── won (bool)
├── guess_count (int4) ← 1-5
├── hints_used (int4)
├── time_to_complete_seconds (int4, nullable)
├── player_hash (text, nullable) ← anonymous player ID for stats recovery
├── guesses (text[], nullable)
├── is_first_solver (bool) ← was this the first solve for this puzzle
└── played_at (timestamptz)

game_stats_overall (VIEW - computed from game_results)
├── total_games (bigint)
├── total_wins (bigint)
├── win_rate (numeric)
├── avg_guesses (numeric)
└── unique_players (bigint)

game_stats_by_puzzle (VIEW - computed from game_results)
├── puzzle_number (int4)
├── times_played (bigint)
├── wins (bigint)
├── win_rate (numeric)
└── avg_guesses (numeric)

game_stats_guess_distribution (VIEW - overall guess distribution)
├── guess_count (int4)
├── total_games (bigint)
├── wins (bigint)
└── win_percentage (numeric)

game_stats_guess_distribution_by_puzzle (VIEW - per-puzzle guess distribution)
├── puzzle_number (int4)
├── guess_count (int4)
├── total_games (bigint)
└── wins (bigint)
```

**Relationships**:
- `puzzles.answer` → `conditions.name`
- `puzzle_schedule.puzzle_id` → `puzzles.id`

**Note**: Hints are stored directly on the puzzles table (hint_1 through hint_4) for easier data entry. The `getHintsFromPuzzle()` function in `lib/supabase.ts` converts these to the Hint[] format used by components.

## Analytics & Global Stats

### Two Types of Statistics

1. **Local Statistics** (per-user, localStorage)
   - Stored in `radiordle_statistics` key
   - Tracks: gamesPlayed, gamesWon, currentStreak, maxStreak, guessDistribution
   - Updated via `updateStatistics()` in `lib/localStorage.ts`
   - Displayed in StatsModal

2. **Global Statistics** (all users, Supabase)
   - Stored in `game_results` table, computed via SQL views
   - Submitted when game ends via `submitGameResult()` in `lib/supabase.ts`
   - Used for "How You Compare" section in StatsModal

### Game Result Submission

When a game ends (win or loss), `GameClient.tsx` calls `submitGameResult()` with:
- `puzzle_number` - which puzzle was played
- `won` - true/false
- `guess_count` - number of guesses (1-5)
- `hints_used` - how many hints were revealed
- `guesses` - array of guess strings

### Global Stats Functions (`lib/supabase.ts`)

- `getGlobalStats()` - The overall guess distribution, from `/api/global-stats`. Vercel keeps that answer for an hour, because counting reads every game ever played
- `countGlobalStats()` - The count itself, only for that route. Doesn't use `game_stats_overall`, which often passes the 3 second request limit
- `calculatePercentileBeat()` - Compares user's avg guesses to global distribution, returns percentage of players beaten

### StatsModal "How You Compare" Section

Shows when user has won at least 1 game:
- **Top X%** - User's ranking based on average guess count
- **You beat X% of players** - Based on guess count comparison
- **Global vs User Win Rate** - Side by side comparison
- **Global Avg Guesses** - Community average
- **Total Players** - Total games played globally

## Game Mechanics

### Guess Evaluation System (`lib/gameLogic.ts`)

Each guess is evaluated and returns one of three results:

1. **`correct`** - Exact match (normalized comparison, case-insensitive, punctuation removed)
2. **`partial`** - Related match via:
   - Shared significant word (e.g., "septal" appears in both guess and answer)
   - 5+ character prefix match (e.g., "esoph" matches "esophagus" to "esophageal")
   - Common medical terms filtered out: of, the, a, an, with, disease, syndrome, disorder, condition, injury
3. **`incorrect`** - No match

### Color Feedback System (`components/GuessBubbles.tsx`, `components/GamePage.tsx`)

**Hint Colors** - Each hint is colored based on the *next* guess after it was revealed:
- Green (`#407763`) - Next guess was correct
- Yellow (`#f6d656`) - Next guess was partial match
- Red (`#9e4a4a`) - Next guess was incorrect
- Navy with an amber border - No next guess yet (default)

**Image Border** - The image gets a colored border based on the *first* guess:
- The first guess is made with only the image as context (no hints yet)
- Border reflects how helpful the image alone was for diagnosis
- Same color scheme: green (correct), yellow (partial), red (incorrect)
- A plain navy border until the first guess is made

### Game Flow

1. Player sees image only, makes first guess
2. If wrong, first hint reveals → hint keeps its default color until next guess
3. Each subsequent wrong guess reveals another hint
4. Previous hint gets colored based on the guess that followed it
5. Maximum 5 guesses, 4 hints total
6. Game ends on correct guess or after 5 attempts

## Testing

### Stack

- **Vitest** — test runner (ESM-native, TS-native, supports `@/*` alias)
- **@testing-library/react** + **@testing-library/user-event** — component tests
- **@testing-library/jest-dom** — DOM assertion matchers
- **jsdom** — browser environment for component/integration tests
- **fake-indexeddb** — IndexedDB polyfill for playerIdentity tests

### Test Structure

```
__tests__/
  setup.ts                              # Global setup (jest-dom matchers, scrollIntoView polyfill)
  statsGuard.test.tsx                   # Players' existing data must not change (see below)
  fixtures/
    playerData.ts                       # A long-time player's saved data, for both stats guards
    sync/                               # A real Postgres with the sync migration, a stand-in for Google, made-up players and their browsers. site.ts runs the site's code in them
  unit/
    gameLogic.test.ts                   # checkAnswer, getDayNumber, dayNumberToDate
    supabase.pure.test.ts              # getHintsFromPuzzle, calculatePercentileBeat
    statsCalculation.test.ts           # calculateStatsFromResults (extracted from API route)
    checkMigrations.test.ts            # scripts/check-migrations.mjs
    featuredPuzzles.test.ts            # scripts/featured: reading and checking the puzzle files
    organSystems.test.ts               # scripts/archive: the organ system list
    viewer.test.ts                     # Image viewer: moving, zooming, download order
    useFeaturedGame.test.ts            # Featured Case: winning, losing, repeats, stages, coming back, sending the result
    featuredStorage.test.ts            # Featured Case: saved games, stats and the weekly streak
    useFeaturedPrompts.test.ts         # Featured Case popups: who sees one, when, and what is remembered
    archive.test.ts                    # Archive calendar: dates, weeks, months
    archiveSystems.test.ts             # Archive: loading the organ systems, which days are left to pick
    labs.test.ts                       # Lab results: low, normal or high, ranges, units
    studyNames.test.ts                 # Featured Case: short names such as CT, MR and Slide
    syncCombine.test.ts                # Combining devices: the plan's examples and each rule
    syncCombine.generated.test.ts      # The same on 1,000 made-up players: no number ever drops when a device connects
    anatomySafety.test.ts              # No Anatomy file touches players' existing data or another game's tables
    anatomyLibrary.test.ts             # Checking, building and uploading the library, with invented scans
    anatomyFriend.test.ts              # Friend matches on the device: same questions for both, late answers, who won
    anatomyJudge.test.ts               # Typed answers: right, close, wrong and spelling mistakes
    anatomyPet.test.ts                 # The skeleton: his height, what he is taller than, and what he says when
    anatomyReview.test.ts              # Review mode: what an image names, and where the names go beside the scan
    anatomyGame.test.ts                # Filters, the order of questions, Blitz's choices and the three games
    syncSafety.test.ts                 # No sync file deletes saved data or writes the stats, and one place writes game days
    useSyncedGame.test.ts              # A game that arrives from another device, and what goes in the play log
    syncServer.test.ts                 # Sync: keys, device names, reading what a device sent
    syncGoogle.test.ts                 # Google sign-in: what the site sends, which answers it refuses, shortened addresses
  integration/
    localStorage.test.ts              # All localStorage functions
    anatomyDatabase.test.ts           # The Anatomy tables and functions: access, reports, totals, progress
    anatomyStorage.test.ts            # Learn Anatomy's own keys
    api/anatomy.test.ts               # Reports and totals of the marks, and which library the live site uses
    api/anatomyMatch.test.ts          # Friend matches through their route
    anatomyMatches.test.ts            # Friend matches in the database: who was first, time running out, leaving
    anatomySync.test.ts               # Learn Anatomy in Save progress, from the page's code to a real Postgres
    statsRecovery.test.tsx            # Lost daily stats come back on whichever page is opened first, with what was played since
    featuredRecovery.test.tsx         # Lost Featured Cases come back, and the daily's recovery stays as it is
    syncDatabase.test.ts              # The sync tables and functions: access, saving, deleting, combining
    syncDevice.test.ts                # Sync on the device: page or server stopped at every step, full storage, two tabs, wrong clock, cleared by Safari
    syncDevice.generated.test.ts      # Made-up players with the site's own code on each device: every game counts once
    syncFirstTime.generated.test.ts   # Players with games who continue with Google: the same numbers and data as a twin who never does
    syncPlayers.generated.test.ts     # Made-up players on several devices through the sync routes: nothing is lost
    api/
      feedback.test.ts                 # POST /api/feedback
      player-stats.test.ts             # GET /api/player-stats
      featured-stats.test.ts           # GET /api/featured-stats
      global-stats.test.ts             # GET /api/global-stats: kept for an hour, failures never
      set-player-id.test.ts            # POST/GET /api/set-player-id
      sync.test.ts                     # Every route under /api/sync
      syncGoogle.test.ts               # The Google routes: every way a sign-in can fail, a second account, combining, nothing readable kept
  component/
    DiagnosisAutocomplete.test.tsx     # Filtering, keyboard nav, validation
    GameClient.test.tsx                # Guess flow, win/loss, persistence, sounds, results timing
    GuessBubbles.test.tsx              # What each of the five bubbles shows
    ArchiveBrowser.test.tsx            # Weeks, months, sidebar, filter, no cases yet
    ArchiveSystems.test.tsx            # The archive's random puzzle button and organ systems
    CookieConsent.test.tsx             # Consent flow
    anatomyPet.test.tsx                # The height chart follows the score, and he is quiet in a match
    LabPanel.test.tsx                  # Lab results card
    SavePage.test.tsx                  # The Save progress page: every step, every failure, focus
    ResultsModal.test.tsx              # Results card and stats popup: numbers, Featured Case switch, Learn More, share text, links
    featuredLink.test.tsx              # The links between the daily and the Featured Case: name, dot, both wipes, prefetching
    ClueList.test.tsx                  # Featured Case clues: order, guesses, empty stages
    FeaturedPopup.test.tsx             # Featured Case popups: wording, buttons, the moving strip
    FeaturedResultsModal.test.tsx      # Featured Case results card: numbers, path of stages, share text, credits, countdown
```

### Config

- `vitest.config.ts` — central config with `@/*` alias, `node` default environment
- Per-file jsdom override via `// @vitest-environment jsdom` comment at top of file
- `__tests__/setup.ts` — global setup loaded for all tests

### Mocking Patterns

| Dependency | Mock approach |
|---|---|
| **Supabase** | `vi.mock('@supabase/supabase-js')` with chainable `.from().select()` |
| **Sync database** | `openDatabase()` in `fixtures/sync/database.ts`: PGlite, a real Postgres inside the test, with the real migration |
| **localStorage** | jsdom's built-in `localStorage` with `clear()` in `beforeEach` |
| **Environment vars** | `vi.hoisted()` to set `process.env` before module-level Supabase client init |
| **Next.js Image/Link** | Simple HTML element mocks |
| **Next.js navigation** | `vi.mock('next/navigation')` with stub router |

### Key Testing Notes

- **`vi.hoisted()`** is required for setting env vars and declaring mock variables — `vi.mock()` factories are hoisted above `const` declarations
- **jsdom lacks `scrollIntoView`** — polyfilled as a no-op in `setup.ts`
- **`lib/statsCalculation.ts`** was extracted from `app/api/player-stats/route.ts` to enable unit testing of streak/distribution calculation

### Stats Guard

`__tests__/statsGuard.test.tsx` and `e2e/tests/stats-guard.spec.ts` seed a long-time player's data, use the whole site, and compare every existing key byte for byte. The expected values are what the live site does today. If a guard fails, fix the change, not the expected values.

### CI Pipeline

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes to `main`, `feature/featured-case` and `feature/anatomy`, and on PRs into them:
- **Lint & Type Check** — `pnpm lint` + `node scripts/check-migrations.mjs` (migrations may only add new things) + `pnpm tsc --noEmit`
- **Tests** — `pnpm test` (1542 tests across 75 files)
- **Production Build** — `pnpm build`

All three jobs run in parallel. Fake Supabase env vars are set at the workflow level.

### Speed Check

`pnpm speed` (`scripts/speed/`) builds this folder and `origin/main`, serves both on the same made-up puzzle, and checks the limits of plan §11.10, D08: downloads, JavaScript, layout shift, how soon a guess shows its result on a slowed-down processor, and Lighthouse. It isn't part of CI, because timings need a quiet machine. Run it after a change to the daily page. `--only downloads`, `--only games` and `--only lighthouse` run one part.

### E2E Tests (Playwright)

```bash
pnpm e2e                  # Run all E2E tests (headless)
pnpm e2e:headed           # Run E2E tests with browser visible
pnpm e2e:ui               # Open Playwright's interactive UI
```

**Stack**: Playwright with Chromium, tests against a dev server on made-up data.

**Config**: `playwright.config.ts` — auto-starts `pnpm dev:fake` on `http://localhost:3000`. Stop your own dev server first: the tests refuse to use one that is already running, because it may be connected to the live database.

**Test Structure** (259 tests across 32 files):
```
e2e/
  fixtures/
    helpers.ts                        # Shared utilities, selectors, mocks
    fakeSupabase.mjs                  # Stands in for Supabase with invented puzzles
    syncDatabase.mjs                  # The Postgres for sync, also used by the unit tests
    syncDevices.ts                    # A laptop and a phone, and syncing them on the Save progress page
    globalTeardown.ts                 # Fails the run on a forbidden write or an outside address
    productionSite.ts                 # Builds and serves the site for page-speed.spec.ts
  tests/
    stats-guard.spec.ts              # Players' existing data must not change, desktop and phone
    page-speed.spec.ts               # What a visit downloads, on a production build
    first-time-user.spec.ts          # Cookie consent, full game flow, persistence
    daily-desktop.spec.ts            # The daily page from 640px: wins, loss, refreshes, nothing moves, window sizes
    daily-phone.spec.ts              # The daily page on phones: full games, no blank bubbles, keyboard open and closed
    losing-game.spec.ts              # 5 incorrect guesses, hints, game over
    archive-mode.spec.ts             # Archive browsing, separate stats, WON badge
    archive-page.spec.ts             # The archive page: fits at every size, statuses, filter, changes nothing
    archive-random.spec.ts           # Random puzzles of one system, what they save, nothing in the page source
    autocomplete.spec.ts             # Dropdown, keyboard nav, validation
    toast-notifications.spec.ts      # Correct/incorrect/partial toasts
    mobile-responsive.spec.ts        # iPhone 12 viewport (390x844)
    stats-recovery.spec.ts           # localStorage recovery from cookie/IndexedDB
    network-failure.spec.ts          # Supabase down, graceful degradation
    multi-day-progression.spec.ts    # Per-day state, streaks, guess distribution
    guess-time-tracking.spec.ts      # Time tracking in localStorage
    viewer.spec.ts                   # Image viewer with mouse, keyboard and touch
    labs.spec.ts                     # Lab results card fits at every width
    results-and-pages.spec.ts        # Both results cards, popups and pages in the new look, at 1440 and 390px
    featured-frame.spec.ts           # The Featured Case page's header, colours and scan layer
    featured-phone.spec.ts           # The Featured Case on a phone: a loss, a win, timings, sizes, keyboard open and closed
    featured-desktop.spec.ts         # The Featured Case from 1024px: a loss, a win, window sizes, nothing moves
    featured-link.spec.ts            # From the daily to the Featured Case and back: button, dot, both wipes, results card links
    featured-popup.spec.ts           # The popups before and after the daily: once, turned off, sizes, first visit, less motion
    featured-recovery.spec.ts        # Lost Featured Cases come back, alone or with the daily's stats
    google-sign-in.spec.ts           # Signing in with Google: save, connect, a second account, combine, cancel, everything lost, delete and bring back
    save-progress.spec.ts            # The Save progress page with two browsers: combine, shared computer, remove, stop syncing, delete, server down
    sync.spec.ts                     # Two browsers: win or start on one and see it on the other, offline, recovered, server down
    anatomy-review.spec.ts           # Review mode: scrolling, picking, tapping on a phone, and there and back after a miss
    anatomy-friend.spec.ts           # Two browsers in one match: Battle, Blitz, reload, lost connection, leaving, sizes
    featured-saving.spec.ts          # Coming back to a Featured Case: refreshes, results sent once, desktop and phone
```

**Key Patterns**:
- **One layout for every width**: the game has a single guess box, restyled per width. The header still has parts that are hidden at some widths, so the helpers use Playwright's `:visible`.
- **Answer extraction**: `extractCorrectAnswer()` parses the RSC flight data from `document.documentElement.innerHTML`. RSC uses escaped quotes (`\"answer\":\"...\"`) on initial page load.
- **Archive page navigation**: Use `page.goto(href)` (full page load) instead of clicking archive links (client-side navigation) to ensure answer data is embedded in HTML.
- **No real database**: `fakeSupabase.mjs` answers every Supabase call, from the server and the browser. `mockSupabaseClientCalls()` in the older specs doesn't intercept anything, because it looks for the Supabase address where Next.js doesn't put it.
- **CI Workflow**: `.github/workflows/e2e.yml` — needs no secrets, installs Chromium, uploads HTML report artifacts on failure.

## Dev Testing

Use URL parameter `?day=N` in development to test specific days:
- `localhost:3000?day=0` → Day 0
- `localhost:3000?day=50` → Day 50

Note: Future days in dev return puzzles but don't save to database.

## Player Identity & Data Protection

### Player Hash System (`lib/playerIdentity.ts`)

Anonymous player identification for stats recovery. Hash stored in 3 locations for redundancy:

1. **localStorage** - Primary, fast access
2. **Cookie** (`radiordle_pid`) - Survives localStorage clears, 1-year expiry
3. **IndexedDB** (`radiordle_identity`) - Separate storage, often survives when localStorage cleared

**Key Functions:**
- `getOrCreatePlayerHash()` - Main entry point, async, uses singleton pattern to prevent race conditions. Returns a hash that is only in the backups without putting it back in localStorage: only the stats recovery does that
- `checkBackupStorageOnly()` - Check backup locations WITHOUT restoring (used before recovery)
- `syncExistingHashToBackups()` - Ensures existing users get their hash backed up
- `storePlayerHash()` - Saves to all 3 locations

### Stats Recovery System (`lib/statsRecovery.ts`)

Recovers player statistics from server when localStorage is cleared but cookie/IndexedDB preserved.

**Flow:**
1. `StatsRecoveryProvider` runs on every page load (in `layout.tsx`)
2. A hash in the backups but not in localStorage means the data was lost and recovery hasn't finished
3. Fetches stats from `/api/player-stats?hash=xxx`
4. Restores to localStorage, adds guess time and dailies played since the loss, then puts the hash back and shows success toast
5. If the server can't answer, the hash stays out of localStorage, so a later page (offline) or visit (429, 5xx) tries again

**Key Functions:**
- `attemptStatsRecovery()` - Auto-runs on load, not again in a session after a 429 or 5xx
- `forceStatsRecovery()` - Manual trigger (for future "Recover Stats" button)

### Featured Case recovery (`lib/featuredRecovery.ts`)

Runs beside the daily's recovery, and neither waits for or touches the other. It restores the finished cases, and the stats are worked out from them. Each device with a player ID asks once, because lost cases look the same as none. It must only read the player ID, never create or restore it: the daily's recovery runs only while the ID is missing from localStorage.

### Recovery API (`/api/player-stats`)

- Calculates stats from `game_results` table by `player_hash`
- Maps puzzle_number → day_number via `puzzle_schedule` for streak calculation
- Rate limited: 10 requests/minute per IP
- Returns: gamesPlayed, gamesWon, streaks, guessDistribution

### Cookie Consent (`components/CookieConsent.tsx`)

- Mandatory acceptance (no decline option)
- Uses localStorage, not actual HTTP cookies for game data
- Consent stored in `radiordle_cookie_consent` key

### Data Storage Keys (localStorage)

| Key | Purpose |
|-----|---------|
| `radiordle_player_hash` | Anonymous player ID |
| `radiordle_statistics` | Daily stats (games, streaks, distribution) |
| `radiordle_archive_statistics` | Archive-only stats |
| `radiordle_game_day_[N]` | Per-day game state |
| `radiordle_cookie_consent` | Consent status |
| `radiordle_feedback_cooldown` | Feedback rate limiting |
| `radiordle_sound` | Sound `on` or `off` (a device setting, not player data) |
| `radiordle_viewer_hint` | `seen` once the image viewer's zoom hint has shown (a device setting) |
| `radiordle_featured_case_[N]` | One Featured Case: guesses, pictures, result |
| `radiordle_featured_statistics` | Featured Case stats and weekly streak. Read them with `getFeaturedStatistics()` |
| `radiordle_featured_prompts` | Which Featured Case popups were seen or turned off |
| `radiordle_featured_looked_up` | `true` once this device has asked the server for lost Featured Cases |
| `radiordle_play_log` | Every game finished on this device since sync came out: how it was played and when. Only added to, for every player |
| `radiordle_sync_state` | Whether this device is connected, and its copy of what is saved |
| `radiordle_sync_backup` | Everything from before the first connection. Never changed or removed |

### Known Limitations

1. **Streaks not perfectly recoverable** - Server has game results but not original streak state
2. **Archive stats not recovered** - Only daily statistics restored
3. **`totalGuessTime` not recovered** - Server doesn't store per-guess timing

## Learn Anatomy (in progress, on `feature/anatomy`)

A third mode for learning to name structures on scans. Before any work on it, read `design-reference/ANATOMY_PLAN.md` in full. It has the rules, the limits and the steps (A01 to A19; the archive's A01 and A02 below are older and unrelated). Each step is a branch `anatomy/NN-slug` with a PR into `feature/anatomy`, never into `main` or `feature/featured-case`. Summarize each step for Kishan, wait for approval, then squash-merge it. Every Anatomy file has `anatomy` in its path, so that `anatomySafety.test.ts` checks it. Never commit scans, marks or the structure list.

## Next launch: Featured Case, sync, archive and redesign (in progress)

The weekly Radiopaedia Featured Case (C chunks), progress sync (S), archive additions (A) and the site redesign (D) are being built on `feature/featured-case` and go live together. The plan lists the effort level for each chunk. Before any work on it, read `design-reference/FEATURED_PLAN.md` in full, then `design-reference/featured/README.md`. The plan wins over any other note. Each chunk is a branch `fc/NN-slug` with a PR into `feature/featured-case`, never into `main`. Summarize each step for Kishan, wait for approval, then squash-merge it.

The limits below repeat plan §2.1 and §2.2. They apply to every chunk. Sync has one exception, for `radiordle_game_day_*`, described in plan §9.2. No player may ever lose progress: follow plan §9.9.

### 2.1 Never touch
| Area | Limit |
|---|---|
| Player data in the browser | Featured code never writes or deletes any existing `radiordle_*` key: `radiordle_statistics`, `radiordle_archive_statistics`, `radiordle_game_day_*`, `radiordle_player_hash`, `radiordle_cookie_consent`, `radiordle_feedback_cooldown`, `radiordle_recovery_attempted`, the `radiordle_pid` cookie and the `radiordle_identity` IndexedDB. It may read the hash through `getOrCreatePlayerHash()` and read the daily stats for the archive page |
| Existing database tables and views | `game_results`, `puzzles`, `puzzle_schedule`, `hints` and every existing view: no schema change, and no insert, update or delete from featured code. `conditions` may only receive **new rows** |
| Daily scheduling | Featured code never calls `getPuzzleForDay`, `getTodaysPuzzle`, `createScheduleEntry` or `updatePuzzleLastShown`. The first two write to `puzzle_schedule` and `puzzles` when a day has no entry |
| Daily game code | `lib/gameLogic.ts` existing functions, `lib/localStorage.ts`, `lib/playerIdentity.ts`, `lib/statsRecovery.ts`, `lib/statsCalculation.ts` and the game loop in `components/GameClient.tsx` keep their behaviour. The only daily files that change are listed in plan §2.3 |
| `main` and the live site | No push or PR to `main` except C19. Claude Code merges chunk PRs into `feature/featured-case` only, after Kishan approves that step (plan §2.4). **Claude never merges anything into `main`, by any command,** and never changes the live website's settings. The live database may only receive a create-only migration, after a fresh backup and Kishan's approval of that step (plan §4.4). C17 live steps and the C19 merge are Kishan's |
| Cloudflare R2 | Write only new objects under `featured/`. Never list-and-delete, overwrite, rename or change settings of anything else in the bucket |

### 2.2 The repository is public
Anyone can read every file, branch, commit message and PR on GitHub.
- **Never commit** keys or `.env` files, the catalog CSV (it holds Radiopaedia's text), or case images.
- Puzzle content (`puzzles.json`) lives next to the images in Kishan's local folder, where the commands read it, so it isn't needed in the repo. Kishan is fine with future answers being readable, so naming one in a test or PR is not a problem.
- The local folder's path is `FEATURED_DATA_DIR` in `.env.local`.
- Tests and demos use invented cases (`__tests__/fixtures/featured/`), so they don't break when a puzzle is edited.
