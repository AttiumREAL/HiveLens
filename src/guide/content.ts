/**
 * The game guide: four stages, and a route through them for each hive colour.
 * Late game follows the written guides in GUIDES, the stages before it the community videos. Checked against the wiki.
 * Costs are never written here: the page reads them from the recipe data, so they cannot disagree with it.
 * Picture names are item ids, or ids from data/guide-images.json for bees, bears, bosses and beequips.
 */
export const COLOURS = ['mixed', 'blue', 'red', 'white'] as const;
export type Colour = (typeof COLOURS)[number];
export interface Step { /** Never change: ticks are saved under it. */ id: string; pics: string[]; text: string; why?: string }
/** Columns of pictures, with an arrow from each column to the next. */
export interface Flow { title: string; columns: { pic: string; text: string }[][]; note?: string }
export interface Part {
  title: string; /** Item ids, in the order to get them. */ buy?: string[]; buyNote?: string;
  /** Alternatives: the player needs only one of them. */ pick?: { title: string; items: [string, string][] };
  todo: Step[]; flow?: Flow;
}
export interface Stage {
  id: string; name: string; when: string; pic: string; aim: string; /** What this colour does differently here. */ note?: string;
  parts: Part[]; skip?: { item: string; why: string }[];
  hive?: { text: string; groups: { token: string; pics: string[]; note: string }[] };
  avoid?: string[]; next: string;
}

/** The whole route in one line, shown under the switch. */
export const ROUTE: Record<Colour, { pic: string; text: string }[]> = {
  mixed: [{ pic: 'basic-bee', text: 'Mixed until the Supreme Star Amulet' }, { pic: 'star-amulet', text: 'Then pick a colour. Blue is the easiest' }],
  blue: [{ pic: 'basic-bee', text: 'Mixed until 25 bees' }, { pic: 'bubble-mask', text: 'Blue from then on' }],
  red: [{ pic: 'bubble-mask', text: 'Blue until level 20' }, { pic: 'dark-scythe', text: 'Then switch to red' }],
  white: [{ pic: 'bubble-mask', text: 'Blue until level 20' }, { pic: 'digital-bee', text: 'Red while you collect Drives' }, { pic: 'gummyballer', text: 'Then switch to white' }],
};

const beginnings: Stage = {
  id: 'start', name: 'New Beginnings', when: '0 to 25 bees', pic: 'basic-bee', aim: 'Hatch 25 bees. Your hive colour does not matter yet.',
  parts: [
    {
      title: 'Get your first 10 bees', buy: ['backpack', 'vacuum', 'canister'], buyNote: 'Game codes give honey and tickets, which can pay for most of this.',
      todo: [
        { id: 'black', pics: ['black-bear', 'silver-egg'], text: 'Do Black Bear’s quests', why: 'They only ask for pollen. The first 6 give a Silver Egg.' },
        { id: 'mother', pics: ['mother-bear'], text: 'Take Mother Bear’s quests too', why: 'Many finish by themselves as you play.' },
        { id: 'eggs', pics: ['basic-egg'], text: 'Spend spare honey on Basic Eggs', why: 'One more bee helps more than a slightly better tool.' },
        { id: 'clock', pics: ['wealth-clock', 'ticket'], text: 'Use the Wealth Clock every hour', why: 'Free tickets, once you have discovered 5 bee types.' },
      ],
    },
    {
      title: 'Get to 25 bees', buy: ['pulsar', 'compressor', 'port-o-hive', 'bubble-wand', 'propeller-hat', 'hiking-boots', 'belt-bag', 'blue-guard', 'red-guard'],
      todo: [
        { id: 'eggs2', pics: ['silver-egg', 'gold-egg'], text: 'Hatch your Silver and Gold Eggs', why: 'Black Bear and Panda Bear each give one of both, so you need fewer Basic Eggs.' },
        { id: 'tabby', pics: ['ticket', 'tabby-bee'], text: 'Save 500 tickets for Tabby Bee', why: 'It gets stronger for good with every Tabby Love, so start early.' },
        { id: 'polar', pics: ['polar-bear', 'science-bear'], text: 'Start Polar Bear and Science Bear', why: 'Their quests raise bee energy and convert rate for good.' },
        { id: 'stinger', pics: ['vicious-bee', 'stinger'], text: 'Fight vicious bees at night', why: 'Go with other players. You need hundreds of stingers later.' },
      ],
    },
  ],
  skip: [{ item: 'clippers', why: 'The Vacuum replaces it within minutes' }, { item: 'elite-barrel', why: 'Half the price of a Port-O-Hive and replaced right away' }, { item: 'brave-guard', why: 'The guards from the Blue and Red HQ are better' }],
  hive: { text: 'Keep every gifted bee. These three help most:', groups: [
    { token: 'Baby Love', pics: ['baby-bee'], note: 'Double pollen. Aim for 4' }, { token: 'Token Link', pics: ['music-bee'], note: 'Collects tokens for you. Aim for 4' }, { token: 'Pollen Marks', pics: ['carpenter-bee'], note: 'More pollen inside the mark' },
  ] },
  avoid: ['Hatching a Diamond Egg or a Star Egg', 'Using stingers in fights', 'Spending tickets on anything except event bees'], next: '25 bees open the Mountain Top Shop.',
};

