import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Link from 'next/link'
import { getKidsGame } from '@/lib/kids-games'
import KidsGameDetails from '@/components/games/KidsGameDetails'
import { getKidsHistory } from '@/app/actions/kids-session'
import type { KidsSessionHistory } from '@/app/actions/kids-session'
import CashierHistory from '@/components/games/CashierHistory'
import ShareLinkButton from '@/components/ui/ShareLinkButton'

const GAME_INFO: Record<string, { name: string; emoji: string; description: string; rules: string[] }> = {
  cashier: {
    name: 'Cashier',
    emoji: '🃏',
    description: 'Keep every buy-in, rebuy, and cash-out accounted for. One person manages the whole table.',
    rules: [
      'Set a starting buy-in per player, choose the number of players, and enter their names. The table total is calculated for you.',
      'Record standard rebuys or custom amounts, and add players whenever they join.',
      'Transfer recorded buy-ins between players or the bank. Removing a player transfers their buy-ins and keeps their history.',
      'Enter a player’s final cash-out to record their profit or loss. Buy-ins track amounts taken, not the chip stack after each hand.',
      'Undo the latest transaction to correct mistakes, or export the table summary.',
      'Local play only: the signed-in manager controls everything. Tables save automatically and never expire. Reopen them here or from My Games.',
    ],
  },
  farkle: {
    name: 'Farkle',
    emoji: '🎲',
    description: 'Roll the dice and bank points before you farkle and lose them all!',
    rules: [
      'Players take turns rolling dice',
      'Score points with combinations (1s, 5s, three-of-a-kind, etc.)',
      'Bank points before rolling again or risk losing all points',
      'First to 10,000 points wins',
    ],
  },
  'judgement-card-game': {
    name: 'Judgement',
    emoji: '🃏',
    description: 'Predict how many tricks you will win, then try to hit that number exactly.',
    rules: [
      'Each round, every player predicts how many tricks they will win.',
      'Success: if a player wins exactly their predicted number of tricks, they score 10 points plus the number of tricks won.',
      'Failure: if a player wins more or fewer tricks than predicted, they score 0 points for that round.',
      'Zero bid rule: if a player correctly predicts zero tricks and wins zero tricks, they score 10 points.',
      'Play until the agreed number of rounds is complete.',
    ],
  },
  '100-points': {
    name: '100 Points',
    emoji: '💯',
    description: 'A simple round-based score tracker — cross 100 points and you\'re out.',
    rules: [
      'Play whatever card game (or other scoring game) your group likes off-app — this just tracks the running totals and eliminations.',
      'Each round, every player enters their own points for that round, which are added to their running total.',
      'Once a player\'s running total reaches 100 or more, they\'re eliminated.',
      'Play continues, round after round, until only one player is left standing — they win.',
    ],
  },
  imposter: {
    name: 'Imposter',
    emoji: '🕵️',
    description: 'Find the imposter who is given a different word than everyone else!',
    rules: [
      'Everyone gets a word except one person (the imposter)',
      'Imposter gets a different related word',
      'Players take turns describing their word without revealing it',
      'Vote on who is the imposter',
    ],
  },
  'bollywood-code-names': {
    name: 'Bollywood Codenames',
    emoji: '🎬',
    description: 'Give one-word clues to help your team guess Bollywood-themed words!',
    rules: [
      'Team game where you give clues to guess words',
      'Clues must be one word and cannot be part of the target word',
      'Team guesses based on your clue and number',
      'First team to guess all their words wins',
    ],
  },
  '5-second-rule': {
    name: '5 Second Rule',
    emoji: '⏱️',
    description: 'Name 3 things in a category before the 5-second timer runs out!',
    rules: [
      'One player sits in the "Hot Seat" for each round',
      'Tap Start to reveal a category card, e.g. "Name 3 breakfast foods"',
      'The Hot Seat player has 5 seconds to name 3 things that fit',
      'Say all 3 before time runs out to score a point; the group judges each answer',
      'The Hot Seat passes to the next player each round — most points after the agreed rounds wins',
    ],
  },
  wavelength: {
    name: 'Wavelength',
    emoji: '📡',
    description: 'A social guessing game where teams try to read each other’s minds on a shifting spectrum.',
    rules: [
      'Split players into two teams. One player is the Psychic each round (the clue giver).',
      'The Psychic chooses a spectrum from the card and secretly spins the dial to set a hidden target along that spectrum.',
      'Give a single creative clue (one word or short concept) corresponding to where the target lies.',
      'Teammates discuss and set the pointer where they think the target is; then the Psychic reveals the hidden target zone.',
      'Scoring: Bullseye (center) = 4 points, Middle ring = 3 points, Outer ring = 2 points. The opposing team may guess Left/Right for +1 bonus point.',
      'Alternate turns; first team to reach 10 points wins.',
    ],
  },
  scrabble: {
    name: 'Scrabble',
    emoji: '🔤',
    description: 'The classic word-tile board game — build words, rack up points, outscore everyone.',
    rules: [
      '2–4 players. Everyone draws 7 tiles from the bag to start.',
      'The first word must be placed across the center star square.',
      'Every word after that must connect to a tile already on the board, in one straight line with no gaps.',
      'Scoring is automatic — letter values, double/triple letter squares, and double/triple word squares are all calculated for you, including any word formed crosswise. Placing all 7 tiles in one turn earns a 50-point bonus.',
      'On your turn you may play a word, exchange any of your tiles for new ones (only when at least 7 tiles remain in the bag), or pass.',
      'Word legality is on the honor system — like a physical set, there\'s no dictionary check, so the group polices what counts as a real word.',
      'The game ends when the bag is empty and someone plays their last tile, or when every player passes in a row. Remaining tiles are subtracted from each player\'s score; if someone went out, they collect everyone else\'s leftover tile value as a bonus.',
      'Highest final score wins.',
    ],
  },
  'bollywood-beats': {
    name: 'Bollywood Beats',
    emoji: '🎬',
    description: 'Act out Bollywood songs through mime — no speaking, no humming. The team with the most cards wins.',
    rules: [
      'Split into 2 teams. The team whose player most recently watched a Bollywood movie goes first.',
      'The acting player spins the wheel to pick an era: 1950s–80s, 1990s, 2000–2009, or 2010–Now.',
      'They look at their song card secretly, then act it out silently — 60 seconds on the clock.',
      'If their team guesses the song in time, they keep the card. If not, it\'s discarded.',
      'Then the other team spins. Players rotate turns within their team.',
      'Play until all cards are used, or agree on a set number of rounds. Most cards wins.',
      'Allowed: gestures, miming actions, breaking the title into parts, doing the hook step.',
      'Not allowed: speaking, humming, making sounds, pointing at objects, hand-signing letters.',
      'Tiebreak: one extra round each.',
    ],
  },
  taboo: {
    name: 'Taboo',
    emoji: '🚫',
    description: 'Get your team to guess the secret word — without saying any of the 5 forbidden buzzer words!',
    rules: [
      'Split into Red and Blue teams and choose a turn timer (30s, 60s, or 90s).',
      'On your turn, the Clue Giver describes the target word without saying the word itself or any of the 5 forbidden words.',
      'In Share Code mode, both the Clue Giver and the opposing team see the card so opponents can buzz on a slip-up.',
      'Score +1 for each word your team guesses. If you say a forbidden word, the opposing team buzzes "Taboo!" and scores +1.',
      'Skip tricky cards anytime and keep going until time runs out — highest score wins!',
    ],
  },
  mafia: {
    name: 'Mafia',
    emoji: '🌙',
    description: 'A social deduction showdown of hidden Mafia, Doctor, Detective, and Villagers across Night and Day rounds.',
    rules: [
      '4+ players. Each player secretly checks their private role: Mafia, Doctor, Detective, or Villager.',
      'Night Phase: Mafia secretly pick a target to eliminate, the Doctor chooses someone to protect, and the Detective investigates one player.',
      'Day Phase: Dawn announces who survived (or was eliminated). Discuss clues and vote on who to eliminate.',
      'Town wins by voting out every Mafia member. Mafia wins when they equal or outnumber the remaining townspeople.',
    ],
  },
  spyfall: {
    name: 'Spyfall',
    emoji: '🕵️',
    description: 'Everyone shares a secret location and role — except one Spy who must blend in and deduce where everyone is!',
    rules: [
      '3+ players. Hold your button privately to see the secret location and your role — unless you are the Spy!',
      'Take turns asking each other clever questions about the location without making it too obvious to the Spy.',
      'Use the interactive location checklist to rule out places as you listen to answers.',
      'At any point before time expires, the Spy may guess the location to win — or the group reveals and votes out the Spy!',
    ],
  },
  tilesync: {
    name: 'TileSync',
    emoji: '🧩',
    description: 'Lay 2–16 phones flat on a table to form one shared multi-screen game board across 4 fast party modes.',
    rules: [
      'Share Code only (2–16 players): the host creates a room and everyone joins on their own phone with the room code — no guest account needed.',
      'Each phone is assigned a unique Color & Icon. Lay all phones flat on the table facing up.',
      '⚡ Rush Mode: Race for 90 seconds to tap YOUR color & icon as targets flash across any phone on the table (+10 pts + streak). Never tap opponents’ colors (they get the points!) and dodge 💀 bombs (-10 pts).',
      '🔁 Echo Mode: Watch the glowing pulse hop from phone to phone, then tap each phone back in the exact sequence. The sequence grows every round — 3 team lives.',
      '🤝 Hold Mode: Co-op challenge where everyone presses and holds their assigned color until each ring closes completely, scaling up to cross-table and multi-hand holds.',
      '⚔️ Duel Mode: Wait through a tense pause and tap the instant your screen lights up — fastest millisecond reaction wins each round across 5 heats, and tapping early is a False Start!',
    ],
  },
  'score-keeper': {
    name: 'Score Keeper',
    emoji: '📝',
    description: 'A general-purpose scorecard — add players, play any game you like, and track the running total.',
    rules: [
      'Add players from the lobby before starting, same as any other game here',
      'Each round, enter every player’s score for that round (negative numbers are fine)',
      'Tap Complete Round to save it — everyone’s running total updates automatically',
      'Keep playing rounds for whatever game you’re scoring — the leaderboard always shows the current totals',
    ],
  },
  buzzer: {
    name: 'Buzzer',
    emoji: '🔔',
    description: 'Host-led quiz & trivia buzzer for 2–40 players across 2–10 custom teams.',
    rules: [
      'Share Code only (1 Host + 2–40 players): the host creates a room and shares the 6-digit code — guests join on their own phone without an account.',
      'Choose 2 to 10 teams and customize team names. Teams can be auto-balanced or assigned by the host, and players can also pick their own team right from their phone.',
      'The host opens the buzzer for each question; players tap their full-screen team buzzer with fair reaction-time ordering and an ordered queue.',
      'Judge each buzz as Correct (awards points), Wrong & Next (locks out that team and advances to the next team in the queue), or Wrong & Reopen — with 5-step Undo.',
      'Need to add more players mid-session? Tap Back to Lobby to add players in the same room while keeping your teams and scores intact.',
    ],
  },
}

