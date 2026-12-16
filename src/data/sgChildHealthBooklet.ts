/**
 * Reference content from Singapore's Child Health Booklet (Health Promotion Board, Dec 2025 print).
 * HealthHub page: https://www.healthhub.sg/programmes/parent-hub/child-health-booklet
 *
 * Everything here is taken from the booklet itself: the summary of recommended touchpoints for
 * childhood developmental screening (booklet pages 5-6), the developmental checklists with the age
 * by which 90% of Singapore children reach each milestone (pages 7-39), the parental concerns
 * boxes, the Childhood Health Behaviours Checklist (screen use, sleep, physical activity,
 * nutrition), the oral health checklist (page 68), the expected age of tooth eruption (page 69)
 * and the child safety checklist (pages 70-72). Wording is shortened, not changed in meaning.
 *
 * Vaccines are deliberately not listed one by one (same rule as stageGuidance.ts): the booklet's
 * National Childhood Immunisation Schedule is the reference, and the doctor confirms what is due.
 * Growth chart data lives in sgGrowthCharts.ts.
 */

export const SG_BOOKLET_SOURCE = {
  org: 'HPB',
  title: 'Child Health Booklet',
  url: 'https://www.healthhub.sg/programmes/parent-hub/child-health-booklet',
} as const;

const DAYS_PER_MONTH = 30.4375;

// ---------------------------------------------------------------------------
// Developmental screening touchpoints (booklet pages 5-6)
// ---------------------------------------------------------------------------

export interface SgTouchpoint {
  /** Age of the touchpoint in months. */
  months: number;
  label: string;
  /** What the doctor or nurse does at this visit. */
  checks: string[];
  /** Questions parents answer before the visit. Tell the doctor if any answer is "no". */
  parentQuestions: string[];
}

export const SG_TOUCHPOINTS: SgTouchpoint[] = [
  {
    months: 1,
    label: '4-week check',
    checks: [
      'Growth monitoring: weight, length and head circumference, plotted on the growth charts',
      'Feeding history',
      'Hearing screening, if not done at birth',
      'Physical examination and developmental check, also looking for congenital cataract, heart murmurs, prolonged jaundice, hip dysplasia, abnormal growth and feeding issues (such as difficulty with breast or bottle feeding, vomiting or reflux)',
    ],
    parentQuestions: [],
  },
  {
    months: 3,
    label: '3- or 4-month check',
    checks: [
      'Growth monitoring: weight, length and head circumference',
      'Feeding history',
      'Test for squint',
      'Hearing screening, if not done earlier',
      'Physical examination and developmental check',
    ],
    parentQuestions: [
      'Can your child keep their head upright when held in a sitting position?',
      "Does your child respond to your voice by quietening down if crying, or by smiling?",
      'Can your child visually follow your movements, turning their head from side to side?',
    ],
  },
  {
    months: 6,
    label: '6-month check',
    checks: ['Growth monitoring: weight, length and head circumference', 'Feeding history', 'Physical examination and developmental check'],
    parentQuestions: [
      'Can your child roll over?',
      'Can your child turn towards a sound?',
      'Can your child reach out for things?',
    ],
  },
  {
    months: 12,
    label: '12-month check',
    checks: [
      'Growth monitoring: weight, height and head circumference',
      'Feeding history',
      'Test for squint',
      'Physical examination and developmental check',
    ],
    parentQuestions: [
      'Can your child wave bye-bye or clap hands?',
      'Can your child say Papa or Mama?',
      'Can your child stand alone for 2 or more seconds without support?',
      'Can your child walk a few steps?',
      'Does your child have a pincer grasp?',
      'Does your child babble, point or use gestures?',
      'Does your child respond readily to affection?',
    ],
  },
  {
    months: 15,
    label: '15-month check',
    checks: ['Growth monitoring: weight, height and head circumference', 'Physical examination and developmental check'],
    parentQuestions: [],
  },
  {
    months: 18,
    label: '18-month check',
    checks: ['Growth monitoring: weight, height and head circumference', 'Test for squint', 'Physical examination and developmental check'],
    parentQuestions: [
      'Can your child stoop or bend to pick up a toy from the floor and stand up again without sitting down or touching the floor with their hands?',
      'Can your child say at least three words other than "Papa/Mama" that mean the same thing each time?',
    ],
  },
  {
    months: 30,
    label: '30-month check',
    checks: [
      'Growth monitoring: weight, height, head circumference and BMI',
      'Test for squint',
      'Physical examination and developmental check',
    ],
    parentQuestions: [
      'Can your child climb stairs without assistance?',
      'Can your child speak spontaneously in sentences of 4 syllables?',
    ],
  },
  {
    months: 48,
    label: '48-month check',
    checks: [
      'Growth monitoring: weight, height and BMI',
      'Visual acuity and test for squint',
      'Stereopsis (3D vision) test',
      'Physical examination and developmental check',
    ],
    parentQuestions: [],
  },
];