function early(c: Colour): Stage {
  const mixed = c === 'mixed';
  return {
    id: 'early', name: 'Early game', when: '25 to 45 bees', pic: mixed ? 'honey-mask' : 'bubble-mask', aim: 'Finish with the Supreme Star Amulet. It marks the end of early game.',
    note: { mixed: 'Bees of every colour, so every quest goes well. Best if you play yourself and rarely leave the game running.', blue: 'Lean blue from here: the best early mask, guard and backpack are blue, and it earns well while you are away.', red: 'Play blue for now. Red costs far more and earns little before level 20.', white: 'Play blue for now. White is the most expensive colour and earns little before level 20.' }[c],
    parts: [
      {
        title: 'Get to 35 bees', buy: ['glider', ...(mixed ? [] : ['blue-port-o-hive']), 'beekeepers-boots', 'beekeepers-mask', 'mondo-belt-bag', 'porcelain-dipper', 'porcelain-port-o-hive'], buyNote: 'Buy hive slots in between, whenever the next one is the cheaper choice.',
        todo: [
          { id: 'slots35', pics: ['hive-slot'], text: 'Buy hive slots up to 35', why: 'All ten cost 692 million honey together.' },
          { id: 'badges', pics: ['basic-sprinkler', 'golden-gushers'], text: 'Collect 15 badges, then buy sprinklers', why: 'They keep your field from running empty.' },
          { id: 'puff', pics: ['soft-wax', 'plastic-planter', 'candy-planter'], text: 'Clear puffshrooms and buy planters', why: 'They appear at quarter past and quarter to every hour, and drop the wax planters need.' },
          { id: 'blender', pics: ['blue-extract', 'red-extract', 'oil', 'enzymes'], text: 'Keep the Blender busy', why: 'Crafting takes hours, and all the next gear needs these.' },
        ],
      },
      {
        title: 'Get your first real gear', buy: [mixed ? 'honey-mask' : 'bubble-mask', 'cobalt-guard', 'vicious-bee-egg', 'crimson-guard'], buyNote: mixed ? 'Do you think you will go blue later? Take the Bubble Mask instead.' : undefined,
        todo: [
          { id: 'spirit', pics: ['spirit-bear', 'spirit-petal'], text: 'Make Spirit Bear your main quests', why: '30 quests, once only. Every 10th gives a Spirit Petal, and many give Glitter.' },
          { id: 'match', pics: ['glitter', 'moon-charm'], text: 'Catch fireflies and play the Night Memory Match', why: 'With Spirit Bear, the best way to get Glitter.' },
          { id: 'glue', pics: ['gummy-bear', 'glue'], text: 'Collect the Glue Dispenser every day', why: 'You need 100 for the Petal Belt alone.' },
          { id: 'level10', pics: ['treat'], text: 'Level your bees to 10 with Treats', why: 'Coconut Crab is next.' },
        ],
        flow: { title: 'Where your Vicious Bee comes from', columns: [[{ pic: 'vicious-bee', text: 'Vicious bees at night' }], [{ pic: 'stinger', text: '250 stingers' }], [{ pic: 'vicious-bee-egg', text: 'Your own Vicious Bee' }]], note: 'The two guards take 100 stingers each as well.' },
      },
      {
        title: 'Earn the Supreme Star Amulet', buy: ['pesticide-planter', 'diamond-mask', 'petal-belt', 'coconut-canister', 'coconut-clogs'], buyNote: 'The order is loose: take the one whose materials you have.',
        todo: [
          { id: 'forty', pics: ['star-amulet', 'star-treat'], text: 'Discover 40 different gifted bees', why: { mixed: 'That unlocks the Supreme Star Amulet, at 10 billion honey a roll.', blue: 'That unlocks the Supreme Star Amulet, at 10 billion honey a roll. Hope for Pop Star.', red: 'That unlocks the Supreme Star Amulet, at 10 billion honey a roll. Take Pop Star while you are blue.', white: 'That unlocks the Supreme Star Amulet, at 10 billion honey a roll. Take Pop Star while you are blue.' }[c] },
          { id: 'crab', pics: ['vicious-bee', 'coconut-crab', 'coconut'], text: 'Beat Coconut Crab every 36 hours', why: 'Bring Vicious Bee and level 10 to 12 bees. If you leave the field, its health resets.' },
          c === 'red' ? { id: 'translator', pics: ['translator', 'riley-bee'], text: 'Give your first Translator to Riley Bee', why: 'The Dark Scythe needs 250 Riley quests, so start counting early.' }
            : { id: 'translator', pics: ['translator', 'bucko-bee'], text: 'Give your first Translator to Bucko Bee', why: 'The Tide Popper needs 250 Bucko quests, so start counting early.' },
          { id: 'gift', pics: ['vicious-bee', 'tabby-bee', 'bear-bee'], text: 'Give Star Treats to event bees', why: 'Hardly anything else can gift them. Start with Vicious Bee and Tabby Bee.' },
          { id: 'slots45', pics: ['hive-slot'], text: 'Buy hive slots up to 45', why: 'Slots 36 to 45 cost 40 billion honey together.' },
          { id: 'basic', pics: ['basic-egg', 'basic-bee'], text: 'Get a gifted Basic Bee from Basic Eggs', why: '1 in 287 per egg, for 1.2 times pollen. Never spend a Star Treat on it.' },
        ],
        flow: { title: 'Five free Diamond Eggs make the Diamond Mask', columns: [[
          { pic: 'onett', text: 'Under Onett’s platform, 30 bee zone' }, { pic: 'black-bear', text: 'Black Bear, quest 35' }, { pic: 'panda-bear', text: 'Panda Bear, quest 17' }, { pic: 'dapper-bear', text: 'Dapper Bear, quest 10' }, { pic: 'brown-bear', text: 'Brown Bear, quest 75' },
        ], [{ pic: 'diamond-egg', text: '5 Diamond Eggs' }], [{ pic: 'diamond-mask', text: 'Diamond Mask' }]] },
      },
    ],
    skip: [{ item: 'spark-staff', why: 'Four creators warn against it' }, { item: 'petal-wand', why: 'Your first Spirit Petal belongs in the Petal Belt' }, ...(mixed ? [] : [{ item: 'honey-mask', why: 'The Bubble Mask makes more honey' }]), { item: 'honeycomb-belt', why: 'The Petal Belt replaces it' }],
    hive: { text: 'Around 35 bees, have a few that make each of these tokens:', groups: [
      { token: 'Blue Boost', pics: ['cool-bee', 'bucko-bee', 'frosty-bee', 'diamond-bee'], note: 'More blue pollen' }, { token: 'Red Boost', pics: ['rad-bee', 'riley-bee', 'shy-bee'], note: 'More red pollen' }, { token: 'Focus', pics: ['looker-bee', 'commander-bee', 'music-bee'], note: 'Critical hits' },
      { token: 'Haste', pics: ['hasty-bee', 'shocked-bee', 'ninja-bee'], note: 'You move faster' }, { token: 'Token Link', pics: ['rage-bee', 'exhausted-bee', 'music-bee'], note: 'Collects tokens for you' }, { token: 'Baby Love', pics: ['baby-bee'], note: 'Double pollen' },
    ] },
    avoid: ['Hatching Star Eggs: they are worth a sure gifted mythic in mid game', 'Spending Glitter, Glue, Oil, Enzymes or Extracts on boosts', 'Using stingers on Coconut Crab', ...(c === 'red' || c === 'white' ? [`Filling your hive with ${c} bees already`] : [])],
    next: 'The Supreme Star Amulet starts mid game.',
  };
}

