/** What the bee says. Every entry is one thought, split into the bubbles that follow each other. */
import type { Outfit } from '../components/outfits';
import { full } from '../utils/format';

export type Thought = string[];
/** Shown as a drawn face instead of text. */
export const FACE = ':face:';

const COMMUNITY: Thought[] = [
  ['Could Onett delay', 'the sun exploding?'],
  ['Onett is unc.', 'Bro is pushing 40 💀'],
  ['Never ask a woman her age,', 'or a Red Hive how they got to level 20.'],
  ['Never ask Onett', 'when the next update is.'],
  ['Beesmas update notes:', 'same Beesmas. Reheated.'],
  ['No update this month.', 'Onett is on holiday. Again.'],
  ['New 40 bee zone soon!', 'Source: I’m a bee. I can’t read.'],
  ['Can I get some gumdrops?', '…please? 🥺'],
  ['Blue Hives don’t play the game.', 'They live in Pine Tree Forest.'],
  ['Red Hive boosting nearby.', 'I can’t see. I can’t hear. 10/10.'],
  ['White Hive: “I’m still learning to boost.”', 'It has been three years.'],
  ['Red, blue or white hive?', 'Yellow. I’m not biased.'],
  ['“I don’t macro.”', 'Online for 19 hours. Never blinked.'],
  ['Reaching Mountain Top:', '“The grind is over!” It was not.'],
  ['One more Royal Jelly.', 'This one is the Mythic. I can feel it.'],
  ['It was not the Mythic.', 'One more Royal Jelly.'],
  ['Gifted Basic Bee.', 'That’s it. That’s the dream.'],
  ['Tunnel Bear isn’t slow.', 'He’s enjoying this.'],
  ['Stump Snail has 30 million health.', 'I have patience for about four.'],
  ['I went to school with Vicious Bee.', 'Sharp guy.'],
  ['Science Bear needs HOW much pollen?', 'Is he eating it?'],
  ['Spirit Bear asked for “a few” things.', 'That was last year.'],
  ['Ant Challenge tip:', 'don’t get hit by the ants.'],
  ['A sprout spawns in 5 minutes.', 'It is always 5 minutes.'],
  ['Windy Bee is just a fan.', 'A big fan.'],
  ['Rage Bee needs a nap.', 'So do you, by the way.'],
  ['Your hive: level 20.', 'Your sleep schedule: level 2.'],
  ['Bee Swarm came out in 2018.', 'I still have quests from back then.'],
  ['Just one more boost, then sleep.', 'You said that three boosts ago.'],
];
const PUNS: Thought[] = [
  ['I’d tell you a joke about honey,', 'but it’s a sticky subject.'],
  ['What do you call a bee who can’t decide?', 'A maybee.'],
  ['Why do bees have sticky hair?', 'Because they use honeycombs.'],
  ['To bee or not to bee?', 'Easy question, for me.'],
  ['What’s a bee’s favourite sport?', 'Rug-bee.'],
  ['Where do bees go on holiday?', 'Stingapore.'],
  ['How do bees get to school?', 'On the school buzz.'],
  ['What did the bee say to the flower?', '“Hey, bud.”'],
  ['Are you pollen my leg?', 'All six of them?'],
  ['I’m not lazy.', 'I’m on stand-bee.'],
  ['Bee yourself.', 'Unless you can be Gifted. Then be Gifted.'],
  ['Hive got a good feeling about today.'],
  ['That loot was un-bee-lievable.'],
  ['You’re the bee’s knees.', 'I have six, so that means a lot.'],
];
const SELF: Thought[] = [
  [FACE],
  [FACE, 'Hi.'],
  ['Buzz.', 'Sorry. Force of habit.'],
  ['I’m not watching you.', 'I’m hovering.'],
  ['Drag me somewhere nice.', 'I’ve seen this corner already.'],
  ['Drink some water.', 'Honey doesn’t count.'],
  ['Close the menu whenever you like.', 'I won’t miss it. I live out here.'],
  ['You farm, I float.', 'Great team.'],
  ['I read honey counters for a living.', 'Yours is my favourite.'],
];
const SEASON: Record<Outfit, Thought[]> = {
  christmas: [['Merry Beesmas!', 'May every present be Gifted.'], ['All I want for Beesmas', 'is a 40 bee zone.'], ['My hat: Gifted.', 'Me: still Basic.'], ['Is it Beesmas yet?', '…is it Beesmas yet?'], ['I’ve been a good bee this year.', 'Mostly.']],
  newyear: [['New year, new bee.', 'Same hive.'], ['My resolution: more honey.', 'Same as last year.'], ['Happy New Year!', 'Onett has 12 more months to delay things.']],
  patrick: [['Four-leaf clover equipped.', '+1 luck. Source: me.'], ['I found the pot of gold!', 'It was honey.'], ['The beard is real.', 'Don’t pull it.']],
  halloween: [['Boo!', '…bee.'], ['Pumpkin Patch won’t suspect a thing.', 'I’m basically undercover.'], ['The scariest thing in Bee Swarm?', 'Spirit Bear’s quest list.']],
};