/** The touchpoint at or after this age; one up to 14 days past still counts as current. */
export function nextSgTouchpoint(ageDays: number): SgTouchpoint | null {
  return SG_TOUCHPOINTS.find((t) => Math.round(t.months * DAYS_PER_MONTH) >= ageDays - 14) ?? null;
}

// ---------------------------------------------------------------------------
// Developmental checklists (booklet pages 7-39)
// ---------------------------------------------------------------------------

export type SgDevArea = 'Personal social' | 'Fine motor-adaptive' | 'Language' | 'Gross motor';

export interface SgDevItem {
  area: SgDevArea;
  /** The booklet's short name for the item. */
  label: string;
  /** What to look for, from the booklet. */
  detail: string;
  /** Age in months by which 90% of Singapore children achieve it, as printed. */
  age90: string;
}

export interface SgScreeningWindow {
  id: string;
  label: string;
  /** Concerns to raise with the doctor (the booklet's "Parental concerns" box). */
  concerns: string[];
  items: SgDevItem[];
}

const PS: SgDevArea = 'Personal social';
const FM: SgDevArea = 'Fine motor-adaptive';
const LA: SgDevArea = 'Language';
const GM: SgDevArea = 'Gross motor';

const item = (area: SgDevArea, label: string, age90: string, detail: string): SgDevItem => ({ area, label, age90, detail });