const drives = (id: string, why: string): Step => ({ id, pics: ['robo-bear', 'red-drive', 'white-drive', 'digital-bee'], text: 'Play Robo Bear’s Challenge for Drives', why });
function mid(c: Colour): Stage {
  const riley = c === 'red';
  return {
    id: 'mid', name: 'Mid game', when: '45 bees to a level 20 hive', pic: 'digital-bee', aim: 'Fill all 50 slots, add mythic bees, then level everything to 20.',
    note: { mixed: 'Time to pick a colour. Go blue unless you boost by hand: it is the cheapest, and you already own its gear.', blue: 'This is where blue pulls ahead: it is the cheapest hive to build and the easiest to run.', red: 'Stay blue until level 20. Everything here prepares the switch.', white: 'Stay blue until level 20. Everything here prepares the switch.' }[c],
    parts: [
      {
        title: 'Fill your hive',
        todo: [
          { id: 'slots50', pics: ['hive-slot'], text: 'Buy the last five slots before leveling', why: '3.38 trillion honey, but five more bees earn more than a few extra levels.' },
          { id: 'star', pics: ['star-egg', 'buoyant-bee', 'tadpole-bee'], text: 'Hatch your Star Eggs for sure gifted mythics', why: 'First get every Rare, Epic and Legendary bee and Basic Bee gifted. Then only a mythic is left.' },
          { id: 'mythic', pics: ['black-bear', 'dapper-bear', 'brown-bear', 'mythic-egg'], text: 'Collect the free Mythic Eggs', why: 'Black Bear quest 75, Dapper Bear quest 15, Brown Bear quests 100 and 200.' },
        ],
        flow: { title: 'Where your honey goes', columns: [[{ pic: 'hive-slot', text: 'Hive slots' }], [{ pic: 'mythic-egg', text: 'Mythic bees' }], [{ pic: 'treat', text: 'Bee levels' }]] },
      },
      {
        title: 'Get Digital Bee and better planters', buy: ['digital-bee', ...(riley ? ['demon-mask'] : c === 'white' ? ['gummy-mask'] : []), 'the-supreme-saturator', 'gummy-boots', riley ? 'heat-treated-planter' : 'hydroponic-planter'],
        todo: [
          drives('robo', c === 'red' || c === 'white' ? 'Digital Bee takes 5 of each. Keep going afterwards: you need hundreds before you switch.' : 'Digital Bee takes 5 of each. Even the first few rounds earn cogs.'),
          { id: 'nectar', pics: ['comforting-vial', 'refreshing-vial', 'satisfying-vial', 'motivating-vial', 'invigorating-vial'], text: 'Keep all five nectars up with planters', why: 'They help with honey, converting and damage.' },
          riley ? { id: 'quests', pics: ['riley-bee', 'heat-treated-planter', 'dark-scythe'], text: 'Do Riley Bee’s quests every day', why: '150 unlock the Heat-Treated Planter, 250 the Dark Scythe.' }
            : { id: 'quests', pics: ['bucko-bee', 'hydroponic-planter', 'tide-popper'], text: 'Do Bucko Bee’s quests every day', why: '150 unlock the Hydroponic Planter, 250 the Tide Popper.' },
        ],
      },
      {
        title: 'Bring every bee to level 20',
        todo: [
          { id: 'boost', pics: ['glitter', 'super-smoothie', 'loaded-dice'], text: 'Learn to boost, together with others', why: 'Stay in one field with every buff running. More players there means more honey for everyone.' },
          { id: 'level20', pics: ['treat'], text: 'Put the honey into levels', why: 'Event bees first, then mythics, then the rest.' },
          { id: 'amulets', pics: ['ant-amulet', 'stick-bug-amulet', 'king-beetle-amulet', 'moon-amulet'], text: 'Improve your other amulets', why: 'The Ant Amulet is the easiest one to perfect.' },
          { id: 'polar2', pics: ['polar-bear'], text: 'Keep doing Polar Bear’s quests', why: 'Tired bees fall asleep in the middle of a boost.' },
          ...(c === 'red' || c === 'white' ? [{ id: 'save', pics: [c === 'red' ? 'red-extract' : 'glue', 'super-smoothie', 'caustic-wax', 'tropical-drink'], text: `Save up for the ${c === 'red' ? 'Dark Scythe' : 'Gummyballer'} and Coconut Belt`, why: 'Have the materials for both before you switch.' }] : []),
        ],
      },
    ],
    avoid: ['Using Turpentine: the last items need every one you find', ...(c === 'red' ? ['Switching to red below level 20'] : c === 'white' ? ['Switching to white below level 20'] : ['Going red or white just because you rolled their amulet'])],
    next: 'A level 20 hive. Now the real endgame starts.',
  };
}

