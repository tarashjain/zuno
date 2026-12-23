# Changelog

All notable changes to **Zuno** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`).
Every release updates `version` in `package.json`, which is displayed automatically in the global page footer.

## [0.7.3] - 2026-12-23

### Added
- **Turn Order Shuffle Transition Animation**: Added a smooth, decelerating shuffle transition (`components/TurnOrder.module.css`) when clicking **Shuffle Turn Order** or **Reshuffle** — players glide through a settling preview with a progress hairline, followed by a staggered reveal of the **Now Playing** spotlight and numbered lineup, with duplicate-click guards, timer cleanup on unmount, and `prefers-reduced-motion` support.

## [0.7.2] - 2026-12-23

### Fixed
- **Buzzer Concurrency, Security & UX Hardening**:
  - Replaced unconditional `boardState` writes in `app/actions/buzzer.ts` with atomic Compare-And-Swap (`updateMany`) + retry loops and monotonic `revision` tracking, preventing dropped buzzes, overwritten team picks, and duplicate `Score` rows under concurrent load.
  - Added `questionNumber`/`openedAtMs` guards on `pressBuzzer`, `expectedActivePlayerId` confirmation on `judgeBuzzer`, tighter `±250ms` reaction-time clamping, and sort-before-truncate queue insertion (`lib/buzzer.ts`).
  - Added phase guards on setup/team-pick/score-adjust actions, cleared `undoStack` on setup/lobby transitions, replaced prior Buzzer `Score` rows cleanly when finishing after re-entering from Game Over, counted only populated teams for `allTeamsLockedOut`, and preserved unrecorded Buzzer scores when ending via header `End Game`.
  - Re-checked room player cap and duplicate names inside `joinSession`'s transaction to close join TOCTOU races.
  - Fixed Screen Wake Lock lifecycle/re-acquisition and stale-poll overwrites in `BuzzerBoard`, added Game Over tie handling, fixed active-player team counts, keyboard/screen-reader buzzing, and `border-2` styling in `BuzzerPlayerView`, reused a gesture-unlocked `AudioContext` (`lib/buzzer-audio.ts`), and split `BuzzerHostView` into `BuzzerHostSetup` and `BuzzerHostConsole` with Finish confirmation and explicit `Wrong & Reopen Fresh`.

## [0.7.1] - 2026-12-23

### Fixed
- **Turn Order UX, Accessibility & Responsive Layout**:
  - Updated desktop navbar breakpoint (`xl` → `2xl`) in `Navbar.tsx` so adding **Turn Order** never overflows or clips right-side controls on `1280px–1440px` viewports.
  - Synced mid-game player name edits directly into the active turn list (`syncEntryNames`) without forcing a reshuffle or resetting the round, and kept Round 1 Turn 1 **Reverse** starting on the new `#1` player.
  - Extracted `components/TurnOrderList.tsx` to keep both components concise, enlarged mobile row action buttons (`36px`) with responsive wrapping, auto-focused newly added player inputs on `Enter`, clarified active row label (`Now`), and tightened ARIA semantics (`aria-atomic`, `aria-current="step"`, unique button labels).

## [0.7.0] - 2026-12-23

### Added
- **Turn Order (`/turn-order`)**: Added a local **Turn Order** tool placed directly beside **Buzzer** in the desktop and mobile navigation bar:
  - Supports **2–20 players** with individual name inputs and unbiased cryptographic Fisher-Yates shuffling (`lib/turn-order.ts`).
  - Includes a live **Now Playing** tracker with **Next Turn** / **Previous** controls, round counter, and **Up next** preview.
  - Supports **Reshuffle**, **Reverse**, **Move Up / Down**, and **Skip / Unskip** adjustments while keeping the active turn synced.

## [0.6.3] - 2026-12-19

### Fixed
- **TileSync Rush Mode 2-Tile Layout, Tap Reliability & Scoring**:
  - Switched Rush Mode from 4 tiles to **2 large side-by-side tiles (Left & Right)** per phone and prevented overlapping spawns on the same `(phone, slot)` with a `220ms` clear gap so tiles always pop cleanly on tap.
  - Added synchronous single-fire tap handling (`onPointerDown` + `onClick` fallback) with immediate per-slot `+1` / `💀 -1` pop feedback and automatic transient retry so taps never silently fail on mobile browsers.
  - Replaced blind `boardState` overwrites in `claimRushTarget` with an atomic Compare-And-Swap (`updateMany`) retry loop plus monotonic `revision` guards in `TileSyncBoard`, eliminating dropped taps and reverted scores when multiple phones tap simultaneously.
  - Simplified Rush Mode scoring to a clear flat **`+1` pt** per valid color tap and **`-1` pt** for `💀` bomb taps on that phone's owner (removing hidden streak bonus discrepancies), and shortened Rush Mode rounds from 90s to **60s**.

## [0.6.2] - 2026-12-18