const ITEMS = {
  regardsFace: item(PS, 'Regards face', '1', 'Lying on their back and facing you, your baby looks at you and watches you.'),
  smiles: item(PS, 'Smiles spontaneously', '1', 'When you talk and smile, your baby smiles back without being tickled or touched.'),
  excitesToy: item(PS, 'Excites at a toy', '5.5', 'Shows excitement, like kicking legs or moving arms, on seeing an attractive toy.'),
  worksForToy: item(PS, 'Works for a toy out of reach', '6.5', 'Tries to get a toy they enjoy when it is out of reach by stretching their arms or body.'),
  reactsStranger: item(PS, 'Reacts to stranger', '10', 'Seems shy or wary of strangers.'),
  wavesByeBye: item(PS, 'Waves bye-bye', '10.5', 'When you say bye-bye and wave, your child waves back without their hands or arms being touched.'),
  clapsHands: item(PS, 'Claps hands', '11', 'When you clap your hands, your child claps when asked, without their hands or arms being touched.'),
  indicatesWants: item(PS, 'Indicates wants by gestures', '13.5', 'Shows what they want without crying or whining, for example by pointing, pulling, making speech-like sounds or putting arms up to be carried.'),
  imitatesHousework: item(PS, 'Imitates household activities', '16', 'Copies what you are doing when you do housework.'),
  drinksFromCup: item(PS, 'Drinks from a cup', '18.5', 'Holds a regular cup (no spout) and drinks from it without spilling much.'),
  usesSpoon: item(PS, 'Uses spoon', '22', 'Uses a spoon to feed themselves, getting most of the food into their mouth.'),
  removesGarment: item(PS, 'Removes garment', '24', 'Completely removes any of their own clothing, such as a shirt, shoes or pants.'),
  combsDoll: item(PS, "Combs doll's hair", '24.5', "Plays imaginatively, like pretending to comb a doll's hair."),
  putsOnClothing: item(PS, 'Puts on clothing', '34', 'Puts on any of their own clothing, like underpants, socks or shoes.'),
  namesFriend: item(PS, 'Names a friend', '45.5', "Uses a friend's name when talking about or to them."),
  brushesWithHelp: item(PS, 'Brushes teeth with help', '51', 'Brushes their teeth with some help.'),
  dressesNoHelp: item(PS, 'Dresses with no help', '54', 'Dresses completely and correctly without help, except tying shoelaces and buttoning or zipping at the back.'),
  brushesNoHelp: item(PS, 'Brushes teeth with no help', '69', 'Brushes all their teeth alone, including putting toothpaste on the brush, without help or supervision.'),

  followsMidline: item(FM, 'Follows to mid-line', '1.5', 'On their back, follows a moving object from one side to straight ahead.'),
  followsPastMidline: item(FM, 'Follows past mid-line', '2.5', 'On their back, follows a moving object from one side, past the middle, towards the other side.'),
  handsTogether: item(FM, 'Hands together', '3.5', 'Touches their own hands together in front of the body.'),
  graspsRattle: item(FM, 'Grasps rattle in hand', '4', 'When a rattle touches the back or tips of their fingers, grasps it for a few seconds.'),
  follows180: item(FM, 'Follows 180 degrees', '4.5', 'On their back, eyes and head follow an object from one side all the way over to the other side.'),
  regardsRaisin: item(FM, 'Regards a raisin', '5.5', 'Focuses on a small object like a raisin placed in front of them on the table.'),
  reachesObject: item(FM, 'Reaches for an object', '6', 'Picks up a toy within reach, or reaches out for things.'),
  looksFallen: item(FM, 'Looks for a fallen object', '7', 'Looks for an object that has fallen out of sight while they were watching it.'),
  passesCube: item(FM, 'Passes a cube from hand to hand', '7.5', 'Passes something small from one hand to the other.'),
  fingerThumb: item(FM, 'Finger-thumb grasp', '10', 'Picks up a raisin with any part of the thumb and any one finger.'),
  bangsCubes: item(FM, 'Bangs 2 cubes held in hands', '10.5', 'Holding a block in each hand, hits them together without help.'),
  pincer: item(FM, 'Pincer grasp', '13.5', 'Picks up a small object like a raisin with only the tips of the thumb and index finger.'),
  scribbles: item(FM, 'Scribbles', '16', 'Makes purposeful marks on paper when given a pencil.'),
  tower2: item(FM, 'Builds a tower of 2 cubes', '17', 'Puts 2 or more small (about 1-inch) blocks on top of each other without them falling.'),
  tower468: item(FM, 'Builds a tower of 4, 6 or 8 cubes', '23 / 29 / 35.5', 'Stacks 4, 6 or 8 small blocks without them falling (ages for 4, 6 and 8 cubes).'),
  verticalLine: item(FM, 'Imitates a vertical line', '38.5', 'After watching you, draws a fairly straight vertical line more than 5 cm long.'),
  longerLine: item(FM, 'Picks the longer line', '46.5', 'Shown two lines 4 and 5 cm long, points to the longer one.'),
  copiesCircle: item(FM, 'Copies a circle', '47', 'Shown a circle, draws a closed or nearly closed round shape.'),
  copiesCross: item(FM, 'Copies a cross', '50', 'Shown a cross, draws two lines that cross.'),
  copiesSquare: item(FM, 'Copies a square', '56', 'Shown a square, draws a shape with straight lines and 4 square corners.'),
  drawsPerson: item(FM, 'Draws a person (3 or 6 parts)', '57.5 / 62.5', 'Asked to draw a boy or girl, draws at least 3 parts (or 6 parts).'),

  respondsBell: item(LA, 'Responds to a bell', '1', 'Responds to a bell they cannot see with eye movements, a change in breathing or a change in activity.'),
  vocalises: item(LA, 'Vocalises', '1.5', 'Makes sounds other than crying, like small throaty sounds or short vowels ("uh", "oo", "eh", "ah").'),
  laughs: item(LA, 'Laughs', '4.5', 'Laughs out loud without being tickled.'),
  respondsSounds: item(LA, 'Responds to sounds', '7.5', 'Turns towards a rattle shaken out of sight about 20 cm behind each ear.'),
  syllables: item(LA, 'Says single syllables', '10', 'Makes single consonant-vowel sounds like "ba", "da", "ga", "ma".'),
  imitatesSpeech: item(LA, 'Imitates speech sounds', '10', 'Imitates sounds after you, like coughing, tongue clicks or other speech sounds.'),
  papaMama: item(LA, 'Says Papa/Mama specifically', '14.5', 'Uses the words "Papa" and "Mama" for the right person.'),
  pointsBody: item(LA, 'Points to own body (2 parts)', '19', 'Without help, points to at least 2 body parts (nose, eyes, ears, hands, hair...) when asked.'),
  threeWords: item(LA, 'Says 3 words other than Papa/Mama', '21', 'Says at least three other words that mean the same thing each time.'),
  pointsPictures: item(LA, 'Points to pictures (2 or 4)', '25.5 / 28.5', 'Shown 5 picture cards (dog, bird, fish, bus, baby), points to 2 (or 4) correctly when asked.'),
  combines2: item(LA, 'Combines 2 words', '27', 'Combines at least two words into a meaningful phrase, like "play ball" or "want drink".'),
  namesPictures: item(LA, 'Names pictures (2 or 4)', '30 / 37', 'Shown the same 5 picture cards, names 2 (or 4) correctly.'),
  knowsAge: item(LA, 'Knows age, sex and name', '40', 'Answers 2 of 3 questions correctly: "How old are you?", "Are you a boy or a girl?", "What is your name?"'),
  sentence: item(LA, 'Makes a complete sentence', '48', 'Makes a sentence with words like and, or, then, but, because, so (Singlish and wrong tenses are fine).'),
  counts10: item(LA, 'Rote counts to 10', '52', 'Counts from 1 to 10 in the right order.'),
  functions: item(LA, 'Knows functions of objects', '55.5', 'Says what a cup, a pencil and a chair are used for.'),
  colours: item(LA, 'Names 3 colours', '63.5', 'Shown red, blue, green and yellow blocks one at a time, names at least 3.'),
  placesCounts: item(LA, 'Places and counts', '64', 'Puts 1, 3 and 5 blocks on a paper when asked.'),

  equalMovement: item(GM, 'Equal movement', '1', 'Lying on their back, moves arms and legs equally.'),
  liftsHead: item(GM, 'Lifts head', '1', 'On their stomach, lifts their head off the surface for a moment.'),
  head45: item(GM, 'Holds head up 45 degrees', '3', 'On their stomach, lifts the head so the face is at about 45 degrees to the surface.'),
  head90: item(GM, 'Holds head up 90 degrees', '5', 'On their stomach, lifts head and chest to look straight ahead.'),
  headSteady: item(GM, 'Sits, head steady', '5', 'Held sitting, holds the head upright and steady without bobbing.'),
  rollsOver: item(GM, 'Rolls over', '5', 'Rolls from stomach to back or back to stomach.'),
  bearsWeight: item(GM, 'Bears weight on legs', '6', 'Held loosely under the arms, takes some weight on their legs for a few seconds.'),
  chestUp: item(GM, 'Holds chest up, arm support', '7', 'On their stomach, lifts head and chest on straight arms, looking ahead.'),
  sitsAlone: item(GM, 'Sits without support', '7.5', 'Sits alone for more than 5 seconds without pillows, a chair or a wall (hands on legs or the floor are fine).'),
  standsHolding: item(GM, 'Stands holding on', '9', 'Stands holding a chair or table for more than 5 seconds.'),
  pullsToStand: item(GM, 'Pulls to stand', '10', 'Pulls up to standing without help.'),
  standsAlone: item(GM, 'Stands alone', '14.5', 'Stands without holding on for ten seconds or more.'),
  stoops: item(GM, 'Stoops to recover', '15.5', 'Bends to pick up a toy and stands up again without sitting down or touching the floor with their hands.'),
  walksWell: item(GM, 'Walks well', '16', 'Walks with good balance, rarely falls and does not sway.'),
  upSteps: item(GM, 'Walks up steps', '21.5', 'Walks up several steps alone, using the wall or rail but not holding a person.'),
  downSteps: item(GM, 'Walks down steps', '24.5', 'Walks down several steps alone, using the wall or rail but not holding a person.'),
  kicksBall: item(GM, 'Kicks ball forward', '26', 'Kicks a small ball forward without holding on to anything.'),
  jumpsUp: item(GM, 'Jumps up', '32.5', 'Jumps with both feet off the floor at the same time, without support.'),
  balance1: item(GM, 'Balances on each foot for 1 second', '37', 'Balances on each foot for at least 1 second without support.'),
  tricycle: item(GM, 'Pedals a tricycle', '41.5', 'Pedals a tricycle.'),
  stairsAlternating: item(GM, 'Walks up and down stairs', '43-44', 'Walks up and down steps with alternating feet, without the railing.'),
  balance2: item(GM, 'Balances on each foot for 2 seconds', '46-47', 'Balances on one foot (either foot) for at least 2 seconds.'),
  hops: item(GM, 'Hops', '53.5', 'Hops at least 2 times in a row on one foot without support.'),
  balance5: item(GM, 'Balances on each foot for 5 seconds', '57', 'Balances on one foot (either foot) for at least 5 seconds.'),
} satisfies Record<string, SgDevItem>;