const lastItems = (buy: string[]): Part => ({ title: 'Go for the last items', buy, todo: [
  { id: 'mutate', pics: ['bitterberry'], text: 'Mutate your bees with Bitterberries', why: 'Event bees first. It takes thousands, so stock up during Beesmas.' },
  { id: 'snail', pics: ['stump-snail', 'shell-amulet'], text: 'Leave Stump Snail running when you are away', why: 'Its health stays down when you leave, so you can finish it bit by bit.' },
] });

const late: Record<Colour, Stage> = {
  mixed: {
    id: 'late', name: 'Late game', when: 'Level 20 and up', pic: 'tide-popper', aim: 'Commit to one colour and get its tool.',
    note: 'None of our sources keeps a mixed hive this far. Choose a colour here, then use the switch above for its own route.',
    parts: [
      { title: 'Choose your colour', pick: { title: 'Each colour has its own tool', items: [['tide-popper', 'Blue'], ['dark-scythe', 'Red'], ['gummyballer', 'White']] }, todo: [
        { id: 'go-blue', pics: ['buoyant-bee', 'tadpole-bee'], text: 'Blue: cheapest, and earns while you are away', why: 'The best choice if you do not enjoy boosting.' },
        { id: 'go-red', pics: ['precise-bee', 'spicy-bee'], text: 'Red: the most active way to play', why: 'Takes about 1.5 quadrillion honey, 1,000 Drives and skill.' },
        { id: 'go-white', pics: ['vector-bee', 'gummy-bee'], text: 'White: the most expensive of the three', why: 'Takes at least 2 quadrillion honey, plus helpers in your field.' },
      ] },
      lastItems(['coconut-belt', 'petal-planter', 'the-planter-of-plenty']),
    ],
    next: 'That is the whole game. Now help a new player.',
  },
  blue: {
    id: 'late', name: 'Late game', when: 'Level 20 and up', pic: 'tide-popper', aim: 'Get the Tide Popper, then perfect your amulet and bees.',
    parts: [
      { title: 'Get the Tide Popper', buy: ['tide-popper'], todo: [
        { id: 'tool', pics: ['bucko-bee', 'tide-popper'], text: 'Finish 250 Bucko Bee quests', why: 'You cannot buy it without them.' },
        { id: 'blessing', pics: ['buoyant-bee'], text: 'Fill balloons before you convert', why: 'Blue makes its honey in big balloons, so give them time to grow.' },
        { id: 'passive', pics: ['star-amulet'], text: 'Roll an amulet with two abilities', why: 'One of them Pop Star. 500 billion honey a roll guarantees two.' },
      ] },
      lastItems(['coconut-belt', 'petal-planter', 'the-planter-of-plenty']),
    ],
    hive: { text: 'Replace your other bees with blue ones, step by step:', groups: [{ token: 'Mythics', pics: ['buoyant-bee', 'tadpole-bee'], note: 'The core of a blue hive' }, { token: 'Events', pics: ['digital-bee', 'bear-bee', 'tabby-bee', 'cobalt-bee'], note: 'Gifted with Star Treats' }] },
    avoid: ['Switching to red or white before you meet their full list'], next: 'That is the whole game. Now help a new player.',
  },
  red: {
    id: 'late', name: 'Late game', when: 'Level 20 and up', pic: 'dark-scythe', aim: 'Meet the whole list, switch in one go, then learn to boost.',
    parts: [
      { title: 'Before you switch', buy: ['dark-scythe', 'coconut-belt'], buyNote: 'You may switch with only the materials for the Dark Scythe: the 250 Riley quests can be done as red. The belt can wait until you boost.', todo: [
        { id: 'honey', pics: ['royal-jelly'], text: 'Save 1.5 quadrillion honey', why: '400 to 700 trillion for a fully gifted hive, 800 trillion or more for the amulet.' },
        drives('drives', 'At least 500 red and 500 white, better with 100 glitched. Any hive colour can collect the coloured ones.'),
        { id: 'helper', pics: ['fuzzy-bee'], text: 'Have a helper account full of Fuzzy Bees', why: 'It pollinates your field. One is the minimum, two are better.' },
        { id: 'beequips', pics: ['sweatband', 'pink-shades', 'kazoo', 'whistle', 'toy-drum', 'toy-horn'], text: 'Collect your beequips', why: 'The Sweatband on Digital Bee matters most: 25% red gather amount or more.' },
      ] },
      { title: 'Switch and boost', todo: [
        { id: 'roll', pics: ['royal-jelly', 'star-treat'], text: 'Change the hive in one go, all bees gifted', why: 'Roll for the mythics, then gift them with Star Treats while tickets are cheap.' },
        { id: 'passive', pics: ['star-amulet'], text: 'Get Scorching Star and Star Saw', why: 'With high red pollen and critical chance.' },
        { id: 'field', pics: ['glitter', 'loaded-dice', 'stinger', 'gumdrops', 'jelly-beans'], text: 'Boost in Pepper Patch', why: 'Keep 10 stacks of Precision and 3 Precise Marks at all times.' },
        { id: 'practise', pics: ['precise-bee'], text: 'Expect weak first boosts', why: 'Around 50 trillion is normal. Record them and see what went wrong.' },
      ], flow: { title: 'How a red boost works', columns: [[{ pic: 'spicy-bee', text: 'Spicy Bees make flames' }], [{ pic: 'dark-scythe', text: 'The Dark Scythe turns them dark' }], [{ pic: 'star-amulet', text: 'Scorching Star grows and collects' }]] } },
      { title: 'Keep growing', buy: ['petal-planter', 'the-planter-of-plenty'], todo: [
        { id: 'glitched', pics: ['robo-bear', 'glitched-drive'], text: 'Beat round 25 of Robo Bear every day', why: 'Round 20 gives a Glitched Drive every 20 hours, round 25 another. Digital Bee takes 500.' },
        { id: 'order', pics: ['digital-bee', 'precise-bee', 'spicy-bee', 'vector-bee'], text: 'Level in this order', why: 'Digital Bee, other event bees, Precise, Spicy, Vector, then the rest.' },
        { id: 'mutate', pics: ['bitterberry'], text: 'Mutate event bees first', why: 'Mythics cost about 10,000 Bitterberries each, so they come last.' },
      ] },
    ],
    hive: { text: 'A first red hive, all gifted. Fill the rest with single bees for their hive bonus.', groups: [{ token: '11 Precise', pics: ['precise-bee'], note: 'Targets and critical hits' }, { token: '10 Spicy', pics: ['spicy-bee'], note: 'Flames' }, { token: '9 Vector', pics: ['vector-bee'], note: 'Marks' }, { token: '3 Carpenter', pics: ['carpenter-bee'], note: 'Until you own Smiley Stickers' }, { token: 'Events', pics: ['digital-bee', 'bear-bee', 'tabby-bee', 'photon-bee', 'crimson-bee'], note: 'One of each' }] },
    avoid: ['Building a hive for Robo Bear only: worth it from about 100 Glitched Drives', 'Mutating mythics right after the switch'], next: 'That is the whole game. Now help a new player.',
  },
  white: {
    id: 'late', name: 'Late game', when: 'Level 20 and up', pic: 'gummyballer', aim: 'Meet the whole list, switch in one go, then learn to boost.',
    note: 'Go red first, or build a hive for Robo Bear: you need more Drives than any other colour.',
    parts: [
      { title: 'Before you switch', buy: ['gummyballer', 'coconut-belt'], buyNote: 'Many white players also own the Dark Scythe, for everything outside boosts.', todo: [
        { id: 'honey', pics: ['royal-jelly'], text: 'Save at least 2 quadrillion honey', why: 'For a gifted hive and an amulet with five stats and two abilities. White does not work without that amulet.' },
        drives('drives', '500 white and at least 300 glitched.'),
        { id: 'helper', pics: ['fuzzy-bee', 'gummy-mask', 'gumdrops'], text: 'Find your helpers', why: 'Two accounts for pollination and Guiding Star, and two or three that drop gumdrops.' },
        { id: 'beequips', pics: ['smiley-sticker', 'sweatband', 'pink-shades', 'toy-drum', 'toy-horn', 'kazoo', 'whistle'], text: 'Collect your beequips', why: 'Start with two Smiley Stickers with Honey Mark, and a Sweatband with 26% white gather amount.' },
      ] },
      { title: 'Switch and boost', todo: [
        { id: 'roll', pics: ['royal-jelly', 'star-treat'], text: 'Change the hive in one go, all bees gifted' },
        { id: 'passive', pics: ['star-amulet'], text: 'Get Gummy Star and Star Saw', why: 'With high white pollen.' },
        { id: 'field', pics: ['glitter', 'loaded-dice', 'gumdrops', 'jelly-beans', 'coconut'], text: 'Boost in Spider Field', why: 'Keep 10 stacks of Precision and 3 Precise Marks at all times.' },
        { id: 'practise', pics: ['precise-bee'], text: 'Expect weak first boosts', why: 'Around 50 trillion is normal. An eighth Precise Bee makes learning easier.' },
      ], flow: { title: 'How a white boost works', columns: [[{ pic: 'gumdrops', text: 'Helpers fill the field with goo' }], [{ pic: 'gummyballer', text: 'You grow the ball over marks' }], [{ pic: 'star-amulet', text: 'Gummy Star collects it all' }]] } },
      lastItems(['petal-planter', 'the-planter-of-plenty']),
    ],
    hive: { text: 'A standard white hive, all gifted. Fill the rest with single bees for their hive bonus.', groups: [{ token: '18 Vector', pics: ['vector-bee'], note: 'Marks and triangles' }, { token: '7 or 8 Precise', pics: ['precise-bee'], note: 'Critical hits' }, { token: '5 for Baby Love', pics: ['baby-bee'], note: 'Double pollen' }, { token: 'Events', pics: ['digital-bee', 'gummy-bee', 'bear-bee', 'tabby-bee', 'photon-bee'], note: 'One of each' }] },
    avoid: ['Switching before you can afford most of the beequips'], next: 'That is the whole game. Now help a new player.',
  },
};

