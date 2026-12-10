export type MafiaRole = 'mafia' | 'doctor' | 'detective' | 'villager'

export const ROLE_META: Record<MafiaRole, { label: string; emoji: string; team: 'mafia' | 'town'; summary: string }> = {
  mafia: {
    label: 'Mafia',
    emoji: '🔪',
    team: 'mafia',
    summary: 'Eliminate one townsperson each night and blend in during the day.',
  },
  doctor: {
    label: 'Doctor',
    emoji: '🩺',
    team: 'town',
    summary: 'Each night, choose one player to protect from the Mafia.',
  },
  detective: {
    label: 'Detective',
    emoji: '🔍',
    team: 'town',
    summary: 'Each night, investigate one player to learn if they are Mafia.',
  },
  villager: {
    label: 'Villager',
    emoji: '🏡',
    team: 'town',
    summary: 'Discuss clues each day and vote out the Mafia before they outnumber you.',
  },
}

export function buildMafiaRoles(playerCount: number): MafiaRole[] {
  if (playerCount < 4) throw new Error('Mafia needs at least 4 players.')
  const mafiaCount = playerCount >= 9 ? Math.floor(playerCount / 3) : playerCount >= 6 ? 2 : 1
  const roles: MafiaRole[] = []
  for (let i = 0; i < mafiaCount; i++) roles.push('mafia')
  roles.push('doctor')
  roles.push('detective')
  while (roles.length < playerCount) roles.push('villager')
  return roles
}

export function checkMafiaWinner(
  aliveIds: number[],
  roles: Record<string, MafiaRole>
): 'town' | 'mafia' | null {
  let mafiaAlive = 0
  let townAlive = 0
  for (const id of aliveIds) {
    if (roles[String(id)] === 'mafia') mafiaAlive++
    else townAlive++
  }
  if (mafiaAlive === 0) return 'town'
  if (mafiaAlive >= townAlive) return 'mafia'
  return null
}

export type MafiaStory = {
  id: string
  title: string
  emoji: string
  tagline: string
  opening: string
  nightPrompt: string
  killNarrations: string[]
  saveNarrations: string[]
  peacefulNarrations: string[]
  dayExileMafia: string
  dayExileInnocent: string
  townWinEnding: string
  mafiaWinEnding: string
}