const I = ITEMS;

/**
 * Id a tick on a booklet item is saved under (`sg-<key>`, a completed_milestone row like the
 * CDC ticks). The same skill sits in several screening windows, so one tick shows in each.
 */
export const SG_DEV_ITEM_ID = new Map<SgDevItem, string>(
  Object.entries(ITEMS).map(([key, value]) => [value as SgDevItem, `sg-${key}`])
);
export const SG_DEV_ITEM_BY_ID = new Map<string, SgDevItem>(
  Object.entries(ITEMS).map(([key, value]) => [`sg-${key}`, value as SgDevItem])
);

export const SG_SCREENING_WINDOWS: SgScreeningWindow[] = [
  {
    id: '4-8w',
    label: '4 to 8 weeks',
    concerns: [],
    items: [I.regardsFace, I.smiles, I.followsMidline, I.followsPastMidline, I.respondsBell, I.vocalises, I.equalMovement, I.liftsHead, I.head45],
  },
  {
    id: '3-5m',
    label: '3 to 5 months',
    concerns: [],
    items: [
      I.regardsFace, I.smiles, I.excitesToy,
      I.followsPastMidline, I.handsTogether, I.graspsRattle, I.follows180, I.regardsRaisin,
      I.respondsBell, I.vocalises, I.laughs, I.respondsSounds,
      I.equalMovement, I.head45, I.head90, I.headSteady, I.bearsWeight,
    ],
  },
  {
    id: '6-12m',
    label: '6 to 12 months',
    concerns: [
      'Does not babble, point or use gestures by 12 months',
      'Has lost any language skills',
      'Does not respond readily to affection',
      'Has poor eye contact',
    ],
    items: [
      I.excitesToy, I.worksForToy, I.reactsStranger, I.wavesByeBye, I.clapsHands, I.indicatesWants,
      I.follows180, I.regardsRaisin, I.reachesObject, I.looksFallen, I.passesCube, I.fingerThumb, I.bangsCubes, I.pincer,
      I.laughs, I.respondsSounds, I.syllables, I.imitatesSpeech, I.papaMama,
      I.headSteady, I.rollsOver, I.bearsWeight, I.chestUp, I.sitsAlone, I.standsHolding, I.pullsToStand,
    ],
  },
  {
    id: '15-22m',
    label: '15 to 22 months',
    concerns: [
      'Does not babble, point or use gestures by 12 months',
      'Does not speak a single word by 18 months',
      'Has lost any language skills',
      'Does not respond readily to affection',
    ],
    items: [
      I.indicatesWants, I.imitatesHousework, I.drinksFromCup,
      I.pincer, I.scribbles, I.tower2,
      I.papaMama, I.pointsBody, I.threeWords,
      I.standsAlone, I.stoops, I.walksWell, I.upSteps,
    ],
  },
  {
    id: '24-36m',
    label: '24 to 36 months',
    concerns: [
      'Does not use spontaneous (not echoed or imitated) 2-word phrases by 24 months',
      'Has lost any language or social skill',
      'Does not point to show things they are interested in',
      'Does not follow when someone points something out',
      'Does not respond readily to affection',
      'Prefers to play alone',
    ],
    items: [
      I.usesSpoon, I.removesGarment, I.combsDoll, I.putsOnClothing, I.namesFriend,
      I.tower468, I.verticalLine, I.longerLine,
      I.threeWords, I.pointsPictures, I.combines2, I.namesPictures, I.knowsAge,
      I.upSteps, I.downSteps, I.kicksBall, I.jumpsUp, I.balance1, I.tricycle,
    ],
  },
  {
    id: '4-6y',
    label: '4 to 6 years',
    concerns: [
      'Does not follow when someone points something out',
      'Cannot sit through, follow instructions and take turns when playing',
      'Does not respond readily to affection',
      'Is not interested in playing with others',
      'Seems to be in their own world',
      'Becomes very upset, anxious or clingy when separating from you, for example at school drop-off or in a new place',
      'Has great difficulty controlling their temper, or gets very moody or physically aggressive when upset',
      'Finds it hard to make friends',
    ],
    items: [
      I.putsOnClothing, I.namesFriend, I.brushesWithHelp, I.dressesNoHelp, I.brushesNoHelp,
      I.copiesCircle, I.copiesCross, I.copiesSquare, I.drawsPerson,
      I.namesPictures, I.knowsAge, I.sentence, I.counts10, I.functions, I.colours, I.placesCounts,
      I.tricycle, I.stairsAlternating, I.balance2, I.hops, I.balance5,
    ],
  },
];