const routes = Object.fromEntries(COLOURS.map((c) => [c, [beginnings, early(c), mid(c), late[c]]])) as Record<Colour, Stage[]>;
export const stagesFor = (c: Colour): Stage[] => routes[c];

/** What to keep, and for what. Shown on every stage because a wrong choice costs weeks. */
export const KEEP: [string, string][] = [
  ['diamond-egg', 'Diamond Mask'], ['star-egg', 'Gifted mythics'], ['stinger', 'Vicious Bee, guards'], ['glitter', 'Masks, guards, Petal Belt'], ['star-jelly', 'Petal Belt'], ['glue', 'Petal Belt, Coconut Clogs'],
  ['blue-extract', 'Bubble and Diamond Mask'], ['bitterberry', 'Mutations'], ['blueberry', 'Extracts'],
];

export const DISPUTED: { q: string; pick: string; other: string }[] = [
  { q: 'When to go red', pick: 'At level 20, as the red guide and three videos say', other: 'SFBSS shows how to go red before 45 bees: Festive, Crimson and Tabby Bee first, then Fire Mask, both guards and Demon Mask. Only if you boost by hand most of the time and have helper accounts.' },
  { q: 'When to go blue', pick: 'From the Mountain Top Shop', other: 'Pulsar stays mixed until the Supreme Star Amulet. Samiikkk leaves colours for late game.' },
  { q: 'First Spirit Petal', pick: 'Petal Belt: five of the seven who cover it', other: 'Samiikkk says Petal Wand. SFBSS, for red hives, says Windy Bee.' },
  { q: 'Where early game ends', pick: 'At the Supreme Star Amulet, as Pulsar puts it', other: 'Yarikz and Spp playz end it at 35 bees.' },
  { q: 'First coconut item', pick: 'Coconut Canister', other: 'Yarikz buys the cheaper Coconut Clogs first.' },
];

