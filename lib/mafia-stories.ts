export type MafiaStory = {
  id: string
  title: string
  emoji: string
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

type StorySeed = {
  id: string
  title: string
  emoji: string
  place: string
  faction: string
  opening: string
  nightPrompt: string
  killScenes: [string, string, string, string, string, string]
  saveCue: string
  exileSpot: string
  townWinEnding: string
  mafiaWinEnding: string
}

function buildStory(seed: StorySeed): MafiaStory {
  return {
    id: seed.id,
    title: seed.title,
    emoji: seed.emoji,
    opening: seed.opening,
    nightPrompt: seed.nightPrompt,
    killNarrations: [...seed.killScenes],
    saveNarrations: [
      `${seed.saveCue} When everyone gathers at dawn, all faces are present—the Doctor intervened just in time!`,
      `The ${seed.faction} moved under cover of darkness through ${seed.place}, only to be foiled at the last heartbeat by a watchful Doctor. Nobody fell tonight.`,
      `Signs of a midnight struggle lingered near ${seed.place}, yet thanks to the Doctor’s swift intervention, every single guest wakes alive at sunrise.`,
    ],
    peacefulNarrations: [
      `Night stretches long across ${seed.place}, yet dawn breaks without a single casualty. The ${seed.faction} held their hand tonight.`,
      `Morning light returns to ${seed.place} and every guest is accounted for—no one was eliminated during the night.`,
    ],
    dayExileMafia: `Cornered before the group in ${seed.place}, {victim} drops the act and reveals their allegiance—{victim} was Mafia! Everyone locks them safely inside ${seed.exileSpot}.`,
    dayExileInnocent: `Despite their desperate plea, the group escorts {victim} to ${seed.exileSpot}. Only after the door latches does the awful truth emerge: {victim} was an innocent {role}.`,
    townWinEnding: seed.townWinEnding,
    mafiaWinEnding: seed.mafiaWinEnding,
  }
}

const STORY_SEEDS: StorySeed[] = [
  {
    id: 'midnight-express',
    title: 'The Midnight Express',
    emoji: '🚂',
    place: 'the sleeper carriages',
    faction: 'Syndicate',
    opening:
      'Snow lashes the brass windows of the Midnight Express as an avalanche seals the mountain pass. With telegraph wires snapped and no rescue until the storm clears, the passengers gather in the velvet dining car. Whispers travel faster than steam: ruthless Syndicate agents boarded in disguise—and they have no intention of letting everyone reach the next station.',
    nightPrompt:
      'The train lamps dim to amber as the blizzard howls outside. Everyone, close your eyes and sink into your berths… Somewhere down the swaying corridor, footsteps pause outside a cabin door.',
    killScenes: [
      'Morning light filters through frost-caked glass, and the conductor freezes at Cabin 4. {victim} lies motionless beside an overturned teacup—a crimson ticket punched straight through the center left on the pillow.',
      'When the dining car doors slide open at dawn, {victim}’s seat is empty. Moments later, the steward discovers {victim} in the observation lounge, a shattered pocket watch stopped at 2:14 AM beside them.',
      'A sudden jolt wakes the train at sunrise. Searching the baggage car, the passengers find {victim} slumped beside an unlocked trunk, a silk glove draped neatly over their coat.',
      'The breakfast bell rings, yet {victim} never arrives. Inside the library carriage, a chessboard sits mid-game—the king tipped over next to {victim}, silenced before they could call for help.',
      'Steam hisses along the frozen platform as the passengers count heads. {victim} is found near the coupling between carriages, the Syndicate’s wax seal pressed onto the frosted glass nearby.',
      'Only the clatter of silver spoons breaks the morning silence until a gasp echoes from the sleeper car. {victim} was struck in the dark, a torn page from the passenger manifest clutched in their hand.',
    ],
    saveCue: 'A heavy thud echoed down the sleeper corridor at midnight, followed by a hurried struggle.',
    exileSpot: 'the guarded caboose',
    townWinEnding:
      'As the snowplow’s whistle echoes down the valley, the last Syndicate operative is bound in the luggage car. The surviving passengers step onto the sunlit platform—the Town wins!',
    mafiaWinEnding:
      'The whistle blows in the dark and the train lurches forward under new management. With too few honest passengers left to resist, the Syndicate claims the Midnight Express—Mafia wins!',
  },
  {
    id: 'monsoon-haveli',
    title: 'Haveli in the Monsoon',
    emoji: '🌧️',
    place: 'Chandni Haveli',
    faction: 'conspirators',
    opening:
      'Thunder shakes the carved balconies of Chandni Haveli as relentless monsoon rain washes out the only bridge back to town. Invited for the reading of a priceless estate will, the guests huddle around flickering oil lamps in the courtyard. Before the lawyer can break the wax seal, the lights flicker out—and a handwritten note warns that cold-blooded conspirators stand right inside this room.',
    nightPrompt:
      'Rain drums furiously against the courtyard tiles and the oil lamps gutter out. Everyone, close your eyes… Under cover of thunder, shadows glide silently beneath the stone arches.',
    killScenes: [
      'Dawn breaks over rain-slicked marble, and the courtyard falls dead silent. {victim} is found beneath the jasmine trellis, a brass lantern shattered beside them and the conspirators’ mark chalked on the pillar.',
      'Thunder fades into morning mist as a gasp rings out from the veranda. {victim} never made it back from the study—only a spilled cup of masala chai and a torn envelope remain.',
      'The heavy teak doors of the music room creak open at sunrise. Inside lies {victim}, the strings of an antique sitar snapped cleanly beside them in the dark.',
      'Water pools along the upstairs gallery where {victim} was cornered during the blackout. By the time the lamps are relit at dawn, only a muddy footprint vanishes toward the stairs.',
      'The estate clock chimes six, yet {victim} does not join the circle. Near the library staircase, a brass candlestick lies toppled next to {victim}—silenced while searching for clues.',
      'Morning birds break the storm’s quiet just as the guests discover {victim} in the conservatory, a single crimson marigold placed mockingly upon their coat.',
    ],
    saveCue: 'A dropped vial of tincture near the stone arches betrayed an ambush cut short.',
    exileSpot: 'the locked gatehouse',
    townWinEnding:
      'The floodwaters recede as the last conspirator is unmasked beneath the courtyard arches. Chandni Haveli is safe—the Town wins!',
    mafiaWinEnding:
      'Thunder rolls one final time over Chandni Haveli. With the remaining guests outnumbered, the conspirators claim the estate—Mafia wins!',
  },
  {
    id: 'grand-hotel-noir',
    title: 'Grand Hotel Noir',
    emoji: '🏨',
    place: 'the thirteenth-floor penthouse',
    faction: 'mob',
    opening:
      'The brass band fades out on the thirteenth floor of the Grand Hotel just as the iron elevator gates slam shut. The city’s most valuable diamond has vanished from the penthouse safe, and the house detective has sealed every exit until sunrise. Sipping cold espresso beneath crystal chandeliers, everyone smiles—yet ruthless mobsters sit right at this table.',
    nightPrompt:
      'The jazz record scratches to a halt and the chandeliers fade to black. Everyone, close your eyes… Somewhere across the checkered marble floor, the mob goes to work.',
    killScenes: [
      'Neon light bleeds through the velvet drapes at dawn. Slumped beside the grand piano is {victim}, a single ace of spades tucked neatly into their lapel.',
      'The service bell dings softly on an empty lobby. Behind the mahogany bar, the guests discover {victim}—an untouched glass of sparkling water and a dropped fedora the only clues.',
      'Sunrise paints gold across the terrace, revealing {victim} near the balcony rail. Whoever struck moved like smoke, leaving only a smoldering matchbook behind.',
      'Room 1307 stands slightly ajar when morning arrives. Inside, {victim} has been silenced beside the rotary phone, its cord cut cleanly in half.',
      'The chandelier flickers back to life over a grim discovery: {victim} fell near the coat check, a crumpled cocktail napkin reading "No loose ends" beside them.',
      'Morning coffee grows cold as the guests open the conservatory doors to find {victim}, a velvet rope coiled beside a toppled champagne tower.',
    ],
    saveCue: 'Hurried footsteps echoed past the penthouse suite at 3 AM, followed by a slamming door.',
    exileSpot: 'the vault cloakroom',
    townWinEnding:
      'The iron elevator gates finally rattle open to morning sunshine. Every mobster is in cuffs and the penthouse breathes easy—Town wins!',
    mafiaWinEnding:
      'The jazz band strikes up a slow brass tune as the chandeliers dim. The syndicate now runs the thirteenth floor—Mafia wins!',
  },
  {
    id: 'snowbound-chalet',
    title: 'Snowbound Chalet',
    emoji: '🏔️',
    place: 'Pinecrest Chalet',
    faction: 'saboteurs',
    opening:
      'An ice storm buries the mountain road and snaps the power lines to Pinecrest Chalet. Twelve miles from the nearest village, the guests crowd around the roaring stone fireplace with mugs of hot cocoa. Then someone notices the emergency radio has been smashed from the inside—and realizes predators are hiding among the skiers.',
    nightPrompt:
      'The fire crackles down to glowing embers as the lodge plunges into freezing darkness. Everyone, close your eyes… Creaking floorboards echo softly down the pine hallway.',
    killScenes: [
      'Pale winter light spills across the snowdrift outside the mudroom. {victim} is found beside the ski racks, a frosted ice pick left standing in the snow.',
      'When the hearth is relit at dawn, {victim} never comes downstairs. Upstairs in the loft, a window hangs open to the wind—{victim} was taken out before they could wake anyone.',
      'Fresh footprints vanish into the blowing pines outside the sauna. Inside, the group discovers {victim}, a wool scarf folded deliberately on the cedar bench.',
      'The kettle whistles alone in the lodge kitchen as {victim} is discovered in the pantry, a lantern still swinging gently from a nail overhead.',
      'Icicles gleam along the eaves while the lodge falls silent: {victim} fell in the game room overnight, a single wooden chess knight left beside them.',
      'Morning frost coats the balcony doors where {victim} was ambushed in the dark—no sound heard over the howling alpine wind.',
    ],
    saveCue: 'Snow tracks led straight to a bedroom window, only to break off abruptly in a scuffle.',
    exileSpot: 'the timber supply cabin',
    townWinEnding:
      'A mountain rescue helicopter thunders overhead as the last saboteur is exposed. Pinecrest Chalet is safe—Town wins!',
    mafiaWinEnding:
      'Fresh snow erases every track outside the lodge. With the remaining guests powerless to resist, the saboteurs claim Pinecrest Chalet—Mafia wins!',
  },
  {
    id: 'harbor-fog',
    title: 'Fog Over Pier 9',
    emoji: '⚓',
    place: 'Pier 9',
    faction: 'Crimson Crew',
    opening:
      'A wall of thick silver fog rolls off the bay, swallowing every lantern along Pier 9. The lighthouse beam cuts slowly across the harbor as townsfolk gather inside the Salt & Rope Tavern—the ferry won’t sail until the mist lifts. Rumor spreads from table to table: smugglers from the Crimson Crew slipped ashore tonight, determined to silence anyone who recognizes their faces.',
    nightPrompt:
      'Fog horns moan across the black water as the tavern shutters latch tight. Everyone, close your eyes… Boots crunch quietly along the wet wooden pier.',
    killScenes: [
      'The morning fog lifts just enough to reveal an overturned rowboat at the dock’s edge. {victim} lies beside a coiled anchor rope, a crimson knot tied as a grim signature.',
      'Gulls wheel overhead as the harbor master unlocks the boathouse—inside lies {victim}, an unlit brass compass still resting in their palm.',
      'The lighthouse keeper spots the signal flag hanging upside down at dawn. At the foot of the spiral stairs lies {victim}, silenced while keeping watch.',
      'Tidewater laps softly against the pilings where {victim} was ambushed near the fish market, a single silver coin gleaming on the crate beside them.',
      'The tavern door swings wide to salt air and awful news: {victim} never made it home along the seawall, only their weathered raincoat draped over the bollard.',
      'Morning bells clang from the harbor buoy as townsfolk discover {victim} by the net shed, the smugglers’ chalk anchor drawn cleanly on the timber wall.',
    ],
    saveCue: 'Lanterns flickered in the fog and a splash echoed off Pier 9 in the dead of night.',
    exileSpot: 'the lighthouse cell',
    townWinEnding:
      'Sunlight breaks over the calm bay as the last member of the Crimson Crew surrenders at Pier 9. The harbor is free—Town wins!',
    mafiaWinEnding:
      'The fog settles thick and permanent over the docks. With no one left to oppose them, the Crimson Crew claims Pier 9—Mafia wins!',
  },
  {
    id: 'royal-masquerade',
    title: 'The Royal Masquerade',
    emoji: '🎭',
    place: 'the grand ballroom',
    faction: 'Shadow Court',
    opening:
      'Beneath gilded ceilings and a thousand flickering candles, nobles and guests glide across the grand ballroom behind ornate velvet masks. When the midnight bell tolls twelve, the palace gates lock shut by royal decree: spies of the Shadow Court have infiltrated the gala. Before dawn, you must unmask the traitors hiding behind friendly smiles—or lose the kingdom from within.',
    nightPrompt:
      'A hush sweeps the grand ballroom as the chandeliers lower into candlelight shadow. Everyone, close your eyes… Silk cloaks rustle softly behind the marble statues.',
    killScenes: [
      'Trumpets announce the dawn, only to halt mid-note. Beside the rose fountain lies {victim}, their masquerade mask cracked neatly in two.',
      'Sunlight streams across the banquet hall onto a chilling scene: {victim} fell near the velvet curtains, a black feather resting upon an overturned silver goblet.',
      'The harpsichord sits silent in the east gallery where {victim} was cornered after midnight, a royal wax seal broken in half at their feet.',
      'Whispering guests gather at the staircase landing—{victim} never reached the royal balcony, silenced behind the tapestry with a single note: "The Court sends regards."',
      'Dawn illuminates the hedge maze outside the palace windows, where {victim} is discovered beside a marble sundial, outmaneuvered in the dark.',
      'A golden mask rolls slowly across the ballroom parquet. Moments later, the court finds {victim} in the alcove, silenced before they could speak a word.',
    ],
    saveCue: 'Steel glinted briefly behind the ballroom pillars before a cloak vanished into the colonnade.',
    exileSpot: 'the royal guardhouse',
    townWinEnding:
      'The palace gates swing wide to golden morning light. Every spy of the Shadow Court has been unmasked—the Town wins!',
    mafiaWinEnding:
      'One by one, the chandeliers go dark as silk masks turn toward the throne. The Shadow Court now rules the ballroom—Mafia wins!',
  },
  {
    id: 'ss-meridian',
    title: 'Voyage of the SS Meridian',
    emoji: '🚢',
    place: 'the SS Meridian',
    faction: 'stowaway ring',
    opening:
      'Three days out from port, the luxury liner SS Meridian cuts silently through an ink-black Atlantic swell. When the radio room goes dead and the captain’s log vanishes from the bridge, the guests assemble in the Art Deco promenade. Someone aboard is working for a ruthless stowaway ring—and land is still a thousand miles away.',
    nightPrompt:
      'The ship’s horn echoes across empty ocean waves as cabin portholes go dark. Everyone, close your eyes… Soft footsteps pad along the teak promenade deck.',
    killScenes: [
      'Sea spray mists the upper deck at sunrise, where {victim} is discovered beside a swinging lifeboat davit, a brass room key dropped at their feet.',
      'Morning tea is interrupted when the purser opens the map room: {victim} lies across the navigation table, a red line drawn through their cabin number.',
      'Beside the indoor saltwater pool, only gentle ripples stir the surface—{victim} was cornered near the tile columns before the sun rose.',
      'The ship’s orchestra arrives for rehearsal to find {victim} slumped beside the bass drum, a torn boarding pass fluttering in the draft.',
      'Down in the promenade arcade, a shattered porthole reveals where {victim} tried to call for help—only a coiled deck rope remains.',
      'At the stern railing, gulls circle above {victim}’s folded overcoat, a cold reminder that the stowaway ring struck again before dawn.',
    ],
    saveCue: 'A lifebuoy tumbled down the promenade stairwell at 2 AM during a frantic midnight chase.',
    exileSpot: 'the ship’s brig',
    townWinEnding:
      'The radio crackles back to life and the coastline appears on the horizon with every conspirator locked in the brig—Town wins!',
    mafiaWinEnding:
      'The SS Meridian alters course under a starless sky. With the bridge seized, the stowaway ring owns the ship—Mafia wins!',
  },
  {
    id: 'shifting-sands',
    title: 'Oasis of Shifting Sands',
    emoji: '🏜️',
    place: 'the desert caravanserai',
    faction: 'Dune Raiders',
    opening:
      'A towering wall of amber sand swallows the horizon, forcing the spice caravan to seal the timber gates of the desert caravanserai. Under a ceiling of woven tapestries and copper lamps, merchants and travelers share mint tea around the courtyard well. Then the caravan master whispers the truth: Dune Raiders infiltrated the group before sunset.',
    nightPrompt:
      'Wind howls across the courtyard dunes as the copper lamps dim to embers. Everyone, close your eyes… Sand crunches softly behind the silk tents.',
    killScenes: [
      'Golden desert sunlight pierces the haze as the gates unbar—beside the courtyard well lies {victim}, an empty waterskin and a bronze crescent token beside them.',
      'When the spice chests are counted at dawn, {victim} is missing. Inside the carpet tent, {victim} lies silenced atop a rolled crimson rug.',
      'Near the camel stables, a lantern swings wildly in the morning breeze over {victim}, a silk desert scarf left tied to the wooden post.',
      'A trail of spilled saffron leads across the sandstone archway straight to {victim}, struck quietly while checking the watchtower.',
      'Morning prayers pause as someone discovers {victim} in the map alcove, the caravan’s route chart torn cleanly in half beside them.',
      'Sand drifts across the rooftop parapet where {victim} kept lookout—only a dropped spyglass and a grim silence greet the sunrise.',
    ],
    saveCue: 'A lantern flared near the courtyard well and shadows scattered into the sandstorm.',
    exileSpot: 'the stone watchtower',
    townWinEnding:
      'The sandstorm clears to a brilliant blue desert sky as the last Dune Raider is bound—the caravan rides safely on! Town wins!',
    mafiaWinEnding:
      'The caravanserai gates swing open to desert silence. With the honest travelers outnumbered, the Dune Raiders seize the spice hoard—Mafia wins!',
  },
  {
    id: 'velvet-circus',
    title: 'The Velvet Circus',
    emoji: '🎪',
    place: 'the big-top grounds',
    faction: 'Midnight Ring',
    opening:
      'Rain drums against the striped canvas of the Velvet Circus long after the final applause fades. Muddy roads trap the painted wagons in the meadow overnight, leaving acrobats, jugglers, and stagehands crowded inside the center ring. Then the ringmaster’s golden whistle is found snapped in two—the Midnight Ring has come to claim the show.',
    nightPrompt:
      'The carnival bulbs flicker off one by one until only lightning lights the big top. Everyone, close your eyes… Someone slips quietly between the painted wagons.',
    killScenes: [
      'Dawn filters through the canvas roof onto the sawdust ring, where {victim} lies beneath the trapeze ladder with a painted playing card pinned to their vest.',
      'The ticket booth door creaks open in the morning rain, revealing {victim} slumped beside a spilled roll of crimson admission stubs.',
      'Inside the hall of mirrors, a single cracked panel reflects {victim}, silenced quietly among a dozen distorted reflections.',
      'Outside the costume wagon, sequined capes hang damp in the mist—and inside lies {victim}, a feathered top hat resting beside them.',
      'The calliope organ lets out one eerie chord as the troupe discovers {victim} behind the velvet curtain, trapped before they could run.',
      'Near the juggling props, three wooden pins lie scattered in a triangle around {victim}—the unmistakable calling card of the Midnight Ring.',
    ],
    saveCue: 'A spotlight snapped on briefly inside the big top, scattering figures into the rain.',
    exileSpot: 'the locked ticket caravan',
    townWinEnding:
      'The meadow dries in golden sunshine as the last conspirator is unmasked in the center ring—the show goes on! Town wins!',
    mafiaWinEnding:
      'The carnival lights blaze back on under new ringleaders. The Midnight Ring now owns the Velvet Circus—Mafia wins!',
  },
  {
    id: 'midnight-museum',
    title: 'Midnight at the Museum',
    emoji: '🏛️',
    place: 'the Grand History Museum',
    faction: 'Art Syndicate',
    opening:
      'Moments after the charity gala’s final toast, steel security shutters crash over every doorway of the Grand History Museum. The priceless Sapphire Scarab has vanished from its glass pedestal, trapping curators, donors, and guards beneath the towering dinosaur skeletons. The thieves didn’t escape—they are still mingling right here in the marble hall.',
    nightPrompt:
      'Emergency lights cast long skeletal shadows across the marble galleries. Everyone, close your eyes… Soft sneakers echo past the Egyptian wing.',
    killScenes: [
      'Morning light creeps through the skylight onto the Dinosaur Hall, where {victim} lies beneath the T-Rex ribcage with a velvet museum rope draped nearby.',
      'Inside the Egyptian gallery, a glass display case stands ajar beside {victim}, a fake scarab replica left mockingly on the marble floor.',
      'The Renaissance wing falls silent when the guests discover {victim} beneath a massive oil portrait, a slashed gallery guide resting at their side.',
      'Near the security desk, static hisses on the monitors—{victim} was ambushed while trying to unlock the main lobby doors.',
      'In the medieval armor corridor, a fallen iron gauntlet points straight toward {victim}, silenced between rows of silent suits of steel.',
      'Morning bells ring outside as the group finds {victim} in the planetarium dome, constellations still spinning quietly overhead.',
    ],
    saveCue: 'A motion alarm chirped briefly in the sculpture wing before falling silent again.',
    exileSpot: 'the restoration vault',
    townWinEnding:
      'The steel shutters rise to morning sunshine as the stolen Sapphire Scarab is recovered from the last thief—Town wins!',
    mafiaWinEnding:
      'Before the morning shift arrives, the Art Syndicate walks out with every treasure in the building—Mafia wins!',
  },
  {
    id: 'outpost-europa',
    title: 'Outpost Europa-9',
    emoji: '🛸',
    place: 'Outpost Europa-9',
    faction: 'rogue operatives',
    opening:
      'Beneath miles of shimmering blue ice on Jupiter’s moon Europa, the deep-space research dome goes into red lockdown. Someone deliberately severed the comms dish linking Outpost Europa-9 to Earth, leaving the crew stranded in humming corridors. Emergency logs confirm the worst: rogue operatives aboard are hunting the crew one by one.',
    nightPrompt:
      'Airlock lights shift to deep crimson as the station enters sleep cycle. Everyone, close your eyes… Magnetic boots whisper down the zero-gravity corridor.',
    killScenes: [
      'The morning oxygen chime wakes the dome to horror: {victim} is found inside the hydroponics bay, a cracked helmet visor lying among glowing ferns.',
      'In the observation cupola overlooking Jupiter’s swirling storms, {victim} lies silent beside a wiped mission tablet.',
      'A warning beacon blinks outside Cargo Bay 3, where {victim} was ambushed before they could trigger the manual override.',
      'Down in the core reactor hallway, frost coats the keypad where {victim} tried to seal the bulkhead—too late to escape the rogue operatives.',
      'The mess hall dispenser hums alone while the crew discovers {victim} in the cryo-corridor, an erased ID badge floating near the vents.',
      'Telemetry screens flicker red inside the comms lab—{victim} fell beside the broken transmitter while attempting a distress signal.',
    ],
    saveCue: 'A bulkhead door slammed shut in Sector B, cutting off a midnight ambush seconds before disaster.',
    exileSpot: 'the containment airlock',
    townWinEnding:
      'The backup antenna locks onto Earth’s signal as the last rogue operative is sealed in containment—Outpost Europa-9 survives! Town wins!',
    mafiaWinEnding:
      'The dome’s beacons blink out under the Jovian ice. The rogue operatives have seized Outpost Europa-9—Mafia wins!',
  },
  {
    id: 'castle-blackthorn',
    title: 'Castle Blackthorn',
    emoji: '🏰',
    place: 'Castle Blackthorn',
    faction: 'Iron Dagger clan',
    opening:
      'Lightning splits the Scottish highlands as the drawbridge of Castle Blackthorn jams halfway in the moat. Gathered around a crackling banquet hearth for a winter summit, lords, scholars, and guards trade uneasy glances. A raven drops a charred parchment on the oak table: assassins of the Iron Dagger clan sit among the banquet guests.',
    nightPrompt:
      'Torches sputter along the stone battlements as wind howls through the arrow slits. Everyone, close your eyes… Cloak hems brush silently past the tapestry hall.',
    killScenes: [
      'Gray highland mist curls into the courtyard at sunrise, where {victim} lies beside the stone well with an iron dagger etched into the oak bucket.',
      'The great hall falls quiet when the steward unlocks the armory—{victim} fell beneath the crossed banners before dawn.',
      'Up in the spiral bell tower, ravens scatter into the morning sky above {victim}, a snuffed beeswax taper resting beside them.',
      'Beside the flickering kitchen hearth, {victim} is discovered near the cellar stairs, a spilled pewter goblet rolling slowly across the flagstones.',
      'Dawn breaks over the castle library, revealing {victim} slumped beside an ancient chronicle—its bookmark stained with black wax.',
      'Near the battlements, sleet melts across {victim}’s tartan cloak, silenced while watching the jammed drawbridge.',
    ],
    saveCue: 'A torch tumbled down the spiral staircase at midnight, exposing an assassin mid-stride.',
    exileSpot: 'the stone dungeon cell',
    townWinEnding:
      'The drawbridge cranks open to crisp highland sunlight as the last Iron Dagger assassin surrenders—Castle Blackthorn stands! Town wins!',
    mafiaWinEnding:
      'Black banners rise above the stone keep in the morning fog. The Iron Dagger clan now rules Castle Blackthorn—Mafia wins!',
  },
  {
    id: 'backlot-stage-13',
    title: 'Backlot Stage 13',
    emoji: '🎬',
    place: 'Soundstage 13',
    faction: 'rival studio fixers',
    opening:
      'A torrential storm knocks out the studio gates on the final night of shooting the biggest blockbuster of the decade. Cast, crew, and producers shelter inside Soundstage 13 among cardboard palaces and glowing floodlights. Then the master film reels vanish from the editing booth—rival studio fixers are hiding right on set.',
    nightPrompt:
      'The stage manager pulls the breaker and the giant spotlights cool into darkness. Everyone, close your eyes… Someone creeps quietly behind the painted backdrops.',
    killScenes: [
      'Morning light slips through the studio skylights onto the fake palace throne, where {victim} lies beside a snapped wooden clapperboard.',
      'Inside the wardrobe trailer, silk costumes hang in disarray around {victim}, a director’s megaphone toppled at their feet.',
      'The editing suite door stands unlocked at sunrise—{victim} fell beside the splicing table, a coil of 35mm film tangled around the chair.',
      'Out on the painted street set, {victim} is discovered beneath a cardboard lamppost, a script page marked "Cut" resting beside them.',
      'In the makeup room, a ring of bulbs flickers over {victim}, silenced while checking the prop safe.',
      'Near the sound mixer’s booth, headphones dangle silently above {victim}—taken out before they could replay the hidden recording.',
    ],
    saveCue: 'A boom mic crashed onto the stage floor at midnight, startling an attacker out of the shadows.',
    exileSpot: 'the locked prop cage',
    townWinEnding:
      'The studio gates roll open and the master reels are saved—every fixer is exposed! Town wins!',
    mafiaWinEnding:
      'By sunrise the reels are gone and the rivals control the final cut. Backlot Stage 13 belongs to the Mafia!',
  },
  {
    id: 'monsoon-island',
    title: 'Monsoon Island Resort',
    emoji: '🌴',
    place: 'Coral Palm Resort',
    faction: 'island syndicate',
    opening:
      'High winds snap the mooring lines of the only ferry at Coral Palm Resort, stranding VIP guests beneath swaying coconut palms. As palm-leaf lanterns sway along the boardwalk, the resort manager delivers grim news: members of an island syndicate are posing as vacationers—and nobody leaves until the squall breaks.',
    nightPrompt:
      'Ocean surf booms against the reef as the cabana torches flicker out. Everyone, close your eyes… Bare footprints cross the wet sand beneath the palms.',
    killScenes: [
      'Pink sunrise illuminates the infinity pool, where {victim}’s sunhat floats silently beside the lounge chair where {victim} fell.',
      'Near the tiki bar, shattered coconut shells scatter beside {victim}, a folded resort map marked with a red X lying nearby.',
      'Down on the wooden jetty, morning waves lap under the planks where {victim} was ambushed while looking for the rescue flare.',
      'Inside the beachfront hammock pavilion, the ocean breeze rocks empty canvas beside {victim}, silenced under cover of the surf.',
      'The breakfast buffet sits untouched as staff find {victim} by the hibiscus garden, a dropped room keycard gleaming in the dew.',
      'Beside the kayak rack, an overturned paddle marks where {victim} tried to escape into the cove before dawn.',
    ],
    saveCue: 'A flare briefly lit the palm boardwalk at 2 AM, driving shadows back into the surf.',
    exileSpot: 'the boathouse cabana',
    townWinEnding:
      'The rescue catamaran glides into the turquoise lagoon as the last syndicate agent is caught—Town wins!',
    mafiaWinEnding:
      'Palm fronds sway over an eerily quiet resort. The island syndicate owns Coral Palm now—Mafia wins!',
  },
  {
    id: 'forbidden-library',
    title: 'The Forbidden Library',
    emoji: '📚',
    place: 'the Grand Archive',
    faction: 'Cinder Order',
    opening:
      'Heavy winter snow seals the iron doors of the centuries-old Grand Archive during a rare midnight symposium. Scholars and archivists huddle beneath towering oak bookshelves lined with priceless manuscripts. Then a burned bookmark surfaces on the reading table: agents of the Cinder Order have come to silence anyone who guards the secret codex.',
    nightPrompt:
      'Green banker lamps click off row by row until the stacks sink into dusty gloom. Everyone, close your eyes… Soft footsteps glide between the towering shelves.',
    killScenes: [
      'Pale winter light spills through the stained-glass window onto {victim}, slumped beside an overturned rolling ladder in the history aisle.',
      'At the circulation desk, an inkwell lies spilled across the ledger beside {victim}, silenced before they could lock the rare-books vault.',
      'Inside the map gallery, a brass globe spins slowly next to {victim}, a single charred page tucked into their sleeve.',
      'Beneath the spiral iron staircase, scholars find {victim} with a magnifying glass shattered cleanly on the stone floor.',
      'Morning frost coats the reading room skylights while {victim} is discovered behind the encyclopedia stacks, a crimson ribbon tied around a closed folio.',
      'Near the card catalog, dozens of index drawers lie pulled open around {victim}—struck while searching for a hidden clue.',
    ],
    saveCue: 'A heavy leather volume crashed from the mezzanine balcony at midnight, stopping an ambush cold.',
    exileSpot: 'the locked manuscript vault',
    townWinEnding:
      'The snowplows clear the stone steps as the last Cinder Order agent is exposed—the Grand Archive endures! Town wins!',
    mafiaWinEnding:
      'Smoke curls gently through the silent stacks. With the scholars outmatched, the Cinder Order claims the archive—Mafia wins!',
  },
  {
    id: 'symphony-hall',
    title: 'Symphony Hall Encore',
    emoji: '🎻',
    place: 'the Grand Opera House',
    faction: 'Phantom Troupe',
    opening:
      'Right after the standing ovation, a citywide blackout traps musicians, patrons, and stagehands inside the gilded Grand Opera House. Velvet balconies tower above the candlelit orchestra pit while rain rattles the domed roof. Then an unsigned note flutters from the rafters: the Phantom Troupe plans to turn tonight’s encore into a tragedy.',
    nightPrompt:
      'The stage curtains sweep closed and the footlights fade to darkness. Everyone, close your eyes… Footsteps echo softly across the wooden orchestra pit.',
    killScenes: [
      'Morning light breaks through the upper gallery onto Box Seat 5, where {victim} lies beneath a fallen velvet opera cloak.',
      'Inside the orchestra pit, a snapped violin bow rests beside {victim}—silenced before the final curtain could rise.',
      'Backstage among the painted backdrops, the troupe discovers {victim} beside the grand harp, its golden strings still humming faintly.',
      'In the dressing corridor, a cracked vanity mirror frames {victim}, a single white rose placed upon the music stand.',
      'Up on the catwalk overlooking the empty crimson seats, {victim} was ambushed while trying to reach the fuse box.',
      'At the main foyer staircase, dropped gilded programs trail straight to {victim}, struck quietly in the dark.',
    ],
    saveCue: 'A sudden crash of timpani drums echoed through the dark hall, scattering figures from the pit.',
    exileSpot: 'the backstage green room',
    townWinEnding:
      'The grand chandeliers blaze back to life as the last Phantom Troupe saboteur is unmasked—bravo to the Town!',
    mafiaWinEnding:
      'The heavy velvet curtain drops one final time over an empty house. The Phantom Troupe takes the stage—Mafia wins!',
  },
  {
    id: 'dust-creek-saloon',
    title: 'Dust Creek Saloon',
    emoji: '🤠',
    place: 'Dust Creek Saloon',
    faction: 'Red Canyon Gang',
    opening:
      'A howling red dust storm forces travelers, ranchers, and cardsharps to bolt the swinging doors of Dust Creek Saloon. Oil lanterns swing from the cedar beams while the sheriff’s badge sits abandoned on the bar counter. Everyone knows the truth: outlaws from the Red Canyon Gang rode in before sunset—and they’re wearing friendly smiles.',
    nightPrompt:
      'The player piano winds down to silence and the saloon lanterns dim low. Everyone, close your eyes… Spurs jingle faintly near the upstairs railing.',
    killScenes: [
      'Sunlight spears through the shuttered windows onto the poker table, where {victim} lies slumped beside a scattered dead-man’s hand.',
      'Behind the polished oak bar, a broken sarsaparilla bottle glints beside {victim}, silenced before they could reach the back door.',
      'Up on the wooden balcony, {victim} is discovered beside a rocking chair still creaking gently in the morning draft.',
      'Near the livery archway, tumbleweeds gather beside {victim}’s dusty hat—the Red Canyon Gang left a branded poker chip behind.',
      'Morning coffee boils over on the potbelly stove as the town finds {victim} by the storeroom crates.',
      'Beside the silent player piano, {victim} fell overnight while keeping watch on the bolted swinging doors.',
    ],
    saveCue: 'A lantern shattered near the saloon stairs at midnight, forcing the outlaws to scatter.',
    exileSpot: 'the sheriff’s iron jail cell',
    townWinEnding:
      'The dust settles over Main Street as the last Red Canyon outlaw surrenders their spurs—Dust Creek is free! Town wins!',
    mafiaWinEnding:
      'The swinging doors creak open to an empty street. The Red Canyon Gang runs Dust Creek Saloon now—Mafia wins!',
  },
  {
    id: 'yacht-club-eclipse',
    title: 'Yacht Club Eclipse',
    emoji: '⛵',
    place: 'the superyacht Eclipse',
    faction: 'high-seas syndicate',
    opening:
      'Anchored in a moonlit Mediterranean cove, the sleek superyacht Eclipse hosts an invite-only midnight gala. Halfway through dessert, the engines cut out and the tender boats drift away cut loose from their lines. Champagne glasses freeze in mid-air: members of a high-seas syndicate are aboard, and the coast guard won’t hear a peep until dawn.',
    nightPrompt:
      'Underwater deck lights dim to pale turquoise as gentle waves rock the hull. Everyone, close your eyes… Bare feet glide across the sunlit-turned-shadow teak deck.',
    killScenes: [
      'Golden Mediterranean dawn gleams off the bow rail, where {victim} lies beside an overturned champagne bucket and a knotted marina line.',
      'Inside the glass-walled salon, {victim} is discovered near the helipad stairs, a luxury watch stopped at 3:08 AM beside them.',
      'Down in the wine cellar beneath the galley, a shattered vintage bottle marks where {victim} was ambushed overnight.',
      'Up on the flybridge beside the silent radar screen, {victim} fell while attempting to hail the harbor patrol.',
      'Near the teak sun loungers, a folded monogrammed towel covers the syndicate’s calling card beside {victim}.',
      'Morning gulls wheel above the stern swim platform, where {victim} was cornered in the dark before sunrise.',
    ],
    saveCue: 'A sudden splash near the stern deck roused someone in time to foil a midnight strike.',
    exileSpot: 'the lower cabin suite',
    townWinEnding:
      'The yacht’s engines roar back to life as the coast guard escorts the last conspirator ashore—Town wins!',
    mafiaWinEnding:
      'Anchor up and running dark, the Eclipse slips toward international waters under syndicate control—Mafia wins!',
  },
  {
    id: 'lantern-night-market',
    title: 'Lantern Street Night Market',
    emoji: '🏮',
    place: 'Lantern Alley',
    faction: 'Jade Triad',
    opening:
      'Red silk lanterns sway overhead as sudden curfew gates seal both ends of old Lantern Alley. Noodle vendors, tea masters, and midnight shoppers duck beneath wooden awnings as mist creeps along the cobblestones. Word spreads from stall to stall: enforcers of the Jade Triad are trapped inside the market—and they’re clearing out every witness.',
    nightPrompt:
      'Silk lanterns dim in the rising alley mist as stall shutters clatter closed. Everyone, close your eyes… Quiet footsteps move past the spice carts.',
    killScenes: [
      'Morning steam rises from a cold dumpling pot beside {victim}, a carved jade bead resting neatly on the wooden counter.',
      'Under the calligraphy awning, brushed ink still glistens beside {victim}—silenced before they could finish writing a name.',
      'Near the stone footbridge, a torn red paper lantern hangs over {victim}, ambushed where the alley narrows.',
      'Inside the quiet tea house, porcelain cups sit overturned beside {victim} on the tatami mat.',
      'Beside the antique clock stall, dozens of chimes ring six as the crowd finds {victim} behind the silk curtains.',
      'Dawn mist clears along the spice row, revealing {victim} near a spilled sack of star anise and a Triad coin.',
    ],
    saveCue: 'A stack of bamboo steamers clattered to the cobblestones at midnight, exposing an ambush.',
    exileSpot: 'the magistrate’s tea room',
    townWinEnding:
      'The alley gates unlatch to bustling morning light as the last Jade Triad operative is caught—Lantern Street is safe! Town wins!',
    mafiaWinEnding:
      'Red lanterns burn low over silent stalls. The Jade Triad controls every awning on Lantern Street—Mafia wins!',
  },
  {
    id: 'caldera-observatory',
    title: 'Caldera Observatory',
    emoji: '🌋',
    place: 'Caldera Observatory',
    faction: 'Eclipse Cell',
    opening:
      'Drifting volcanic ash grounds all vehicles along the winding ridge road to Caldera Observatory. Inside the steel telescope dome, astronomers and visiting engineers peer through the haze at an eerie orange sky. Then the main data drive vanishes from the control console—saboteurs from the Eclipse Cell are right here inside the dome.',
    nightPrompt:
      'The giant telescope dome grinds shut and the control screens dim to starry blue. Everyone, close your eyes… Soft footsteps echo along the steel catwalk.',
    killScenes: [
      'Ash-filtered sunrise streaks across the observatory floor, where {victim} lies beneath the giant brass eyepiece with a cracked lens beside them.',
      'Inside the star-chart library, constellations scatter across the desk next to {victim}, silenced before dawn.',
      'Near the seismic monitor, jagged red ink traces the moment {victim} was ambushed while watching the ridge road.',
      'Out on the concrete weather deck, a layer of gray ash outlines where {victim} fell beside the anemometer.',
      'In the break room, lukewarm coffee sits beside {victim}, an erased access keycard resting on the table.',
      'At the base of the dome’s spiral ladder, {victim} is discovered beneath a swinging flashlight beam.',
    ],
    saveCue: 'The telescope motor whirred unexpectedly at 2 AM, halting a midnight strike inside the dome.',
    exileSpot: 'the instrument locker',
    townWinEnding:
      'The ash cloud drifts away to crystal-clear mountain air as the last Eclipse Cell saboteur is unmasked—Town wins!',
    mafiaWinEnding:
      'The dome shutters stay sealed against the sky. The Eclipse Cell now commands Caldera Observatory—Mafia wins!',
  },
]

export const MAFIA_STORIES: MafiaStory[] = STORY_SEEDS.map(buildStory)

export function getMafiaStory(storyId?: string | null): MafiaStory {
  if (storyId) {
    const found = MAFIA_STORIES.find(story => story.id === storyId)
    if (found) return found
  }
  return MAFIA_STORIES[0]
}

export function pickRandomMafiaStory(excludeStoryId?: string | null): MafiaStory {
  const pool = excludeStoryId
    ? MAFIA_STORIES.filter(story => story.id !== excludeStoryId)
    : MAFIA_STORIES
  const list = pool.length > 0 ? pool : MAFIA_STORIES
  const idx = Math.floor(Math.random() * list.length)
  return list[idx] ?? MAFIA_STORIES[0]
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
