import { KIDS_GAMES } from '@/lib/kids-games'

export type GameCatalogEntry = {
  name: string
  slug: string
  emoji: string
  desc: string
  href: string
  modeLabel: string
}

export type GameCategory = {
  label: string
  emoji: string
  games: GameCatalogEntry[]
}

export const GAME_CATEGORIES: GameCategory[] = [
  {
    label: 'Word & Party',
    emoji: '🎉',
    games: [
      { name: 'Imposter', slug: 'imposter', emoji: '🕵️', desc: 'Find the imposter by their clue', href: '/games/imposter', modeLabel: 'Local · Share Code' },
      { name: 'Wavelength', slug: 'wavelength', emoji: '📡', desc: 'Mind-reading on a shifting spectrum', href: '/games/wavelength', modeLabel: 'Local · Share Code' },
      { name: 'Bollywood Codenames', slug: 'bollywood-code-names', emoji: '🎬', desc: 'Team spy words with one-word clues', href: '/games/bollywood-code-names', modeLabel: 'Local · Share Code' },
      { name: 'Taboo', slug: 'taboo', emoji: '🚫', desc: 'Describe the word without forbidden clues', href: '/games/taboo', modeLabel: 'Local · Share Code' },
      { name: 'Mafia', slug: 'mafia', emoji: '🌙', desc: 'Secret roles, night actions, and town votes', href: '/games/mafia', modeLabel: 'Local · Share Code' },
      { name: 'Spyfall', slug: 'spyfall', emoji: '🔍', desc: 'Spot the Spy before they guess the place', href: '/games/spyfall', modeLabel: 'Local · Share Code' },
      { name: '5 Second Rule', slug: '5-second-rule', emoji: '⏱️', desc: 'Name 3 things before time runs out', href: '/games/5-second-rule', modeLabel: 'Local · Share Code' },
      { name: 'Scrabble', slug: 'scrabble', emoji: '🔤', desc: 'Classic word-tile board game', href: '/games/scrabble', modeLabel: 'Local · Share Code' },
      { name: 'Bollywood Beats', slug: 'bollywood-beats', emoji: '🎵', desc: 'Act out Bollywood songs — no words!', href: '/games/bollywood-beats', modeLabel: 'Local · Share Code' },
      { name: 'TileSync', slug: 'tilesync', emoji: '🧩', desc: 'Lay 2–16 phones flat on a table for 4 live multi-screen modes', href: '/games/tilesync', modeLabel: 'Share Code · 2–16' },
    ],
  },
  {
    label: 'Card Games',
    emoji: '🃏',
    games: [
      { name: 'Judgement', slug: 'judgement-card-game', emoji: '🃏', desc: 'Predict and win exact tricks', href: '/games/judgement-card-game', modeLabel: 'Local · Share Code' },
      { name: '100 Points', slug: '100-points', emoji: '💯', desc: 'Stay under 100 to survive', href: '/games/100-points', modeLabel: 'Local · Share Code' },
      { name: 'Cashier', slug: 'cashier', emoji: '🪙', desc: 'Track poker buy-ins, chips, and cash-outs', href: '/games/cashier', modeLabel: 'Local Ledger' },
    ],
  },
  {
    label: 'Dice Games',
    emoji: '🎲',
    games: [
      { name: 'Farkle', slug: 'farkle', emoji: '🎲', desc: 'Push your luck and bank before you farkle', href: '/games/farkle', modeLabel: 'Local · Share Code' },
    ],
  },
  {
    label: 'Kids n Play',
    emoji: '🪁',
    games: KIDS_GAMES.map(game => ({
      name: game.name,
      slug: game.slug,
      emoji: game.emoji,
      desc: game.description,
      href: `/games/${game.slug}`,
      modeLabel: 'Pass & Play',
    })),
  },
]

export const QUICK_TOOLS: GameCatalogEntry[] = [
  { name: 'Score Keeper', slug: 'score-keeper', emoji: '📝', desc: 'Universal scorecard for any tabletop game', href: '/games/score-keeper', modeLabel: 'Local · Share Code' },
  { name: 'Tiny Decision', slug: 'tiny-decision', emoji: '🤔', desc: 'Weighted random picker for quick choices', href: '/tiny-decision', modeLabel: 'Instant Tool' },
  { name: 'Buzzer', slug: 'buzzer', emoji: '🔔', desc: 'Host-led quiz buzzer for 2–40 players across 2–10 teams', href: '/games/buzzer', modeLabel: 'Share Code · 2–40' },
]

// Navbar keeps Dice, Card, Word & Party, Kids n Play in its familiar top-bar order.
export const NAVBAR_CATEGORIES: GameCategory[] = [
  GAME_CATEGORIES[2], // Dice Games
  GAME_CATEGORIES[1], // Card Games
  GAME_CATEGORIES[0], // Word & Party
  GAME_CATEGORIES[3], // Kids n Play
]