/** Vision and hearing questions the booklet asks from the 15-month screening onwards. */
export const SG_VISION_HEARING_QUESTIONS: string[] = [
  'Vision: does your child frown, tilt their head to see better, or close one eye when looking into the distance in bright light?',
  'Hearing: does your child respond to sounds even when the source is out of sight, like their name being called or the phone ringing?',
];

/** The booklet's screening window for a CDC milestone bracket (months) in the Milestones tab. */
export function sgWindowForMonths(months: number): SgScreeningWindow {
  const id = months < 3 ? '4-8w' : months < 6 ? '3-5m' : months < 15 ? '6-12m' : months < 24 ? '15-22m' : months < 48 ? '24-36m' : '4-6y';
  return SG_SCREENING_WINDOWS.find((w) => w.id === id) ?? SG_SCREENING_WINDOWS[0];
}

// ---------------------------------------------------------------------------
// Childhood Health Behaviours Checklist (screen use, sleep, activity, nutrition)
// ---------------------------------------------------------------------------

interface SgHabits {
  fromMonths: number;
  label: string;
  title: string;
  points: string[];
}

const NO_SCREENS = 'No screen time at all from phones, tablets, laptops or TV, including during feeds or meals and before bed. Video chats are fine.';
const NO_BACKGROUND = 'Avoid background screens, like a TV left on, even when your child is not watching.';
const NO_SWEET_DRINKS = 'No fruit juice, sugar- or artificially sweetened drinks (like chocolate or malt drinks, packaged drinks, cola) and no caffeinated drinks.';
const SOLIDS_BODY = 'offer a variety of age-appropriate solid foods with different textures and flavours, with no added salt, sugar, oil, sauces or seasoning.';
const SOLIDS = `Once solids start, ${SOLIDS_BODY}`;
const PLATE = 'A structured routine for meals and snacks every day, in suitable portions: a quarter plate of wholegrains, a quarter plate of meat and others, and half a plate of fruit and vegetables. Snacks in moderation, like wholegrain biscuits, fruit or carrot sticks.';
const ACTIVE_180 = 'At least 180 minutes of physical activity of any intensity spread through the day, like crawling, walking and running, plus active play outdoors every day.';
const OLDER_SCREENS = [
  'Less than 1 hour of screen use a day outside school, with age-appropriate content only.',
  'Talk with your child about what they watch, keep mealtimes screen-free, and no screens in the hour before bed. Avoid background screens.',
];

