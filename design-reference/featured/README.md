# Featured Case design reference

Companion to `../FEATURED_PLAN.md`, which wins on any conflict.

## screens/
Screenshots of the final prototype (Dec 4, 2026). Text in brackets (`[Sample clue]`, `[contributor]`) and the stats numbers are placeholders.

| File | Shows | Chunks |
|---|---|---|
| `01-mobile-case-states.png` | Mobile Featured page: start, after 1 wrong guess (hint-only stage), after 3 (CT + labs unlocked), an all-open MRI case, and the results card | C06, C09, C12 |
| `02-desktop-start.png` | Desktop at the start, with the empty-state text and locked study boxes | C06, C10 |
| `03-desktop-after-3-guesses.png` | Desktop mid-game: guess pills, coloured clue cards, labs, path and boxes | C10 |
| `04-desktop-results.png` | Desktop results card with the countdown | C12 |
| `05-daily-mobile-popups-archive.png` | Daily mobile with the feature popup, the Sunday reminder, the Featured Case button; mobile archive | C13, C14, C15 |
| `06-daily-desktop.png` | Daily desktop header with the Featured Case #12 button | C13 |
| `07-archive-desktop.png` | Desktop archive: sidebar and two-month calendar with the Case column | C14 |
| `08-results-and-lab-cards.png` | Featured results (won and lost), daily results card with the new buttons, lab card | C07, C12, C13 |

## prototype/
The prototype's source, built in Claude Design. Each `*.dc.html` file is one screen or component:

- The markup between `<x-dc>` and `</x-dc>` is the layout, with inline styles holding the exact sizes and colours.
- `{{name}}` is a value computed in the `renderVals()` method of the `class Component extends DCLogic` script at the bottom. Read that method to see how each value is worked out (colours by result, path fill, timings).
- `<sc-for list=… as=…>` is a loop, `<sc-if value=…>` a condition, `<dc-import name="X" some-prop="…">` embeds `X.dc.html` with props.
- CSS animations are in the `<style>` block inside `<helmet>`.
- `support.js` is the prototype runtime and is **not** included or needed.

Port the look and behaviour into the app's React components and Tailwind/CSS. Do not copy the DCLogic classes or the inline-style approach. Use only the `purple` palette in `core` (`pal()`), the default; ignore `original`, `balanced` and `bold`.

| File | What it is |
|---|---|
| `Challenge.dc.html` | Mobile Featured page (header, picture path, viewer, clue list, guess bar, menu, full screen, results modal, entry overlay). Logic: `submitGuess()` (unlock sequence), `common()` (card colours), `renderVals()` (path) |
| `ChallengeDesktop.dc.html` | Desktop Featured page (study boxes with path, guess pills, empty state) |
| `ChallengeResults.dc.html` | Featured results card: reveal timings, count-up, countdown, share text |
| `Viewer.dc.html` | Stack and single-image viewer behaviour: wheel, drag, rail, cine, zoom, counter fade, one-time hint. The drawn "scans" are placeholders for real slices |
| `GuessBar.dc.html` | Guess bar and autocomplete |
| `LabPanel.dc.html` | Lab card |
| `PacsBg.dc.html` | Background variants: `featured` (desktop, with DICOM layer), `featured-plain` (mobile), `pacs` (daily), `plain` (archive) |
| `DailyMobile.dc.html`, `DailyDesktop.dc.html` | Daily page header changes and the purple wipe (`enterFeatured`) |
| `DailyResults.dc.html` | Daily results card with reveal, count-up and the two new buttons |
| `Archive.dc.html`, `ArchiveDesktop.dc.html` | Archive, mobile and desktop |
| `Popup.dc.html` | Feature popup and Sunday reminder |

The live prototype (Kishan's account) is in Claude Design as "Radiordle Rounds mockups", page "Final prototype".

## featured_schema.sql
The full database schema for the Featured Case, tested on the live Postgres version with all 69 puzzles. `supabase/migrations/20261223230000_featured_case_tables.sql` is the same file (plan, §4.1).

## featured_conditions_template.sql
The insert-only statement the upload command uses for a guess-list name that is still missing.

## local_database_setup.sql
Builds the daily tables in a new, empty database on your own computer, to try migrations on (plan, §4.4). Never run it on the live database.

## Where the prototype and plan differ
The plan wins. In particular, no credit or citation appears until the game is over (§6.3), although the prototype shows one during play, and a caption can arrive on a later stage than its picture (§3.2).