### Added
- **Share Link Button on All Game Pages**: Added a reusable **🔗 Share Link** button (`components/ui/ShareLinkButton.tsx`) across every `/games/[slug]` page (including Word & Party, Card, Dice, Quick Tools, and Kids n Play games) to copy/share any game URL directly with friends.

### Changed
- **Room Invites Include Link + Code**: Updated `ShareCodeButtons` (`lib/share-text.ts`) so **Message (SMS)** and **WhatsApp** room invites include both the 6-digit room code and the clickable room link.

## [0.6.1] - 2026-12-18

### Fixed
- **Strict Host-Only Lobby for Buzzer & Mafia (Multi-Phone)**: Prevented the room host from joining as a player in **Buzzer** and **Mafia (Multi-Phone)** — replaced the lobby "Join Game" form with a dedicated Host info panel showing live Ready counts, and enforced server-side host-join and host-buzz guards in `joinSession` and `pressBuzzer` while keeping all-players-ready start checks intact.

## [0.6.1] - 2026-12-18

### Fixed
- **Strict Host-Only Lobby for Buzzer & Mafia (Multi-Phone)**: Prevented the room host from joining as a player in **Buzzer** and **Mafia (Multi-Phone)** — replaced the lobby "Join Game" form with a dedicated Host info panel showing live Ready counts, and enforced server-side host-join and host-buzz guards in `joinSession` and `pressBuzzer` while keeping all-players-ready start checks intact.

## [0.6.0] - 2026-12-18

### Added
- **Buzzer (Host-Led Quiz & Trivia Buzzer)**: Added **Buzzer** (`slug: buzzer`, Share Code only, placed right beside **Tiny Decision** in the navbar and Quick Tools) supporting **1 Host + 2–40 players** across **2–10 custom teams** (teams only, no individual mode):
  - **Flexible Team Assignment**: Host sets team count (`2`–`10`) and custom team names, can **Shuffle Evenly**, **Fill Unassigned**, or tap-to-move any player at any time; players can also **pick their own team** directly on their phone when enabled.
  - **Fair Buzz Queue & Team Lockout**: Full-screen team-colored touch buzzers with clock-synced millisecond ordering, 1 buzz per team per question, Queue vs. First-Only modes, Web Audio chime + haptics, and Screen Wake Lock.
  - **Host Judging, Undo & Live Leaderboards**: Instant **Correct**, **Wrong & Next** (locks out that team and promotes the next queued team), and **Wrong & Reopen** controls, manual team `+/−` score adjustments, 5-step **Undo**, collapsible individual player breakdown, and atomic score recording to game history.
  - **Back to Lobby (Add Players)**: Host can return the room to `'lobby'` at any time to let more players join the same room (up to 40 players) while preserving existing teams and scores, then seamlessly resume.

## [0.5.0] - 2026-12-18

### Added
- **Mafia Unified Spec Overhaul (Mode A Multi-Phone + Mode B GM-Led)**:
  - **Shared Core**: Clear Multi-Phone vs. GM-Led mode picker on `/games/mafia`; balanced role composition defaults (fixing 15-player Mafia count), custom role adjuster + validation, and house-rule settings (Doctor self-save, repeat-save lock, reveal-on-death, tie/revote rule, discussion timer, dim anti-peek role card, and full/brief narration toggle); lobby start minimum enforcement + Back to Lobby recovery so rooms cannot be bricked; **Copy Link** & **Copy Code** buttons in room lobbies; inline **Summary Confirm** before Night/Day resolution; multi-step **Undo** (`undoLastMafiaAction`); match event log recap; and non-repeating story rotation across Play Again.
  - **Mode B (GM-Led One Phone)**: Pass-around reveal flow with `✓ Viewed` tracking and re-check confirmation; fast name-button Night & Day entry (replacing dropdowns) with refresh-safe mid-night drafts; live GM Detective thumbs-up/down verdict card (`recordLocalDetectiveCheck`); and double-confirmed GM Roster & Log view.
  - **Mode A (Multi-Phone)**: Sequential night turns (`mafia → doctor → detective → ready`) with identical dim neutral waiting screens (anti-tell), fellow-Mafia pick coordination, secret-ballot voting (changeable until close) with tie revote support, dead-player spectator banner, mid-game disconnect kick, and host transfer / disconnect host takeover (`transferMafiaHost` / `claimMafiaHost`).

## [0.4.1] - 2026-12-18

### Changed
- **Numeric-Only Room Codes**: Updated `lib/room-code.ts` to generate strictly 6-digit numeric room codes (using `node:crypto` `randomInt`, no alphabetic characters) and set `inputMode="numeric"` on `/join` so mobile devices open the number keypad directly.

## [0.4.0] - 2026-12-18