export interface Facts { now: number; since: number; plan: string; goals: number; percent: number; scans: number; outfit: Outfit | null }
const HOUR = 3600_000;
const two = (n: number) => String(n).padStart(2, '0');
export const shortDate = (t: number) => { const d = new Date(t); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${two(d.getFullYear() % 100)}`; };
const many = (n: number, one: string) => `${full(n)} ${one}${n === 1 ? '' : 's'}`;

/** Thoughts about the user's own numbers. Only true ones: a number that is not there yet is left out. */
export function stats(f: Facts): Thought[] {
  const out: Thought[] = [];
  const ms = f.now - f.since;
  if (f.since > 0 && ms >= HOUR) {
    const [days, hours, seconds] = [Math.floor(ms / (24 * HOUR)), Math.floor(ms / HOUR), Math.floor(ms / 1000)];
    out.push([`You’ve been using HiveLens since ${shortDate(f.since)}.`, ...(days ? [`That is ${many(days, 'day')}.`, `Or ${many(hours, 'hour')}.`] : [`That is ${many(hours, 'hour')}.`]), `Or ${many(seconds, 'second')}! Not that I’m counting.`]);
    // Honey bees beat their wings about 200 times a second.
    out.push(['A real bee flaps 200 times a second.', `Since you got me, that makes ${full(seconds * 200)} flaps.`]);
  }
  if (f.goals && f.percent >= 100) out.push([`${f.plan}: 100% collected!`, 'Go craft it. I’ll wait.']);
  else if (f.goals) out.push([`${f.plan} is at ${Math.floor(f.percent)}%.`, f.percent >= 75 ? 'So close I can smell the honey.' : f.percent >= 35 ? 'We’re getting there.' : 'Every hive starts small.']);
  if (f.scans > 1) out.push([`We’ve read your inventory ${full(f.scans)} times.`, 'I know what’s in your bag.']);
  return out;
}

/** Picks something that was not said lately. About every fourth thought is a number, and holidays come up often. */
export function next(f: Facts, said: string[], random = Math.random): Thought {
  const fresh = (l: Thought[]) => { const left = l.filter((t) => !said.includes(key(t))); return left.length ? left : l; };
  const r = random();
  const numbers = stats(f);
  const from = r < 0.25 && numbers.length ? numbers : f.outfit && r < 0.5 ? SEASON[f.outfit] : r < 0.78 ? COMMUNITY : r < 0.92 ? PUNS : SELF;
  const l = fresh(from);
  return l[Math.min(l.length - 1, Math.floor(random() * l.length))];
}
/** Numbers change, so a thought is known by its words. */
export const key = (t: Thought) => t.join('|').replace(/[\d,/]+/g, '#');
/** Long enough to read, in milliseconds. */
export const readingTime = (text: string) => (text === FACE ? 2200 : Math.min(6000, 1500 + text.length * 55));
export const everything = [...COMMUNITY, ...PUNS, ...SELF, ...Object.values(SEASON).flat()];