const SG_HABITS: SgHabits[] = [
  {
    fromMonths: 0,
    label: '4 to 8 weeks',
    title: 'No screens, 14 to 17 hours of sleep',
    points: [
      NO_SCREENS,
      NO_BACKGROUND,
      'About 14 to 17 hours of sleep a day, naps included.',
      'At least 30 minutes of interactive floor play (not screens) spread through the day, including supervised tummy time.',
      'Breastfeed as much as possible.',
    ],
  },
  {
    fromMonths: 3,
    label: '3 to 5 months',
    title: 'No screens, tummy time, breast milk',
    points: [
      NO_SCREENS,
      NO_BACKGROUND,
      'About 14 to 17 hours of sleep a day at 3 months, and 12 to 15 hours at 4 to 5 months, naps included.',
      'At least 30 minutes of interactive floor play spread through the day, including supervised tummy time and practising rolling over.',
      'Breastfeed as much as possible.',
      `From 4 months, if solids have started: ${SOLIDS_BODY}`,
      NO_SWEET_DRINKS,
    ],
  },
  {
    fromMonths: 6,
    label: '6 to 12 months',
    title: 'Solids with no added salt or sugar',
    points: [
      NO_SCREENS,
      NO_BACKGROUND,
      'About 12 to 15 hours of sleep a day at 6 to 11 months, and 11 to 14 hours at 12 months, naps included.',
      'At least 30 minutes of interactive floor play spread through the day, including supervised crawling and cruising along furniture.',
      SOLIDS,
      'Space meals 2 to 3 hours apart to avoid overfeeding.',
      NO_SWEET_DRINKS,
    ],
  },
  {
    fromMonths: 13,
    label: '15 to 22 months',
    title: '180 minutes of active play a day',
    points: [
      NO_SCREENS,
      NO_BACKGROUND,
      'Regular sleep and wake times, with about 11 to 14 hours of sleep a day, naps included.',
      ACTIVE_180,
      PLATE,
      NO_SWEET_DRINKS,
    ],
  },
  {
    fromMonths: 24,
    label: '24 to 36 months',
    title: 'Under 1 hour of screens a day',
    points: [
      ...OLDER_SCREENS,
      'Regular sleep and wake times, with about 11 to 14 hours of sleep a day, naps included.',
      ACTIVE_180,
      PLATE,
      NO_SWEET_DRINKS,
    ],
  },
  {
    fromMonths: 48,
    label: '4 to 6 years',
    title: '60 minutes of vigorous play a day',
    points: [
      ...OLDER_SCREENS,
      'About 10 to 13 hours of sleep a day at 4 to 5 years, and 9 to 13 hours at 5 to 6 years, naps included.',
      'At least 180 minutes of physical activity a day, with at least 60 minutes of moderate to vigorous activity (running, rope-skipping, playground games), and active play outdoors every day.',
      PLATE,
      'Water, or only occasionally drinks graded Nutri-Grade A or B or with the Healthier Choice Symbol. No caffeinated drinks such as energy drinks, cola or bubble tea with caffeine.',
    ],
  },
];