### Added
- **TileSync (Multi-Phone Tabletop Game)**: Added **TileSync** (`slug: tilesync`, Share Code only, 2–16 players) where players lay their phones flat on a table to form one shared multi-screen game board across 4 synced modes:
  - **⚡ Rush Mode**: 90-second race tapping your assigned color & icon across all phones on the table (+10 pts + streaks, 💀 bomb penalties).
  - **🔁 Echo Mode**: Co-op memory game where a glowing pulse hops from phone to phone and players tap the exact sequence back (3 team lives).
  - **🤝 Hold Mode**: Co-op multi-screen ring holds scaling from single-phone holds to cross-table and simultaneous 2-hand holds across 6 stages.
  - **⚔️ Duel Mode**: 5-round head-to-head millisecond reaction test with false-start detection and live ms leaderboards.
- **Server Clock Calibration**: Added `serverNowMs` to `/api/room/[id]/board` so multi-phone clients stay tightly synchronized without external WebSocket infrastructure, plus Screen Wake Lock and Web Audio cues.

## [0.3.1] - 2026-12-15

### Fixed
- **Mobile Tap-to-Reveal Readability**: Upgraded secret reveal controls in **Imposter**, **Mafia**, **Spyfall**, and **20 Questions** from small press-and-hold buttons (where a finger could obscure the revealed text) to large, full-width **Tap to Reveal / Tap to Hide** toggles that display secrets in a dedicated high-contrast panel clearly separate from the button, auto-hiding any previously revealed player in local pass-and-play mode.

## [0.3.0] - 2026-12-10

### Added
- **20 Curated Mafia Stories**: Expanded Mafia to 20 server-only story packs (`lib/mafia-stories.ts`), each with an opening story, nightfall script, 6 unique per-kill narrations, 3 Doctor-save narrations, daytime exile scripts, and Town/Mafia finale endings.

### Changed
- **Automatic Random Story Selection in Mafia**: Removed the manual story selector UI so every new Mafia match automatically deals a random story (avoiding back-to-back repeats on Play Again) while keeping story payloads out of the client JS bundle.

## [0.2.0] - 2026-12-10

### Added
- **Global Version Footer & Changelog**: Added a site-wide footer (`components/ui/Footer.tsx`) showing the current app version (`vMAJOR.MINOR.PATCH` from `package.json` via `lib/version.ts`) and added `CHANGELOG.md` with an automated version-sync test.
- **Mafia Stories & Game Master Narration**: Added 6 atmospheric Mafia story packs (*The Midnight Express*, *Haveli in the Monsoon*, *Grand Hotel Noir*, *Snowbound Chalet*, *Fog Over Pier 9*, and *The Royal Masquerade*) with opening stories, nightfall scripts, 6 unique per-kill narrations, Doctor-save narrations, exile scripts, finale endings, story picker, and collapsible Story Chronicle.
- **User Display Names**: Added optional `User.displayName`, `/account` profile editor (`DisplayNameForm`), `/api/user/profile`, registration display-name input, lobby host badges, pre-filled share-code join names, and graceful `P2022` missing-column fallbacks.
- **5 New Games**: Added **Taboo**, **Mafia**, and **Spyfall** (Word & Party) plus **Simon Says** and **20 Questions** (Kids n Play).
- **Host End Game Flow**: Added host-only inline-confirmed **End Game** button on active rooms (`endGameSession`) with automatic live redirect to the Game Ended summary for connected guests.

### Changed
- **Unified Game UI/UX**: Introduced shared `GameUI`, `KidsLobby`, and `lib/game-catalog.ts`, upgraded the categorized homepage Game Hub, and aligned styling across all game boards.
- **Multiplayer Sync Improvements**: Synced the Psychic's clue on `boardState` in Wavelength and migrated Bollywood Beats to full server-synced multiplayer (`app/actions/bollywood-beats.ts` + `useLiveBoard`).
- **Performance & Query Optimization**: Added PostgreSQL indexes in `prisma/schema.prisma`, eliminated duplicate room fetches on `/room/[id]/play`, optimized live polling and room auth, and batched round score writes.

### Security
- Added memory-bounded rate limiting (`lib/rate-limit.ts`) on registration, credentials sign-in, room-code lookups, and profile updates.
- Added HTTP security headers and disabled `X-Powered-By` in `next.config.js`.
- Handled concurrent duplicate-email signups (`P2002` → `409`), mitigated login timing enumeration, enforced payload/note/player-count bounds, added atomic room expiry on live board polling, and made host email comparisons case-insensitive.

## [0.1.0] - 2026-11-13

### Added
- Initial Zuno Party Game Hub release featuring **Imposter**, **Wavelength**, **Bollywood Codenames**, **5-Second Rule**, **Farkle**, **Judgement**, **100 Points**, **Score Keeper**, **Scrabble**, **Bollywood Beats**, **Kids n Play** (*Hue Perfect*, *Say the Color*, *Don't Say Yes or No*, *Wrong Answers Only*), **Cashier**, and **Tiny Decision**.
- Signed, room-specific HTTP-only guest cookies, host-issued guest recovery links, lobby player removal, and failed-join transaction rollback.
