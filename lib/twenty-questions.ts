export type TwentyQuestionsCard = {
  word: string
  category: 'Animals' | 'Food & Drinks' | 'Everyday Things' | 'Places & Nature'
  hints: [string, string]
}

export const TWENTY_QUESTIONS_CATEGORIES = [
  'All',
  'Animals',
  'Food & Drinks',
  'Everyday Things',
  'Places & Nature',
] as const

export type TwentyQuestionsCategory = (typeof TWENTY_QUESTIONS_CATEGORIES)[number]

export const TWENTY_QUESTIONS_CARDS: TwentyQuestionsCard[] = [
  // Animals
  { word: 'Elephant', category: 'Animals', hints: ['It has a very long nose.', 'It is the largest land animal.'] },
  { word: 'Penguin', category: 'Animals', hints: ['It is a bird that cannot fly.', 'It loves swimming in icy cold water.'] },
  { word: 'Giraffe', category: 'Animals', hints: ['It eats leaves from the tops of trees.', 'It has the longest neck in the animal kingdom.'] },
  { word: 'Dolphin', category: 'Animals', hints: ['It lives in the ocean and loves to jump.', 'It is very smart and clicks to talk.'] },
  { word: 'Kangaroo', category: 'Animals', hints: ['It lives in Australia and hops around.', 'It carries its baby in a pouch.'] },
  { word: 'Octopus', category: 'Animals', hints: ['It lives underwater and can squirt ink.', 'It has eight stretchy arms.'] },
  { word: 'Butterfly', category: 'Animals', hints: ['It starts life as a caterpillar.', 'It has colourful wings and visits flowers.'] },
  { word: 'Tiger', category: 'Animals', hints: ['It is a big wild cat.', 'It has orange fur with black stripes.'] },
  { word: 'Chameleon', category: 'Animals', hints: ['It is a lizard with a sticky tongue.', 'It can change colour to hide.'] },
  { word: 'Owl', category: 'Animals', hints: ['It is awake at night and hoots.', 'It can turn its head almost all the way around.'] },
  { word: 'Flamingo', category: 'Animals', hints: ['It often stands on just one leg.', 'It is a tall pink bird.'] },
  { word: 'Honeybee', category: 'Animals', hints: ['It buzzes from flower to flower.', 'It lives in a hive and makes something sweet.'] },
  { word: 'Panda', category: 'Animals', hints: ['It loves crunching on bamboo.', 'It is a black-and-white bear.'] },
  { word: 'Turtle', category: 'Animals', hints: ['It moves slowly on land.', 'It carries its hard home on its back.'] },
  { word: 'Peacock', category: 'Animals', hints: ['It is a bright blue-and-green bird.', 'It fans out giant spotted tail feathers.'] },
  { word: 'Squirrel', category: 'Animals', hints: ['It has a big bushy tail.', 'It climbs trees and hides acorns.'] },
  { word: 'Shark', category: 'Animals', hints: ['It has a triangle fin on its back.', 'It has rows of sharp teeth in the ocean.'] },
  { word: 'Frog', category: 'Animals', hints: ['It leaps and says ribbit.', 'It starts life as a tadpole.'] },

  // Food & Drinks
  { word: 'Pizza', category: 'Food & Drinks', hints: ['It is baked hot and cut into triangles.', 'It has melted cheese and tomato sauce on top.'] },
  { word: 'Ice Cream', category: 'Food & Drinks', hints: ['It melts if you eat it too slowly.', 'You scoop it into a cone or cup.'] },
  { word: 'Banana', category: 'Food & Drinks', hints: ['You peel off its yellow skin.', 'Monkeys are famous for loving it.'] },
  { word: 'Popcorn', category: 'Food & Drinks', hints: ['It starts as tiny hard kernels.', 'People love eating it while watching movies.'] },
  { word: 'Pancake', category: 'Food & Drinks', hints: ['It is flat, round, and eaten for breakfast.', 'People stack them and pour syrup on top.'] },
  { word: 'Mango', category: 'Food & Drinks', hints: ['It is a juicy yellow-orange summer fruit.', 'It has one big flat stone inside.'] },
  { word: 'Watermelon', category: 'Food & Drinks', hints: ['It is green outside and red inside.', 'It is huge, sweet, and full of black seeds.'] },
  { word: 'Chocolate', category: 'Food & Drinks', hints: ['It comes from cocoa beans.', 'It is a sweet brown treat in bars or cakes.'] },
  { word: 'Samosa', category: 'Food & Drinks', hints: ['It is crispy, golden, and shaped like a triangle.', 'It is stuffed with spiced potatoes.'] },
  { word: 'Spaghetti', category: 'Food & Drinks', hints: ['It is long, thin, and twirled on a fork.', 'It is an Italian pasta dish.'] },
  { word: 'Donut', category: 'Food & Drinks', hints: ['It is a sweet snack covered in glaze or sprinkles.', 'It usually has a hole right in the middle.'] },
  { word: 'Lemonade', category: 'Food & Drinks', hints: ['It is a cold, sweet-and-sour drink.', 'It is made from yellow citrus fruit.'] },
  { word: 'Sandwich', category: 'Food & Drinks', hints: ['It is easy to pack in a lunchbox.', 'It has tasty fillings between two slices of bread.'] },
  { word: 'Strawberry', category: 'Food & Drinks', hints: ['It is a small bright red fruit.', 'Its tiny seeds are on the outside.'] },
  { word: 'Cupcake', category: 'Food & Drinks', hints: ['It is baked in a tiny paper wrapper.', 'It is a mini cake topped with frosting.'] },
  { word: 'Biryani', category: 'Food & Drinks', hints: ['It is a fragrant spiced rice dish.', 'It is cooked in layers with saffron and herbs.'] },

  // Everyday Things
  { word: 'Umbrella', category: 'Everyday Things', hints: ['You open it above your head.', 'It keeps you dry when it rains.'] },
  { word: 'Toothbrush', category: 'Everyday Things', hints: ['You use it every morning and night.', 'You put minty paste on its bristles.'] },
  { word: 'Bicycle', category: 'Everyday Things', hints: ['You balance on two wheels.', 'You push pedals with your feet to go forward.'] },
  { word: 'Backpack', category: 'Everyday Things', hints: ['It zips closed and carries your things.', 'You wear it on your shoulders to school.'] },
  { word: 'Pillow', category: 'Everyday Things', hints: ['It is soft and fluffy.', 'You rest your head on it when you sleep.'] },
  { word: 'Mirror', category: 'Everyday Things', hints: ['It is made of shiny glass.', 'When you look at it, you see yourself.'] },
  { word: 'Scissors', category: 'Everyday Things', hints: ['It has two loops for your fingers.', 'You use it to cut paper.'] },
  { word: 'Flashlight', category: 'Everyday Things', hints: ['It runs on batteries.', 'You switch it on to see in the dark.'] },
  { word: 'Balloon', category: 'Everyday Things', hints: ['You blow air into it at parties.', 'It pops loudly if it touches something sharp.'] },
  { word: 'Clock', category: 'Everyday Things', hints: ['It has numbers from 1 to 12.', 'It ticks and tells you what time it is.'] },
  { word: 'Kite', category: 'Everyday Things', hints: ['You fly it on a windy day.', 'It floats in the sky on a long string.'] },
  { word: 'Headphones', category: 'Everyday Things', hints: ['You wear them over your ears.', 'They let you listen to music privately.'] },
  { word: 'Sunglasses', category: 'Everyday Things', hints: ['You wear them on your face outside.', 'They shade your eyes on sunny days.'] },
  { word: 'Compass', category: 'Everyday Things', hints: ['Explorers carry it so they do not get lost.', 'Its needle always points north.'] },
  { word: 'Telescope', category: 'Everyday Things', hints: ['You look through it at night.', 'It makes the moon and stars look close.'] },
  { word: 'Skateboard', category: 'Everyday Things', hints: ['It is a flat wooden board with four small wheels.', 'You stand on it and push off with one foot.'] },

  // Places & Nature
  { word: 'Beach', category: 'Places & Nature', hints: ['You can build sandcastles here.', 'Ocean waves roll up onto the shore.'] },
  { word: 'Volcano', category: 'Places & Nature', hints: ['It looks like a giant mountain.', 'Hot glowing lava can erupt from its top.'] },
  { word: 'Rainbow', category: 'Places & Nature', hints: ['It appears in the sky after sun and rain.', 'It is a giant colourful arch.'] },
  { word: 'Library', category: 'Places & Nature', hints: ['People speak in quiet whispers here.', 'Its shelves are full of books you can borrow.'] },
  { word: 'Space Station', category: 'Places & Nature', hints: ['Astronauts float inside it.', 'It orbits high above Earth in outer space.'] },
  { word: 'Treehouse', category: 'Places & Nature', hints: ['You climb a ladder to reach it.', 'It is a secret fort built up in the branches.'] },
  { word: 'Waterfall', category: 'Places & Nature', hints: ['It makes a loud splashing sound.', 'A river tumbles straight off a cliff.'] },
  { word: 'Desert', category: 'Places & Nature', hints: ['It is very dry and sunny.', 'Camels and cacti live among its sand dunes.'] },
  { word: 'Lighthouse', category: 'Places & Nature', hints: ['It is a tall striped tower by the sea.', 'Its spinning light warns ships away from rocks.'] },
  { word: 'Zoo', category: 'Places & Nature', hints: ['Families walk around buying tickets to visit.', 'Lions, monkeys, and zebras live here.'] },
  { word: 'Igloo', category: 'Places & Nature', hints: ['It is shaped like a white dome.', 'It is a shelter built from blocks of snow and ice.'] },
  { word: 'Theme Park', category: 'Places & Nature', hints: ['You hear people cheering and screaming for fun.', 'It is full of roller coasters and Ferris wheels.'] },
  { word: 'Moon', category: 'Places & Nature', hints: ['You see it glowing in the night sky.', 'It changes shape from a crescent to a full circle.'] },
  { word: 'Castle', category: 'Places & Nature', hints: ['It has tall stone towers and a drawbridge.', 'Kings, queens, and knights live here in stories.'] },
  { word: 'Forest', category: 'Places & Nature', hints: ['It is shaded and full of fresh air.', 'Thousands of tall trees grow close together here.'] },
  { word: 'Aquarium', category: 'Places & Nature', hints: ['You walk past giant glowing glass tanks.', 'You can see sharks, jellyfish, and sea turtles inside.'] },
]