export function sgHabitsFor(ageMonths: number): SgHabits {
  let pick = SG_HABITS[0];
  for (const h of SG_HABITS) if (ageMonths >= h.fromMonths) pick = h;
  return pick;
}

// ---------------------------------------------------------------------------
// Child safety checklist (booklet pages 70-72)
// ---------------------------------------------------------------------------

interface SgSafety {
  fromMonths: number;
  label: string;
  points: string[];
}

const SG_SAFETY: SgSafety[] = [
  {
    fromMonths: 0,
    label: '4 to 8 weeks',
    points: [
      'Keep bolsters, pillows, blankets and plastic bags away from your baby, and always put your baby to sleep on their back.',
      'Do not use a sarong cradle or share a bed with your baby: they sleep in a cot that meets safety standards.',
      'When preparing a bath, run cold water first, then hot water, to prevent scalds. Never leave your baby alone in the bath.',
      'Use an age-appropriate rear-facing car seat in the back seat, and never leave your baby alone in the car.',
    ],
  },
  {
    fromMonths: 3,
    label: '3 to 5 months',
    points: [
      'Keep bolsters, pillows, blankets and plastic bags away from your baby, and always put your baby to sleep on their back.',
      'No sarong cradle: your baby sleeps in a cot that meets safety standards.',
      'Never leave your baby alone on a bed, or in a cot with the sides down.',
      'Never leave your baby alone in the bath or in the car. Use a rear-facing car seat in the back seat.',
    ],
  },
  {
    fromMonths: 6,
    label: '6 to 12 months',
    points: [
      'Keep small toy parts and other choking hazards (coins, pins, buttons) out of reach.',
      'Do not use a baby walker.',
      'Keep the window grilles at home locked at all times.',
      'Never leave your child alone on a bed, in a cot with the sides down, or in a high chair.',
      'Keep hot drinks and food out of reach, and use table mats instead of tablecloths.',
      'Do not keep pails of water in the bathroom.',
      'Rear-facing car seat in the back seat, and never leave your child alone in the car.',
    ],
  },
  {
    fromMonths: 13,
    label: '15 to 22 months',
    points: [
      'Keep choking hazards out of reach, and avoid foods like whole fish balls and whole grapes.',
      'Put corner guards on sharp table edges, cover electrical outlets within reach, and secure wires and cords.',
      'Keep floors dry, and use a safety gate on stairs.',
      'Keep window grilles locked, hot drinks out of reach, and your child out of the kitchen.',
      'No pails of water in the bathroom. Supervise closely near any water: baths, pools and open water.',
      'Age-appropriate car seat in the back seat, and never leave your child alone in the car.',
    ],
  },
  {
    fromMonths: 24,
    label: '24 to 36 months',
    points: [
      'Avoid foods like whole fish balls and whole grapes that can cause choking.',
      'Keep out of reach: small objects, glassware, sharp tools, electrical equipment, matches, lighters, alcohol, and all medicines and household chemicals (in child-proof containers or locked cupboards).',
      'No playing with plastic bags. Keep window grilles locked and your child out of the kitchen.',
      'Use non-slip mats in the bathroom, and supervise closely near water.',
      'Supervise at the playground and check the equipment suits their age.',
      'Car seat in the back seat, never alone in the car, and hold their hand or carry them near roads.',
    ],
  },
  {
    fromMonths: 48,
    label: '4 to 6 years',
    points: [
      'Watch your child closely in the kitchen, especially while cooking.',
      'Make sure window grilles and doors cannot be opened by your child, and supervise them on balconies and near windows.',
      'Store medicines, household chemicals and cleaning products in child-proof containers out of reach.',
      'Never leave your child alone at home or in the car. Use an age-appropriate booster seat.',
      'A helmet for cycling or roller-blading, and never in car parks or on the street.',
      'Hold on to your child when walking along or crossing the road, and supervise near water even if they can swim.',
    ],
  },
];