/** Written guides by players. Late game follows these. */
export const GUIDES: { title: string; by: string; date: string; url?: string }[] = [
  { title: 'The Definitive Red Hive Guide', by: 'riot003 and anthrox0', date: '2026-04-03', url: 'https://docs.google.com/document/d/10a954MytMtI_GEBC75iAWvxYT_M2_jrLBknIjR9J1Yk/edit' },
  { title: 'Proper RBC Guide', by: 'riot003', date: '2026-02-11', url: 'https://docs.google.com/document/d/1q4RSp_-a4QUjnFqQBzvUk4VdVjoCKr9EB16ILv9DUYE/edit' },
  { title: 'The Definitive White Hive Guide', by: 'riot003 and anthrox0', date: '2026-03-26' },
];

export const VIDEOS: { id: string; by: string; title: string; date: string }[] = [
  { id: 'IipUJqtgnj0', by: 'Banana', title: 'The FULL UPDATED Early/Mid Game GUIDE!', date: '2026-12-11' },
  { id: 'nesk3c4Le1I', by: 'WhiteHiveKing', title: 'The FASTEST Way to Progress in Bee Swarm Simulator', date: '2026-12-22' },
  { id: 'qWUPWk4Y6rc', by: 'Pulsar', title: 'The ONLY Early/Mid Game Guide You Need.', date: '2026-12-24' },
  { id: 'z2MCOx255pc', by: 'Yarikz', title: 'The LAST Bee Swarm Simulator Guide You Will Ever Need!', date: '2026-12-24' },
  { id: 'X93uwCcBlU0', by: 'Decco BSS', title: 'Gear Progression Guide: What To Buy From 0 To 35 Bees!', date: '2026-12-19' },
  { id: 'bpi1sT1fN5U', by: 'SFBSS', title: 'How to Go Early Red the RIGHT Way', date: '2026-12-21' },
  { id: 'DKptq2lVlSs', by: 'Samiikkk', title: 'The Ultimate Mid Game Guide', date: '2026-11-17' },
  { id: 'RiY2VzOiy9E', by: 'Spp playz', title: 'Complete Early Game Guide', date: '2025-10-23' },
  { id: 'CsnR4pDWtqs', by: 'Pulsar', title: 'Noob To Pro Roblox Bee Swarm Simulator', date: '2024-11-17' },
  { id: 'Fpn7YwWJJnM', by: 'VitaminSleepy', title: 'I Survived 3,000 Hours of Bee Swarm Simulator', date: '2024-03-08' },
  { id: 'CF8y-RzD2kw', by: 'KingLit100', title: 'The History Of Bee Swarm Simulator!', date: '2026-02-21' },
];