export const MAFIA_STORIES: MafiaStory[] = [
  {
    id: 'midnight-express',
    title: 'The Midnight Express',
    emoji: '🚂',
    tagline: 'A luxury sleeper train stalled in a mountain blizzard.',
    opening:
      'Snow lashes the brass windows of the Midnight Express as an avalanche seals the mountain pass. With the telegraph wires snapped and no rescue until the storm clears, the passengers gather in the velvet dining car. Whispers travel faster than steam: ruthless Syndicate agents boarded in disguise—and they have no intention of letting everyone reach the next station.',
    nightPrompt:
      'The train lamps dim to amber as the blizzard howls outside. Everyone, close your eyes and sink into your berths… Somewhere down the swaying corridor, footsteps pause outside a cabin door.',
    killNarrations: [
      'Morning light filters through frost-caked glass, and the conductor freezes at Cabin 4. {victim} lies motionless beside an overturned teacup—a single crimson ticket punched right through the center left on the pillow.',
      'When the dining car doors slide open at dawn, {victim}’s seat is empty. Moments later, the steward discovers {victim} in the observation lounge, a shattered pocket watch stopped at 2:14 AM beside them.',
      'A sudden jolt wakes the train at sunrise. Searching the baggage car, the passengers find {victim} slumped beside an unlocked trunk, a silk glove draped neatly over their coat.',
      'The breakfast bell rings, yet {victim} never arrives. Inside the library carriage, a chessboard sits mid-game—the king tipped over next to {victim}, silenced before they could call for help.',
      'Steam hisses along the frozen platform as the passengers count heads. {victim} is found near the coupling between carriages, the Syndicate’s wax seal pressed onto the frosted glass nearby.',
      'Only the clatter of silver spoons breaks the morning silence until a scream echoes from the sleeper car. {victim} was struck in the dark, a torn page from the passenger manifest clutched in their hand.',
    ],
    saveNarrations: [
      'A heavy thud echoed down the sleeper corridor at midnight, followed by a hurried struggle. Yet at breakfast, every passenger takes their seat—the Doctor intervened just in time.',
      'Scratches mark a cabin lock and a medicine vial rolls beneath a bench, but by miracle of the Doctor, every single passenger wakes alive at dawn.',
      'The Syndicate moved under cover of the storm, only to be foiled at the last heartbeat by a watchful Doctor. Nobody fell tonight.',
    ],
    peacefulNarrations: [
      'The wind howls all night against the steel carriages, yet dawn breaks without a single casualty. Whoever hides among you held their hand tonight.',
      'Morning light glints off the snowdrifts. The carriages are eerily quiet, and every passenger is accounted for.',
    ],
    dayExileMafia:
      'Cornered in the dining car, {victim} drops the polite smile and reaches for a hidden pass—confirming they were Mafia! The passengers lock them in the guarded caboose.',
    dayExileInnocent:
      'Despite their desperate plea, the passengers escort {victim} to the locked caboose. Searching their luggage afterward reveals only ordinary belongings—{victim} was an innocent {role}.',
    townWinEnding:
      'As the snowplow’s whistle echoes down the valley, the last Syndicate operative is bound in the luggage car. The surviving passengers step onto the sunlit platform—the Town has prevailed!',
    mafiaWinEnding:
      'The whistle blows in the dark, and the train lurches forward under new management. With too few honest passengers left to resist, the Syndicate claims the Midnight Express. Mafia wins!',
  },
  {
    id: 'monsoon-haveli',
    title: 'Haveli in the Monsoon',
    emoji: '🌧️',
    tagline: 'A candlelit heritage mansion cut off by flooded roads.',
    opening:
      'Thunder shakes the carved balconies of Chandni Haveli as relentless monsoon rain washes out the only bridge back to the city. Invited for the reading of a priceless estate will, the guests huddle around flickering oil lamps in the courtyard. Before the lawyer can break the wax seal, the lights flicker out—and a handwritten note warns that cold-blooded conspirators stand right inside this room.',
    nightPrompt:
      'Rain drums furiously against the courtyard tiles and the oil lamps gutter out. Everyone, close your eyes… Under cover of thunder, shadows glide silently beneath the stone arches.',
    killNarrations: [
      'Dawn breaks over rain-slicked marble, and the courtyard falls dead silent. {victim} is found beneath the jasmine trellis, a brass lantern shattered beside them and the conspirators’ mark chalked on the pillar.',
      'Thunder fades into morning mist as a servant gasps from the veranda. {victim} never made it back from the study—only a spilled cup of masala chai and a torn envelope remain.',
      'The heavy teak doors of the music room creak open at sunrise. Inside lies {victim}, the strings of an antique sitar snapped cleanly beside them in the dark.',
      'Water pools along the upstairs gallery where {victim} was cornered during the blackout. By the time the lamps are relit at dawn, all that remains is a muddy footprint vanishing toward the stairs.',
      'The estate clock chimes six, yet {victim} does not join the circle. Near the library staircase, a brass candlestick lies toppled next to {victim}—silenced while searching for clues.',
      'Morning birds break the storm’s quiet just as the guests discover {victim} in the conservatory, a single crimson marigold placed mockingly upon their coat.',
    ],
    saveNarrations: [
      'Someone moved through the blackened hallway with deadly intent, yet at sunrise every guest steps into the courtyard unharmed—the Doctor’s swift intervention foiled the strike!',
      'A dropped vial of tincture near the arches tells the whole tale: the conspirators struck in the storm, but the Doctor stood between their target and doom.',
      'Lightning flashed across the veranda and cut an ambush short—thanks to the Doctor, everyone survived the monsoon night.',
    ],
    peacefulNarrations: [
      'The storm rages until dawn, yet the haveli wakes with every guest accounted for. The conspirators stayed hidden in the shadows tonight.',
      'Golden morning sun pierces the rain clouds. Somehow, not a single guest fell during the night.',
    ],
    dayExileMafia:
      'Backed against the courtyard pillars, {victim}’s alibi crumbles—a hidden cipher falls from their sleeve. {victim} was Mafia! The guests bar them inside the gatehouse.',
    dayExileInnocent:
      'The courtyard turns cold as {victim} is locked in the gatehouse under protest. Only later does the truth sink in: {victim} was an innocent {role}.',
    townWinEnding:
      'The floodwaters recede as the last conspirator is unmasked beneath the courtyard arches. Chandni Haveli is safe—the Town wins!',
    mafiaWinEnding:
      'Thunder rolls one final time over Chandni Haveli. With the remaining guests outnumbered and outmaneuvered, the conspirators claim the estate—Mafia wins!',
  },
  {
    id: 'grand-hotel-noir',
    title: 'Grand Hotel Noir',
    emoji: '🏨',
    tagline: 'A 1920s jazz-age penthouse locked down after midnight.',
    opening:
      'The brass band fades out on the thirteenth floor of the Grand Hotel just as the iron elevator gates slam shut. The city’s most valuable diamond has vanished from the penthouse safe, and the hotel detective has sealed every exit until sunrise. Sipping cold espresso beneath the crystal chandeliers, everyone smiles—yet ruthless mobsters sit right at this table.',
    nightPrompt:
      'The jazz record scratches to a halt and the penthouse chandeliers fade to black. Everyone, close your eyes… Somewhere across the checkered marble floor, the mob goes to work.',
    killNarrations: [
      'Neon light bleeds through the velvet drapes at dawn. Slumped beside the grand piano is {victim}, a single ace of spades tucked neatly into their lapel.',
      'The service bell dings softly on an empty lobby. Behind the mahogany bar, the guests discover {victim}—an untouched glass of sparkling water and a dropped fedora the only clues.',
      'Sunrise paints gold across the terrace, revealing {victim} near the balcony rail. Whoever struck moved like smoke, leaving only a smoldering matchbook behind.',
      'Room 1307 stands slightly ajar when morning arrives. Inside, {victim} has been silenced beside the rotary phone, its cord cut cleanly in half.',
      'The chandelier flickers back to life over a grim discovery: {victim} fell near the coat check, a crumpled cocktail napkin reading "No loose ends" beside them.',
      'Morning coffee grows cold as the guests open the conservatory doors to find {victim}, a velvet rope coiled beside a toppled champagne tower.',
    ],
    saveNarrations: [
      'Footsteps hurried past the penthouse suite at 3 AM, followed by a slamming door—yet when the lights come up, everyone is standing. The Doctor pulled off a midnight save!',
      'A scuff on the marble floor and a bandage wrapper tell the story: the mob took their shot, but the Doctor kept their target breathing.',
      'The penthouse stayed tense until sunrise, yet no one fell—the Doctor outsmarted the syndicate tonight.',
    ],
    peacefulNarrations: [
      'The jazz lounge sleeps in tense silence until dawn. Every guest walks back to the table unharmed.',
      'Morning sunlight streams through the Art Deco windows—nobody was eliminated during the night.',
    ],
    dayExileMafia:
      'Caught in a web of contradicting alibis, {victim} tips their hat with a crooked grin—{victim} was Mafia! Security escorts them straight to the vault room.',
    dayExileInnocent:
      'With heavy doubts, the penthouse votes to lock {victim} in the cloakroom. Too late, everyone realizes {victim} was an innocent {role}.',
    townWinEnding:
      'The iron elevator gates finally rattle open to morning sunshine. Every mobster is in cuffs and the penthouse breathes easy—Town wins!',
    mafiaWinEnding:
      'The jazz band strikes up a slow brass tune as the chandeliers dim. The syndicate now runs the thirteenth floor—Mafia wins!',
  },
  {
    id: 'snowbound-chalet',
    title: 'Snowbound Chalet',
    emoji: '🏔️',
    tagline: 'An isolated alpine ski lodge after the power lines snap.',
    opening:
      'An ice storm knocks out the mountain road and snaps the power lines to Pinecrest Chalet. Twelve miles from the nearest village, the guests crowd around the roaring stone fireplace with mugs of hot cocoa. Then someone notices the emergency radio has been smashed from the inside—and realizes predators are hiding among the skiers.',
    nightPrompt:
      'The fire crackles down to glowing embers as the lodge plunges into freezing darkness. Everyone, close your eyes… Creaking floorboards echo softly down the pine hallway.',
    killNarrations: [
      'Pale winter light spills across the snowdrift outside the mudroom. {victim} is found beside the ski racks, a frosted ice pick left standing in the snow.',
      'When the hearth is relit at dawn, {victim} never comes downstairs. Upstairs in the loft, a window hangs open to the wind—{victim} was taken out before they could wake anyone.',
      'Fresh footprints vanish into the blowing pines outside the sauna. Inside, the group discovers {victim}, a wool scarf left folded deliberately on the bench.',
      'The kettle whistles alone in the lodge kitchen as {victim} is discovered in the pantry, a lantern still swinging gently from a nail overhead.',
      'Icicles gleam along the eaves while the lodge falls silent: {victim} fell in the game room overnight, a single wooden chess knight left beside them.',
      'Morning frost coats the balcony doors where {victim} was ambushed in the dark—no sound heard over the howling alpine wind.',
    ],
    saveNarrations: [
      'A door slammed upstairs in the pitch dark, yet when everyone gathers by the fireplace at dawn, all faces are present—the Doctor made a heroic save!',
      'Snow tracks led straight to a bedroom window, only to end abruptly. The Doctor intervened just before the Mafia could finish the job.',
      'The embers burned low and danger prowled the hallway, but thanks to the Doctor, nobody was lost tonight.',
    ],
    peacefulNarrations: [
      'The blizzard buries the windows overnight, yet every single guest wakes safely by the hearth.',
      'A calm, frozen dawn settles over Pinecrest Chalet—no one was eliminated during the night.',
    ],
    dayExileMafia:
      'Pressured beside the fireplace, {victim} slips up about the smashed radio—{victim} was Mafia! The lodge locks them safely in the supply cabin.',
    dayExileInnocent:
      'Shivering with suspicion, the lodge votes to banish {victim} to the supply cabin. Afterward, a quiet dread sets in—{victim} was an innocent {role}.',
    townWinEnding:
      'The mountain rescue helicopter thunders overhead as the last saboteur is exposed. Pinecrest Chalet is saved—Town wins!',
    mafiaWinEnding:
      'Fresh snow erases every track outside the lodge. With the remaining guests powerless to stop them, the saboteurs take over Pinecrest Chalet—Mafia wins!',
  },
  {
    id: 'harbor-fog',
    title: 'Fog Over Pier 9',
    emoji: '⚓',
    tagline: 'A coastal fishing town shrouded in midnight mist.',
    opening:
      'A wall of thick silver fog rolls off the bay, swallowing every lantern along Pier 9. The lighthouse beam cuts slowly across the harbor as townsfolk gather inside the Salt & Rope Tavern—the ferry won’t sail until the mist lifts. Rumor spreads from table to table: smugglers from the Crimson Crew slipped ashore tonight, and they plan to silence anyone who recognizes their faces.',
    nightPrompt:
      'Fog horns moan across the black water as the tavern shutters latch tight. Everyone, close your eyes… Boots crunch quietly along the wet wooden pier.',
    killNarrations: [
      'The morning fog lifts just enough to reveal an overturned rowboat at the dock’s edge. {victim} lies beside a coiled anchor rope, a crimson knot tied as a grim signature.',
      'Gulls wheel overhead as the harbourmaster unlocks the boathouse—inside lies {victim}, an unlit brass compass still resting in their palm.',
      'The lighthouse keeper spots the signal flag hanging upside down at dawn. At the foot of the spiral stairs lies {victim}, silenced while keeping watch.',
      'Tidewater laps softly against the pilings where {victim} was ambushed near the fish market, a single silver coin left gleaming on the crate beside them.',
      'The tavern door swings wide to salt air and awful news: {victim} never made it home along the seawall, only their weathered raincoat found draped over the bollard.',
      'Morning bells clang from the harbor buoy as townsfolk discover {victim} by the net shed, the smugglers’ chalk anchor drawn cleanly on the timber wall.',
    ],
    saveNarrations: [
      'Lanterns flickered in the fog and a splash echoed off Pier 9, yet every townsfolk returns to the tavern at sunrise—the Doctor saved the target in the nick of time!',
      'The Crimson Crew struck under cover of mist, only to be thwarted by the town Doctor. Nobody fell tonight.',
      'A dropped lantern and hurried footsteps tell of a close call—thanks to the Doctor, everyone wakes alive at dawn.',
    ],
    peacefulNarrations: [
      'The fog horn echoes until sunrise, yet the harbor wakes untouched. Every townsfolk returns to the square.',
      'Clear morning breeze sweeps across Pier 9—not a single soul was lost last night.',
    ],
    dayExileMafia:
      'Pinned down by harbor witnesses, {victim} flings down their cloak—{victim} was Mafia! The town marches them straight to the lighthouse cell.',
    dayExileInnocent:
      'Voices rise over the harbor wind as {victim} is locked in the lighthouse cell. Silence falls when everyone learns {victim} was an innocent {role}.',
    townWinEnding:
      'Sunlight breaks over the calm bay as the last member of the Crimson Crew surrenders at Pier 9. The harbor is free—Town wins!',
    mafiaWinEnding:
      'The fog settles thick and permanent over the docks. With no one left to oppose them, the Crimson Crew claims Pier 9—Mafia wins!',
  },
  {
    id: 'royal-masquerade',
    title: 'The Royal Masquerade',
    emoji: '🎭',
    tagline: 'A candlelit palace ball where every guest wears a mask.',
    opening:
      'Beneath gilded ceilings and a thousand flickering candles, nobles and guests glide across the grand ballroom behind ornate velvet masks. When the midnight bell tolls twelve, the palace gates lock shut by royal decree: spies of the Shadow Court have infiltrated the gala. Before dawn, you must unmask the traitors hiding behind friendly smiles—or lose the kingdom from within.',
    nightPrompt:
      'A hush sweeps the grand ballroom as the chandeliers lower into candlelight shadow. Everyone, close your eyes… Silk cloaks rustle softly behind the marble statues.',
    killNarrations: [
      'Trumpets announce the dawn, only to halt mid-note. Beside the rose fountain lies {victim}, their masquerade mask cracked neatly in two.',
      'Sunlight streams across the banquet hall onto a chilling scene: {victim} fell near the velvet curtains, a black feather resting upon an overturned silver goblet.',
      'The harpsichord sits silent in the east gallery where {victim} was cornered after midnight, a royal wax seal broken in half at their feet.',
      'Whispering guests gather at the staircase landing—{victim} never reached the royal balcony, silenced behind the tapestry with a single note: "The Court sends regards."',
      'Dawn illuminates the hedge maze outside the palace windows, where {victim} is discovered beside a marble sundial, outmaneuvered in the dark.',
      'A golden mask rolls slowly across the ballroom parquet. Moments later, the court finds {victim} in the alcove, silenced before they could speak a word.',
    ],
    saveNarrations: [
      'Steel glinted briefly behind the ballroom pillars, yet when the morning trumpets sound, every guest stands unharmed—the royal Doctor intervened just in time!',
      'A torn velvet cloak near the fountain proves the Shadow Court struck, but the Doctor foiled their scheme. Nobody fell tonight.',
      'Whispered footsteps vanished into the colonnade—thanks to the Doctor’s vigilance, every guest survived the night.',
    ],
    peacefulNarrations: [
      'Candlelight flickers gently until sunrise, and the grand hall wakes in one piece. The Shadow Court stayed their hand tonight.',
      'Morning bells chime across the palace courtyard—not a single guest was lost during the night.',
    ],
    dayExileMafia:
      'Before the entire court, {victim}’s mask is lifted to reveal the Shadow Court’s emblem—{victim} was Mafia! The royal guards lead them away.',
    dayExileInnocent:
      'The ballroom gasps as {victim} is unmasked and banished from the hall—only to discover too late that {victim} was an innocent {role}.',
    townWinEnding:
      'The palace gates swing wide to golden morning light. Every spy of the Shadow Court has been unmasked—the Town wins!',
    mafiaWinEnding:
      'One by one, the chandeliers go dark as silk masks turn toward the throne. The Shadow Court now rules the ballroom—Mafia wins!',
  },
]

export function getMafiaStory(storyId?: string | null): MafiaStory {
  if (storyId) {
    const found = MAFIA_STORIES.find(story => story.id === storyId)
    if (found) return found
  }
  return MAFIA_STORIES[0]
}

export function pickMafiaStory(storyId?: string | null): MafiaStory {
  if (storyId && storyId !== 'random') {
    const found = MAFIA_STORIES.find(story => story.id === storyId)
    if (found) return found
  }
  const idx = Math.floor(Math.random() * MAFIA_STORIES.length)
  return MAFIA_STORIES[idx] ?? MAFIA_STORIES[0]
}

export function formatMafiaNarration(
  template: string,
  vars: { victim?: string; role?: string }
): string {
  return template
    .replace(/\{victim\}/g, vars.victim ?? 'A player')
    .replace(/\{role\}/g, vars.role ?? 'villager')
}

export function pickStoryLine(lines: string[], index: number): string {
  if (lines.length === 0) return ''
  const safeIndex = Math.abs(index) % lines.length
  return lines[safeIndex]
}