interface PageProps {
  params: { slug: string }
}

export default async function GamePage({ params }: PageProps) {
  const localGame = getKidsGame(params.slug)
  if (localGame) {
    const history: KidsSessionHistory = await getKidsHistory(params.slug)
    return <KidsGameDetails game={localGame} history={history} />
  }

  const session = await getServerSession(authOptions)
  const gameInfo = GAME_INFO[params.slug]

  if (!gameInfo) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-center">
        <h1 className="text-2xl font-bold mb-4">Game not found</h1>
        <Link href="/" className="text-[var(--accent)] font-bold">
          ← Back to games
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 md:py-16">
      {/* Game header */}
      <div className="mb-10">
        <div className="flex items-center gap-4 mb-6">
          <span className="text-5xl">{gameInfo.emoji}</span>
          <div>
            <h1 className="text-4xl md:text-5xl font-black tracking-tighter">{gameInfo.name}</h1>
            <p className="text-[var(--muted)] text-lg mt-2">{gameInfo.description}</p>
          </div>
        </div>

        {/* Action buttons */}
        {params.slug === 'mafia' && session ? (
          <div className="space-y-3 mb-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                href="/room/new?game=mafia&mode=individual"
                className="group bg-white border-2 border-[var(--accent)] rounded-2xl p-5 hover:bg-[var(--cream)] transition-all flex flex-col justify-between gap-2 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-2xl">📱</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--accent)] text-white">
                      Share Room Code
                    </span>
                  </div>
                  <h2 className="font-black text-lg text-[var(--ink)]">Multi-Phone Room</h2>
                  <p className="text-xs font-semibold text-[var(--muted)] mt-1 leading-relaxed">
                    Everyone joins on their own phone. Private roles, sequential night turns with neutral waiting screens, and secret-ballot voting.
                  </p>
                </div>
                <span className="text-xs font-extrabold text-[var(--accent)] mt-1">
                  Create Multi-Phone Room →
                </span>
              </Link>

              <Link
                href="/room/new?game=mafia&mode=local"
                className="group bg-white border-2 border-[var(--border)] rounded-2xl p-5 hover:border-[var(--accent)] hover:bg-[var(--cream)] transition-all flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-2xl">🎙️</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--surface2)] border border-[var(--border)] text-[var(--muted)]">
                      One Phone · Pass-Around
                    </span>
                  </div>
                  <h2 className="font-black text-lg text-[var(--ink)]">GM-Led Table</h2>
                  <p className="text-xs font-semibold text-[var(--muted)] mt-1 leading-relaxed">
                    One Game Master runs the room on one phone: pass-around role reveals, read-aloud scripts, instant Detective signals, and one-tap Undo.
                  </p>
                </div>
                <span className="text-xs font-extrabold text-[var(--accent)] mt-1">
                  Start GM-Led Table →
                </span>
              </Link>
            </div>
            <div className="flex gap-3 flex-wrap">
              <ShareLinkButton title={`${gameInfo.name} — Zuno`} text={`Play ${gameInfo.name} on Zuno!`} />
              <Link
                href="/"
                className="px-6 py-3 bg-[var(--surface2)] text-[var(--text)] font-bold rounded-xl border-2 border-[var(--border)] hover:border-[var(--accent)] transition-all"
              >
                Back
              </Link>
            </div>
          </div>
        ) : (
        <div className="flex gap-3 flex-wrap">
          {session ? (
            <>
              {params.slug !== 'tilesync' && params.slug !== 'buzzer' && (
                <Link
                  href={params.slug === 'cashier' ? '/games/cashier/new' : `/room/new?game=${params.slug}&mode=local`}
                  className="px-6 py-3 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208]"
                >
                  New Game
                </Link>
              )}
              {params.slug !== 'cashier' && (
                <Link
                  href={`/room/new?game=${params.slug}&mode=individual`}
                  className={
                    params.slug === 'tilesync' || params.slug === 'buzzer'
                      ? 'px-6 py-3 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208]'
                      : 'px-6 py-3 bg-white text-[var(--text)] font-bold rounded-xl border-2 border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all'
                  }
                >
                  New Room (Share Room Code)
                </Link>
              )}
            </>
          ) : (
            <Link
              href="/auth/signin"
              className="px-6 py-3 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208]"
            >
              Sign in to Play
            </Link>
          )}
          <ShareLinkButton title={`${gameInfo.name} — Zuno`} text={`Play ${gameInfo.name} on Zuno!`} />
          <Link
            href="/"
            className="px-6 py-3 bg-[var(--surface2)] text-[var(--text)] font-bold rounded-xl border-2 border-[var(--border)] hover:border-[var(--accent)] transition-all"
          >
            Back
          </Link>
        </div>
        )}
      </div>

      {/* Rules */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 sm:p-8 space-y-6">
        <div>
          <h2 className="text-2xl font-black mb-5">How to Play</h2>
          <div className="space-y-3.5">
            {gameInfo.rules.map((rule, idx) => (
              <div key={idx} className="flex gap-3.5">
                <div className="flex-shrink-0 w-7 h-7 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-bold text-xs mt-0.5">
                  {idx + 1}
                </div>
                <p className="text-[var(--text)] leading-relaxed">{rule}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      {params.slug === 'cashier' && session?.user?.email && <CashierHistory email={session.user.email} />}
    </div>
  )
}