export function sgSafetyFor(ageMonths: number): SgSafety {
  let pick = SG_SAFETY[0];
  for (const s of SG_SAFETY) if (ageMonths >= s.fromMonths) pick = s;
  return pick;
}

/** Useful numbers printed in the booklet (valid at the time of revision). */
export const SG_USEFUL_NUMBERS = '995 for ambulance or fire, 1777 for non-emergency ambulance, 1800 223 1313 for HPB HealthLine, and the KKH Urgent Paediatric Advice Line (UPAL).';

// ---------------------------------------------------------------------------
// Oral health (page 68) and expected tooth eruption (page 69)
// ---------------------------------------------------------------------------

/** Baby teeth with their expected eruption age in months, as printed in the booklet. */
export const SG_BABY_TEETH: Array<{ tooth: string; upper: string; lower: string }> = [
  { tooth: 'Central incisors', upper: '8-12', lower: '6-10' },
  { tooth: 'Lateral incisors', upper: '9-13', lower: '10-16' },
  { tooth: 'First molars', upper: '13-19', lower: '14-18' },
  { tooth: 'Canines', upper: '16-22', lower: '17-23' },
  { tooth: 'Second molars', upper: '25-33', lower: '23-31' },
];

export function sgTeethFor(ageMonths: number): { title: string; points: string[] } {
  const eruption = `Expected ages for baby teeth: ${SG_BABY_TEETH.map((t) => `${t.tooth.toLowerCase()} ${t.lower} months (lower) and ${t.upper} months (upper)`).join('; ')}.`;
  if (ageMonths < 6) {
    return {
      title: 'Clean gums twice a day',
      points: [
        "Clean your baby's gums and tongue at least twice a day with a clean, moist cloth wrapped around your finger.",
        eruption,
      ],
    };
  }
  if (ageMonths < 12) {
    return {
      title: 'Brush from the first tooth',
      points: [
        'From the first tooth (around 6 months), brush twice a day, in the morning and before bed, with a soft children\'s toothbrush.',
        'Fill the milk bottle with only milk or water, never juice, honey or soft drinks.',
        'Plan the first dental check by age 1.',
        eruption,
      ],
    };
  }
  if (ageMonths < 36) {
    return {
      title: 'First dental check by age 1',
      points: [
        'Floss and brush twice a day, in the morning and before bed after the last milk feed.',
        'Start moving from the bottle to a cup, and limit sweet drinks and foods.',
        'No falling asleep with a bottle of formula or sugary drinks. For night waking, offer water, diluted milk or other ways to soothe.',
        "Lift the upper lip regularly to check for white or brown spots, and see a dentist straight away if you see signs of decay.",
        'Toothpaste: the booklet limits a rice-grain smear of 1000 ppm fluoride toothpaste under age 3 to children at high risk of decay. The dentist advises at the first visit.',
        eruption,
      ],
    };
  }
  return {
    title: 'Pea-sized fluoride toothpaste',
    points: [
      'Floss and brush twice a day with a pea-sized amount of toothpaste with at least 1000 ppm fluoride, and make sure your child does not swallow it.',
      'Limit sugar, and go for regular dental check-ups.',
    ],
  };
}
