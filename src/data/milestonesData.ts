import { MilestoneItem, MilestoneCategory } from '../types';

export interface AgeBracketInfo {
  months: number;
  label: string;
  summary: string;
  warningSigns: string[];
}

export const AGE_BRACKETS: AgeBracketInfo[] = [
  {
    months: 2,
    label: '2 Months',
    summary: 'Calms when picked up, smiles back at you, makes sounds other than crying, and holds head up on tummy.',
    warningSigns: [
      "Doesn't react to loud sounds",
      "Doesn't watch things as they move",
      "Doesn't smile at people",
      "Doesn't bring hands to mouth",
      "Can't hold head up when pushing up when on tummy",
    ],
  },
  {
    months: 4,
    label: '4 Months',
    summary: 'Smiles to get your attention, chuckles, coos back at you, and holds head steady without support.',
    warningSigns: [
      "Doesn't watch things as they move",
      "Doesn't smile at people",
      "Can't hold head steady",
      "Doesn't coo or make sounds",
      "Doesn't bring things to mouth",
      "Doesn't push down with legs when feet are placed on a hard surface",
    ],
  },
  {
    months: 6,
    label: '6 Months',
    summary: 'Knows familiar people, laughs, takes turns making sounds, reaches for toys, and rolls from tummy to back.',
    warningSigns: [
      "Doesn't try to get things that are in reach",
      "Shows no affection for caregivers",
      "Doesn't respond to sounds around him/her",
      "Has difficulty getting things to mouth",
      "Doesn't make vowel sounds ('ah', 'eh', 'oh')",
      "Doesn't roll over in either direction",
      "Seems very stiff or very floppy",
    ],
  },
  {
    months: 9,
    label: '9 Months',
    summary: 'Is shy around strangers, babbles "mamama", looks for dropped things, and sits without support.',
    warningSigns: [
      "Doesn't bear weight on legs with support",
      "Doesn't sit with help",
      "Doesn't babble ('mama', 'baba', 'dada')",
      "Doesn't play any games involving back-and-forth play",
      "Doesn't respond to own name",
      "Doesn't seem to recognize familiar people",
      "Doesn't look where you point",
    ],
  },
  {
    months: 12,
    label: '12 Months',
    summary: 'Waves bye-bye, calls a parent "mama" or "dada", pulls up to stand, and walks holding on to furniture.',
    warningSigns: [
      "Doesn't crawl",
      "Can't stand when supported",
      "Doesn't search for things that he sees you hide",
      "Doesn't say single words like 'mama' or 'dada'",
      "Doesn't learn gestures like waving or shaking head",
      "Doesn't point to things",
      "Loses skills he/she once had",
    ],
  },
  {
    months: 15,
    label: '15 Months',
    summary: 'Tries a word or two besides "mama", points to ask for help, stacks two blocks, and takes a few steps alone.',
    warningSigns: [
      "Doesn't point to show things to others",
      "Can't walk",
      "Doesn't know what familiar things are for",
      "Doesn't copy others",
      "Doesn't gain new words",
      "Doesn't have at least 1-2 words besides mama/dada",
    ],
  },
  {
    months: 18,
    label: '18 Months',
    summary: 'Says three or more words, follows one-step directions, walks alone, and scribbles.',
    warningSigns: [
      "Doesn't point to show things to others",
      "Can't walk",
      "Doesn't know what familiar things are for",
      "Doesn't copy others",
      "Doesn't have at least 6 words",
      "Doesn't notice or mind when a caregiver leaves or returns",
    ],
  },
  {
    months: 24,
    label: '24 Months (2 Years)',
    summary: 'Says two words together, points to body parts, kicks a ball, runs, and eats with a spoon.',
    warningSigns: [
      "Doesn't use 2-word phrases (for example, 'drink milk')",
      "Doesn't know what to do with common things, like a brush, phone, fork, spoon",
      "Doesn't copy actions and words",
      "Doesn't follow simple instructions",
      "Doesn't walk steadily",
      "Loses skills once had",
    ],
  },
  {
    months: 30,
    label: '30 Months (2.5 Years)',
    summary: 'Says about 50 words, pretends with toys, follows two-step instructions, and jumps with both feet.',
    warningSigns: [
      "Doesn't say at least 50 words",
      "Doesn't use 2 or more words together",
      "Doesn't imitate actions or words",
      "Doesn't follow simple 2-step directions",
      "Doesn't engage in pretend play",
    ],
  },
  {
    months: 36,
    label: '36 Months (3 Years)',
    summary: 'Calms within 10 minutes when you leave, asks who/what/where/why, draws a circle when shown, and uses a fork.',
    warningSigns: [
      "Falls down a lot or has trouble with stairs",
      "Drools or has very unclear speech",
      "Can't work simple toys (such as peg boards, simple puzzles, turning handle)",
      "Doesn't speak in sentences",
      "Doesn't understand simple instructions",
      "Doesn't make eye contact",
    ],
  },
];

/**
 * Milestones from the CDC "Learn the Signs. Act Early." checklists (2022 update, with the AAP).
 * Each item is something most children (75% or more) can do by that age.
 * Ids of earlier items are kept where the meaning matches, so saved ticks still apply.
 */
export const CDC_MILESTONES: MilestoneItem[] = [
  // 2 MONTHS
  { id: 'm2_soc_1', category: 'social', ageMonthBracket: 2, title: 'Calms down when spoken to or picked up', description: 'Calms down when spoken to or picked up.' },
  { id: 'm2_soc_3', category: 'social', ageMonthBracket: 2, title: 'Looks at your face', description: 'Looks at your face.' },
  { id: 'm2_soc_4', category: 'social', ageMonthBracket: 2, title: 'Seems happy to see you when you walk up', description: 'Seems happy to see you when you walk up.' },
  { id: 'm2_soc_2', category: 'social', ageMonthBracket: 2, title: 'Smiles when you talk to or smile at them', description: 'Smiles when you talk to or smile at them.' },
  { id: 'm2_lang_1', category: 'language', ageMonthBracket: 2, title: 'Makes sounds other than crying', description: 'Makes sounds other than crying.' },
  { id: 'm2_lang_2', category: 'language', ageMonthBracket: 2, title: 'Reacts to loud sounds', description: 'Reacts to loud sounds.' },
  { id: 'm2_cog_1', category: 'cognitive', ageMonthBracket: 2, title: 'Watches you as you move', description: 'Watches you as you move.' },
  { id: 'm2_cog_2', category: 'cognitive', ageMonthBracket: 2, title: 'Looks at a toy for several seconds', description: 'Looks at a toy for several seconds.' },
  { id: 'm2_mov_1', category: 'movement', ageMonthBracket: 2, title: 'Holds head up when on tummy', description: 'Holds head up when on tummy.' },
  { id: 'm2_mov_3', category: 'movement', ageMonthBracket: 2, title: 'Moves both arms and both legs', description: 'Moves both arms and both legs.' },
  { id: 'm2_mov_2', category: 'movement', ageMonthBracket: 2, title: 'Opens hands briefly', description: 'Opens hands briefly.' },
  // 4 MONTHS
  { id: 'm4_soc_1', category: 'social', ageMonthBracket: 4, title: 'Smiles on their own to get your attention', description: 'Smiles on their own to get your attention.' },
  { id: 'm4_soc_2', category: 'social', ageMonthBracket: 4, title: 'Chuckles (not yet a full laugh) when you try to make them laugh', description: 'Chuckles (not yet a full laugh) when you try to make them laugh.' },
  { id: 'm4_soc_3', category: 'social', ageMonthBracket: 4, title: 'Looks at you, moves, or makes sounds to get or keep your attention', description: 'Looks at you, moves, or makes sounds to get or keep your attention.' },
  { id: 'm4_lang_1', category: 'language', ageMonthBracket: 4, title: 'Makes cooing sounds like "oooo" and "aahh"', description: 'Makes cooing sounds like "oooo" and "aahh".' },
  { id: 'm4_lang_3', category: 'language', ageMonthBracket: 4, title: 'Makes sounds back when you talk to them', description: 'Makes sounds back when you talk to them.' },
  { id: 'm4_lang_2', category: 'language', ageMonthBracket: 4, title: 'Turns head toward the sound of your voice', description: 'Turns head toward the sound of your voice.' },
  { id: 'm4_cog_2', category: 'cognitive', ageMonthBracket: 4, title: 'When hungry, opens mouth on seeing breast or bottle', description: 'When hungry, opens mouth on seeing breast or bottle.' },
  { id: 'm4_cog_3', category: 'cognitive', ageMonthBracket: 4, title: 'Looks at their hands with interest', description: 'Looks at their hands with interest.' },
  { id: 'm4_mov_1', category: 'movement', ageMonthBracket: 4, title: 'Holds head steady without support when you hold them', description: 'Holds head steady without support when you hold them.' },
  { id: 'm4_mov_3', category: 'movement', ageMonthBracket: 4, title: 'Holds a toy when you put it in their hand', description: 'Holds a toy when you put it in their hand.' },
  { id: 'm4_mov_4', category: 'movement', ageMonthBracket: 4, title: 'Uses an arm to swing at toys', description: 'Uses an arm to swing at toys.' },
  { id: 'm4_mov_5', category: 'movement', ageMonthBracket: 4, title: 'Brings hands to mouth', description: 'Brings hands to mouth.' },
  { id: 'm4_mov_2', category: 'movement', ageMonthBracket: 4, title: 'Pushes up onto elbows or forearms when on tummy', description: 'Pushes up onto elbows or forearms when on tummy.' },
  // 6 MONTHS
  { id: 'm6_soc_1', category: 'social', ageMonthBracket: 6, title: 'Knows familiar people', description: 'Knows familiar people.' },
  { id: 'm6_soc_2', category: 'social', ageMonthBracket: 6, title: 'Likes to look at self in a mirror', description: 'Likes to look at self in a mirror.' },
  { id: 'm6_soc_3', category: 'social', ageMonthBracket: 6, title: 'Laughs', description: 'Laughs.' },
  { id: 'm6_lang_1', category: 'language', ageMonthBracket: 6, title: 'Takes turns making sounds with you', description: 'Takes turns making sounds with you.' },
  { id: 'm6_lang_2', category: 'language', ageMonthBracket: 6, title: 'Blows "raspberries" (sticks tongue out and blows)', description: 'Blows "raspberries" (sticks tongue out and blows).' },
  { id: 'm6_lang_3', category: 'language', ageMonthBracket: 6, title: 'Makes squealing noises', description: 'Makes squealing noises.' },
  { id: 'm6_cog_1', category: 'cognitive', ageMonthBracket: 6, title: 'Puts things in mouth to explore them', description: 'Puts things in mouth to explore them.' },
  { id: 'm6_cog_2', category: 'cognitive', ageMonthBracket: 6, title: 'Reaches to grab a toy they want', description: 'Reaches to grab a toy they want.' },
  { id: 'm6_cog_3', category: 'cognitive', ageMonthBracket: 6, title: 'Closes lips to show they don\'t want more food', description: 'Closes lips to show they don\'t want more food.' },
  { id: 'm6_mov_1', category: 'movement', ageMonthBracket: 6, title: 'Rolls from tummy to back', description: 'Rolls from tummy to back.' },
  { id: 'm6_mov_3', category: 'movement', ageMonthBracket: 6, title: 'Pushes up with straight arms when on tummy', description: 'Pushes up with straight arms when on tummy.' },
  { id: 'm6_mov_2', category: 'movement', ageMonthBracket: 6, title: 'Leans on hands to support self when sitting', description: 'Leans on hands to support self when sitting.' },
  // 9 MONTHS
  { id: 'm9_soc_1', category: 'social', ageMonthBracket: 9, title: 'Is shy, clingy, or fearful around strangers', description: 'Is shy, clingy, or fearful around strangers.' },
  { id: 'm9_soc_2', category: 'social', ageMonthBracket: 9, title: 'Shows several facial expressions, like happy, sad, angry, and surprised', description: 'Shows several facial expressions, like happy, sad, angry, and surprised.' },
  { id: 'm9_lang_2', category: 'social', ageMonthBracket: 9, title: 'Looks when you call their name', description: 'Looks when you call their name.' },
  { id: 'm9_soc_3', category: 'social', ageMonthBracket: 9, title: 'Reacts when you leave (looks, reaches for you, or cries)', description: 'Reacts when you leave (looks, reaches for you, or cries).' },
  { id: 'm9_soc_4', category: 'social', ageMonthBracket: 9, title: 'Smiles or laughs when you play peek-a-boo', description: 'Smiles or laughs when you play peek-a-boo.' },
  { id: 'm9_lang_1', category: 'language', ageMonthBracket: 9, title: 'Makes a lot of different sounds like "mamamama" and "babababa"', description: 'Makes a lot of different sounds like "mamamama" and "babababa".' },
  { id: 'm9_lang_3', category: 'language', ageMonthBracket: 9, title: 'Lifts arms up to be picked up', description: 'Lifts arms up to be picked up.' },
  { id: 'm9_cog_1', category: 'cognitive', ageMonthBracket: 9, title: 'Looks for objects when dropped out of sight (like a spoon or toy)', description: 'Looks for objects when dropped out of sight (like a spoon or toy).' },
  { id: 'm9_cog_2', category: 'cognitive', ageMonthBracket: 9, title: 'Bangs two things together', description: 'Bangs two things together.' },
  { id: 'm9_mov_3', category: 'movement', ageMonthBracket: 9, title: 'Gets to a sitting position by themselves', description: 'Gets to a sitting position by themselves.' },
  { id: 'm9_mov_4', category: 'movement', ageMonthBracket: 9, title: 'Moves things from one hand to the other hand', description: 'Moves things from one hand to the other hand.' },
  { id: 'm9_mov_5', category: 'movement', ageMonthBracket: 9, title: 'Uses fingers to "rake" food toward themselves', description: 'Uses fingers to "rake" food toward themselves.' },
  { id: 'm9_mov_1', category: 'movement', ageMonthBracket: 9, title: 'Sits without support', description: 'Sits without support.' },
  // 12 MONTHS
  { id: 'm12_soc_1', category: 'social', ageMonthBracket: 12, title: 'Plays games with you, like pat-a-cake', description: 'Plays games with you, like pat-a-cake.' },
  { id: 'm12_lang_1', category: 'language', ageMonthBracket: 12, title: 'Waves "bye-bye"', description: 'Waves "bye-bye".' },
  { id: 'm12_lang_2', category: 'language', ageMonthBracket: 12, title: 'Calls a parent "mama", "dada", or another special name', description: 'Calls a parent "mama", "dada", or another special name.' },
  { id: 'm12_lang_3', category: 'language', ageMonthBracket: 12, title: 'Understands "no" (pauses briefly or stops when you say it)', description: 'Understands "no" (pauses briefly or stops when you say it).' },
  { id: 'm12_cog_1', category: 'cognitive', ageMonthBracket: 12, title: 'Puts something in a container, like a block in a cup', description: 'Puts something in a container, like a block in a cup.' },
  { id: 'm12_cog_2', category: 'cognitive', ageMonthBracket: 12, title: 'Looks for things they see you hide, like a toy under a blanket', description: 'Looks for things they see you hide, like a toy under a blanket.' },
  { id: 'm9_mov_2', category: 'movement', ageMonthBracket: 12, title: 'Pulls up to stand', description: 'Pulls up to stand.' },
  { id: 'm12_mov_2', category: 'movement', ageMonthBracket: 12, title: 'Walks, holding on to furniture', description: 'Walks, holding on to furniture.' },
  { id: 'm12_mov_3', category: 'movement', ageMonthBracket: 12, title: 'Drinks from a cup without a lid, as you hold it', description: 'Drinks from a cup without a lid, as you hold it.' },
  { id: 'm12_mov_1', category: 'movement', ageMonthBracket: 12, title: 'Picks things up between thumb and pointer finger, like small bits of food', description: 'Picks things up between thumb and pointer finger, like small bits of food.' },
  // 15 MONTHS
  { id: 'm15_soc_1', category: 'social', ageMonthBracket: 15, title: 'Copies other children while playing', description: 'Copies other children while playing.' },
  { id: 'm15_soc_2', category: 'social', ageMonthBracket: 15, title: 'Shows you an object they like', description: 'Shows you an object they like.' },
  { id: 'm15_soc_3', category: 'social', ageMonthBracket: 15, title: 'Claps when excited', description: 'Claps when excited.' },
  { id: 'm15_soc_4', category: 'social', ageMonthBracket: 15, title: 'Hugs a stuffed doll or other toy', description: 'Hugs a stuffed doll or other toy.' },
  { id: 'm15_soc_5', category: 'social', ageMonthBracket: 15, title: 'Shows you affection (hugs, cuddles, or kisses you)', description: 'Shows you affection (hugs, cuddles, or kisses you).' },
  { id: 'm15_lang_1', category: 'language', ageMonthBracket: 15, title: 'Tries to say one or two words besides "mama" or "dada", like "ba" for ball', description: 'Tries to say one or two words besides "mama" or "dada", like "ba" for ball.' },
  { id: 'm15_lang_2', category: 'language', ageMonthBracket: 15, title: 'Looks at a familiar object when you name it', description: 'Looks at a familiar object when you name it.' },
  { id: 'm15_lang_3', category: 'language', ageMonthBracket: 15, title: 'Follows directions given with both a gesture and words', description: 'Follows directions given with both a gesture and words.' },
  { id: 'm15_lang_4', category: 'language', ageMonthBracket: 15, title: 'Points to ask for something or to get help', description: 'Points to ask for something or to get help.' },
  { id: 'm15_cog_1', category: 'cognitive', ageMonthBracket: 15, title: 'Tries to use things the right way, like a phone, cup, or book', description: 'Tries to use things the right way, like a phone, cup, or book.' },
  { id: 'm15_cog_2', category: 'cognitive', ageMonthBracket: 15, title: 'Stacks at least two small objects, like blocks', description: 'Stacks at least two small objects, like blocks.' },
  { id: 'm15_mov_1', category: 'movement', ageMonthBracket: 15, title: 'Takes a few steps on their own', description: 'Takes a few steps on their own.' },
  { id: 'm15_mov_2', category: 'movement', ageMonthBracket: 15, title: 'Uses fingers to feed themselves some food', description: 'Uses fingers to feed themselves some food.' },
  // 18 MONTHS
  { id: 'm18_soc_1', category: 'social', ageMonthBracket: 18, title: 'Moves away from you, but looks to make sure you are close by', description: 'Moves away from you, but looks to make sure you are close by.' },
  { id: 'm18_lang_2', category: 'social', ageMonthBracket: 18, title: 'Points to show you something interesting', description: 'Points to show you something interesting.' },
  { id: 'm18_soc_3', category: 'social', ageMonthBracket: 18, title: 'Puts hands out for you to wash them', description: 'Puts hands out for you to wash them.' },
  { id: 'm18_soc_4', category: 'social', ageMonthBracket: 18, title: 'Looks at a few pages in a book with you', description: 'Looks at a few pages in a book with you.' },
  { id: 'm18_soc_5', category: 'social', ageMonthBracket: 18, title: 'Helps you dress them by pushing an arm through a sleeve or lifting a foot', description: 'Helps you dress them by pushing an arm through a sleeve or lifting a foot.' },
  { id: 'm18_lang_1', category: 'language', ageMonthBracket: 18, title: 'Tries to say three or more words besides "mama" or "dada"', description: 'Tries to say three or more words besides "mama" or "dada".' },
  { id: 'm18_lang_3', category: 'language', ageMonthBracket: 18, title: 'Follows one-step directions without any gestures', description: 'Follows one-step directions without any gestures.' },
  { id: 'm18_cog_1', category: 'cognitive', ageMonthBracket: 18, title: 'Copies you doing chores, like sweeping', description: 'Copies you doing chores, like sweeping.' },
  { id: 'm18_cog_2', category: 'cognitive', ageMonthBracket: 18, title: 'Plays with toys in a simple way, like pushing a toy car', description: 'Plays with toys in a simple way, like pushing a toy car.' },
  { id: 'm18_mov_1', category: 'movement', ageMonthBracket: 18, title: 'Walks without holding on to anyone or anything', description: 'Walks without holding on to anyone or anything.' },
  { id: 'm18_mov_3', category: 'movement', ageMonthBracket: 18, title: 'Scribbles', description: 'Scribbles.' },
  { id: 'm18_mov_2', category: 'movement', ageMonthBracket: 18, title: 'Drinks from a cup without a lid and may spill sometimes', description: 'Drinks from a cup without a lid and may spill sometimes.' },
  { id: 'm18_mov_4', category: 'movement', ageMonthBracket: 18, title: 'Feeds themselves with their fingers', description: 'Feeds themselves with their fingers.' },
  { id: 'm18_mov_5', category: 'movement', ageMonthBracket: 18, title: 'Tries to use a spoon', description: 'Tries to use a spoon.' },
  { id: 'm18_mov_6', category: 'movement', ageMonthBracket: 18, title: 'Climbs on and off a couch or chair without help', description: 'Climbs on and off a couch or chair without help.' },
  // 24 MONTHS
  { id: 'm24_soc_1', category: 'social', ageMonthBracket: 24, title: 'Notices when others are hurt or upset', description: 'Notices when others are hurt or upset.' },
  { id: 'm24_soc_2', category: 'social', ageMonthBracket: 24, title: 'Looks at your face to see how to react in a new situation', description: 'Looks at your face to see how to react in a new situation.' },
  { id: 'm24_lang_3', category: 'language', ageMonthBracket: 24, title: 'Points to things in a book when you ask, like "Where is the bear?"', description: 'Points to things in a book when you ask, like "Where is the bear?".' },
  { id: 'm24_lang_1', category: 'language', ageMonthBracket: 24, title: 'Says at least two words together, like "More milk"', description: 'Says at least two words together, like "More milk".' },
  { id: 'm24_lang_2', category: 'language', ageMonthBracket: 24, title: 'Points to at least two body parts when you ask', description: 'Points to at least two body parts when you ask.' },
  { id: 'm24_lang_4', category: 'language', ageMonthBracket: 24, title: 'Uses more gestures than waving and pointing, like blowing a kiss or nodding yes', description: 'Uses more gestures than waving and pointing, like blowing a kiss or nodding yes.' },
  { id: 'm24_cog_2', category: 'cognitive', ageMonthBracket: 24, title: 'Holds something in one hand while using the other hand', description: 'Holds something in one hand while using the other hand.' },
  { id: 'm24_cog_3', category: 'cognitive', ageMonthBracket: 24, title: 'Tries to use switches, knobs, or buttons on a toy', description: 'Tries to use switches, knobs, or buttons on a toy.' },
  { id: 'm24_cog_4', category: 'cognitive', ageMonthBracket: 24, title: 'Plays with more than one toy at the same time', description: 'Plays with more than one toy at the same time.' },
  { id: 'm24_mov_2', category: 'movement', ageMonthBracket: 24, title: 'Kicks a ball', description: 'Kicks a ball.' },
  { id: 'm24_mov_1', category: 'movement', ageMonthBracket: 24, title: 'Runs', description: 'Runs.' },
  { id: 'm24_mov_3', category: 'movement', ageMonthBracket: 24, title: 'Walks (not climbs) up a few stairs with or without help', description: 'Walks (not climbs) up a few stairs with or without help.' },
  { id: 'm24_mov_4', category: 'movement', ageMonthBracket: 24, title: 'Eats with a spoon', description: 'Eats with a spoon.' },
  // 30 MONTHS
  { id: 'm30_soc_1', category: 'social', ageMonthBracket: 30, title: 'Plays next to other children and sometimes plays with them', description: 'Plays next to other children and sometimes plays with them.' },
  { id: 'm30_soc_2', category: 'social', ageMonthBracket: 30, title: 'Shows you what they can do by saying "Look at me!"', description: 'Shows you what they can do by saying "Look at me!".' },
  { id: 'm30_soc_3', category: 'social', ageMonthBracket: 30, title: 'Follows simple routines when told, like helping pick up toys', description: 'Follows simple routines when told, like helping pick up toys.' },
  { id: 'm30_lang_1', category: 'language', ageMonthBracket: 30, title: 'Says about 50 words', description: 'Says about 50 words.' },
  { id: 'm30_lang_2', category: 'language', ageMonthBracket: 30, title: 'Says two or more words together, with one action word, like "Doggie run"', description: 'Says two or more words together, with one action word, like "Doggie run".' },
  { id: 'm30_lang_3', category: 'language', ageMonthBracket: 30, title: 'Names things in a book when you point and ask "What is this?"', description: 'Names things in a book when you point and ask "What is this?".' },
  { id: 'm30_lang_4', category: 'language', ageMonthBracket: 30, title: 'Says words like "I", "me", or "we"', description: 'Says words like "I", "me", or "we".' },
  { id: 'm30_cog_1', category: 'cognitive', ageMonthBracket: 30, title: 'Uses things to pretend, like feeding a block to a doll as if it were food', description: 'Uses things to pretend, like feeding a block to a doll as if it were food.' },
  { id: 'm30_cog_2', category: 'cognitive', ageMonthBracket: 30, title: 'Shows simple problem-solving skills, like standing on a stool to reach something', description: 'Shows simple problem-solving skills, like standing on a stool to reach something.' },
  { id: 'm30_cog_3', category: 'cognitive', ageMonthBracket: 30, title: 'Follows two-step instructions, like "Put the toy down and close the door"', description: 'Follows two-step instructions, like "Put the toy down and close the door".' },
  { id: 'm30_cog_4', category: 'cognitive', ageMonthBracket: 30, title: 'Knows at least one color, like pointing to red when asked', description: 'Knows at least one color, like pointing to red when asked.' },
  { id: 'm30_mov_1', category: 'movement', ageMonthBracket: 30, title: 'Uses hands to twist things, like turning doorknobs or unscrewing lids', description: 'Uses hands to twist things, like turning doorknobs or unscrewing lids.' },
  { id: 'm30_mov_2', category: 'movement', ageMonthBracket: 30, title: 'Takes some clothes off by themselves, like loose pants or an open jacket', description: 'Takes some clothes off by themselves, like loose pants or an open jacket.' },
  { id: 'm30_mov_3', category: 'movement', ageMonthBracket: 30, title: 'Jumps off the ground with both feet', description: 'Jumps off the ground with both feet.' },
  { id: 'm30_mov_4', category: 'movement', ageMonthBracket: 30, title: 'Turns book pages, one at a time, when you read to them', description: 'Turns book pages, one at a time, when you read to them.' },
  // 36 MONTHS
  { id: 'm36_soc_2', category: 'social', ageMonthBracket: 36, title: 'Calms down within 10 minutes after you leave, like at a childcare drop-off', description: 'Calms down within 10 minutes after you leave, like at a childcare drop-off.' },
  { id: 'm36_soc_1', category: 'social', ageMonthBracket: 36, title: 'Notices other children and joins them to play', description: 'Notices other children and joins them to play.' },
  { id: 'm36_lang_1', category: 'language', ageMonthBracket: 36, title: 'Talks with you in conversation using at least two back-and-forth exchanges', description: 'Talks with you in conversation using at least two back-and-forth exchanges.' },
  { id: 'm36_lang_2', category: 'language', ageMonthBracket: 36, title: 'Asks "who", "what", "where", or "why" questions', description: 'Asks "who", "what", "where", or "why" questions.' },
  { id: 'm36_lang_3', category: 'language', ageMonthBracket: 36, title: 'Says what action is happening in a picture or book, like "running" or "eating"', description: 'Says what action is happening in a picture or book, like "running" or "eating".' },
  { id: 'm36_lang_4', category: 'language', ageMonthBracket: 36, title: 'Says first name, when asked', description: 'Says first name, when asked.' },
  { id: 'm36_lang_5', category: 'language', ageMonthBracket: 36, title: 'Talks well enough for others to understand, most of the time', description: 'Talks well enough for others to understand, most of the time.' },
  { id: 'm36_cog_1', category: 'cognitive', ageMonthBracket: 36, title: 'Draws a circle, when you show them how', description: 'Draws a circle, when you show them how.' },
  { id: 'm36_cog_2', category: 'cognitive', ageMonthBracket: 36, title: 'Avoids touching hot objects, like a stove, when you warn them', description: 'Avoids touching hot objects, like a stove, when you warn them.' },
  { id: 'm36_mov_3', category: 'movement', ageMonthBracket: 36, title: 'Strings items together, like large beads or macaroni', description: 'Strings items together, like large beads or macaroni.' },
  { id: 'm36_mov_4', category: 'movement', ageMonthBracket: 36, title: 'Puts on some clothes by themselves, like loose pants or a jacket', description: 'Puts on some clothes by themselves, like loose pants or a jacket.' },
  { id: 'm36_mov_5', category: 'movement', ageMonthBracket: 36, title: 'Uses a fork', description: 'Uses a fork.' },
];

export const CDC_ACTIVITY_TIPS: Record<number, string[]> = {
  2: [
    'Respond when your baby makes sounds: smile and talk back, so they learn to take turns in a conversation.',
    'Talk, read, and sing to your baby to help them develop and understand language.',
    'Cuddle and hold your baby. This helps them feel safe and cared for; you will not spoil them.',
  ],
  4: [
    'Respond warmly to your baby\'s sounds and smiles, and talk back to build turn-taking.',
    'Give safe chances to reach for, kick at, and explore toys, for example on a blanket on the floor.',
    'Talk, read, and sing to your baby to support later speech and understanding.',
    'Keep screen time to video calls with loved ones; screens are not recommended before age 2.',
    'Feed only breast milk or formula until about 6 months: no water, other drinks, or solids yet.',
    'Give plenty of floor time and limit time in swings, strollers, and bouncy seats.',
  ],
  6: [
    'Play back-and-forth games: copy your baby\'s smiles and sounds.',
    'Read every day using colorful pictures, and answer when your baby babbles back.',
    'Point out and name things you see on walks, like cars, trees, and animals.',
    'Sing and play music with your baby.',
    'Keep screen time to video calls with loved ones.',
    'Place toys just out of reach during tummy or back time to encourage rolling.',
  ],
  9: [
    'Repeat your baby\'s sounds and say simple words that use those sounds.',
    'Place toys just out of reach to encourage crawling, scooting, or rolling.',
    'Teach simple gestures like waving "bye-bye" or shaking your head "no".',
    'Play peek-a-boo, for example by covering your head with a cloth.',
    'Play "my turn, your turn" by passing a toy back and forth.',
    'Name the pictures in books as you point to them.',
  ],
  12: [
    'Teach the behaviors you want: show what to do and respond with praise or hugs.',
    'Talk about what you are doing and sing about daily routines.',
    'Repeat and build on the words your baby tries, adding a little more each time.',
  ],
  15: [
    'Repeat and expand your child\'s early words, like answering "ba" with "Yes, a big ball!"',
    'When your child points at something, name it and pause to see if they make a sound before you hand it over.',
    'Let your child help with simple tasks, like getting their shoes or putting socks in a basket.',
  ],
  18: [
    'Praise the behaviors you want more than you react to the ones you don\'t.',
    'Encourage pretend play, like feeding a stuffed animal with a spoon.',
    'Help your child notice how others feel and suggest kind responses.',
    'Ask simple questions about what\'s around you, like "What is that?"',
    'Let your child drink from an open cup and practice eating with a spoon.',
    'Offer simple choices, such as which of two shirts to wear.',
  ],
  24: [
    'Repeat unclear words back correctly, like "You want more banana."',
    'Supervise play with other children and help them practice sharing and taking turns.',
    'Let your child carry light things to the table, and thank them for helping.',
    'Give balls to kick, roll, and throw.',
    'Offer toys that show cause and effect, like ones with buttons that make something happen.',
    'Offer healthy foods and let your child decide how much to eat.',
  ],
  30: [
    'Encourage free play so your child can follow their interests and try new things.',
    'Praise wanted behaviors more than you react to unwanted ones.',
    'Offer simple, healthy food choices, limited to two or three options.',
    'Ask simple who, what, and where questions about books and stories.',
    'Let your child draw with crayons, chalk, or shaving cream.',
    'Eat family meals together and keep screens off during meals.',
  ],
  36: [
    'Ask guiding questions to help your child work out problems, then help them try solutions.',
    'Help your child name feelings and calm down with deep breaths or a quiet, safe spot.',
    'Set a few simple rules, show what to do after a broken rule, and praise when rules are followed.',
    'Read together and ask what is happening in the pictures and what might come next.',
    'Play counting games using stairs, body parts, and everyday objects.',
    'Give instructions with two or three steps, like "Get your shoes and your coat."',
  ],
};

export const CDC_MILESTONE_PAGE_URLS: Record<number, string> = {
  2: 'https://www.cdc.gov/act-early/milestones/2-months.html',
  4: 'https://www.cdc.gov/act-early/milestones/4-months.html',
  6: 'https://www.cdc.gov/act-early/milestones/6-months.html',
  9: 'https://www.cdc.gov/act-early/milestones/9-months.html',
  12: 'https://www.cdc.gov/act-early/milestones/1-year.html',
  15: 'https://www.cdc.gov/act-early/milestones/15-months.html',
  18: 'https://www.cdc.gov/act-early/milestones/18-months.html',
  24: 'https://www.cdc.gov/act-early/milestones/2-years.html',
  30: 'https://www.cdc.gov/act-early/milestones/30-months.html',
  36: 'https://www.cdc.gov/act-early/milestones/3-years.html',
};

/**
 * Older checklist items that the CDC 2022 update removed or moved to a later age.
 * Kept so that a tick saved under one of these ids still shows with its name.
 */
export const LEGACY_MILESTONES: MilestoneItem[] = [
  { id: 'm4_cog_1', category: 'cognitive', ageMonthBracket: 4, title: 'Reaches for toy with one or both hands', description: 'Reaches for toy with one or both hands.' },
  { id: 'm24_cog_1', category: 'cognitive', ageMonthBracket: 24, title: 'Stacks 4 or more small blocks', description: 'Stacks 4 or more small blocks.' },
  { id: 'm36_mov_1', category: 'movement', ageMonthBracket: 36, title: 'Pedals a tricycle', description: 'Pedals a tricycle.' },
  { id: 'm36_mov_2', category: 'movement', ageMonthBracket: 36, title: 'Walks up stairs one foot per step', description: 'Walks up stairs one foot per step.' },
];

/** Source for the checklists and activity tips. */
export const CDC_MILESTONES_SOURCE = {
  name: 'CDC "Learn the Signs. Act Early." milestone checklists (2022 update)',
  url: 'https://www.cdc.gov/act-early/milestones/index.html',
};

export const CATEGORY_METADATA: Record<
  MilestoneCategory,
  { label: string; description: string; color: string; bgLight: string; icon: string }
> = {
  movement: {
    label: 'Movement & Physical',
    description: 'Gross and fine motor coordination, balance, and physical agility',
    color: 'text-amber-800',
    bgLight: 'bg-amber-50',
    icon: 'Footprints',
  },
  language: {
    label: 'Language & Communication',
    description: 'Vocalizations, words, gestures, and conversational comprehension',
    color: 'text-sky-800',
    bgLight: 'bg-sky-50',
    icon: 'MessageCircle',
  },
  cognitive: {
    label: 'Cognitive & Learning',
    description: 'Curiosity, spatial reasoning, problem-solving, and pretend play',
    color: 'text-emerald-800',
    bgLight: 'bg-emerald-50',
    icon: 'Brain',
  },
  social: {
    label: 'Social & Emotional',
    description: 'Caregiver bonding, stranger awareness, empathy, and peer play',
    color: 'text-rose-800',
    bgLight: 'bg-rose-50',
    icon: 'Heart',
  },
};

export interface BracketRecommendationItem {
  title: string;
  desc: string;
  emoji: string;
  tag: string;
}

export interface BracketRecommendations {
  nutrition: BracketRecommendationItem;
  sleep: BracketRecommendationItem;
  playAndMovement: BracketRecommendationItem;
  pediatricSafety: BracketRecommendationItem;
}

export function getAgeBracketRecommendations(months: number): BracketRecommendations {
  if (months <= 2) {
    return {
      nutrition: {
        title: 'Exclusive Milk Feedings',
        desc: 'Offer breastmilk or formula on demand (8–12 times/day). No water or juices needed.',
        emoji: '🍼',
        tag: 'Feeding',
      },
      sleep: {
        title: '60–90 Minute Awake Windows',
        desc: 'Place baby on back on a firm, flat mattress with no loose blankets or pillows.',
        emoji: '😴',
        tag: 'Safe Sleep',
      },
      playAndMovement: {
        title: 'High-Contrast Tummy Time',
        desc: '3–5 minutes of tummy time, 2–3 times daily; show black-and-white visual cards.',
        emoji: '🧸',
        tag: 'Development',
      },
      pediatricSafety: {
        title: '2-Month Well-Child Visit',
        desc: 'Schedule checkup and standard infant vaccines (DTaP, Hib, IPV, PCV, Rotavirus).',
        emoji: '🩺',
        tag: 'Clinical Care',
      },
    };
  }

  if (months <= 4) {
    return {
      nutrition: {
        title: 'Demand Feeding & Growth Spurts',
        desc: 'Watch for hunger cues; maintain exclusive milk feeding while head control steadies.',
        emoji: '🍼',
        tag: 'Feeding',
      },
      sleep: {
        title: '1.5–2 Hour Awake Windows',
        desc: '3–4 daytime naps. Begin establishing a gentle, predictable 4-step bedtime routine.',
        emoji: '🌙',
        tag: 'Sleep Rhythm',
      },
      playAndMovement: {
        title: 'Reaching & Grasping Play',
        desc: 'Hold soft rattles within reach; encourage rolling tummy-to-back on a play mat.',
        emoji: '🪇',
        tag: 'Motor Skills',
      },
      pediatricSafety: {
        title: '4-Month Vaccine Check',
        desc: 'Second round of infant immunizations. Monitor temperature and soothing.',
        emoji: '🩺',
        tag: 'Clinical Care',
      },
    };
  }

  if (months <= 6) {
    return {
      nutrition: {
        title: 'Introduction of Purees & Allergens',
        desc: 'Introduce single-ingredient purees (sweet potato, avocado) & early peanut/egg.',
        emoji: '🥑',
        tag: 'Solids Prep',
      },
      sleep: {
        title: '2–2.5 Hour Awake Windows',
        desc: 'Transitioning toward 3 naps (total 12–14h sleep). Day/night circadian rhythm set.',
        emoji: '😴',
        tag: 'Sleep Rhythm',
      },
      playAndMovement: {
        title: 'Supported Sitting & Passing Toys',
        desc: 'Practice sitting with cushion support; encourage transferring objects hand-to-hand.',
        emoji: '🧸',
        tag: 'Coordination',
      },
      pediatricSafety: {
        title: '6-Month Developmental Review',
        desc: 'Pediatric checkup, introduction of open cup water sips, lower crib mattress.',
        emoji: '🩺',
        tag: 'Safety Check',
      },
    };
  }

  if (months <= 9) {
    return {
      nutrition: {
        title: 'Finger Foods & Pincer Snacks',
        desc: 'Offer soft table finger foods (steamed carrot, banana, shredded egg) for pincer practice.',
        emoji: '🥕',
        tag: 'Self-Feeding',
      },
      sleep: {
        title: '2.75–3.25 Hour Awake Windows',
        desc: 'Consolidating into 2 daytime naps. Separation awareness may cause mild sleep resist.',
        emoji: '🌙',
        tag: 'Sleep Schedule',
      },
      playAndMovement: {
        title: 'Floor Exploration & Peek-a-Boo',
        desc: 'Create open floor space for crawling and pulling up; play peek-a-boo for object permanence.',
        emoji: '🧩',
        tag: 'Cognitive Play',
      },
      pediatricSafety: {
        title: 'Full Babyproofing & 9M Check',
        desc: 'Anchor furniture to walls, install baby gates, cover outlets, test for anemia if advised.',
        emoji: '🛡️',
        tag: 'Babyproofing',
      },
    };
  }

  if (months <= 12) {
    return {
      nutrition: {
        title: 'Transition to Family Table Foods',
        desc: 'Transition to whole cow’s milk or fortified plant alternative; 3 meals + 2 healthy snacks.',
        emoji: '🥣',
        tag: 'Nutrition',
      },
      sleep: {
        title: '3–4 Hour Awake Windows',
        desc: 'Usually 1–2 naps (11–13 total hours). Consistent bedtime reading and calm music.',
        emoji: '😴',
        tag: 'Sleep Schedule',
      },
      playAndMovement: {
        title: 'Cruising & Push-Toy Walking',
        desc: 'Encourage independent standing and cruising; point and name animals in board books.',
        emoji: '🚶',
        tag: 'First Steps',
      },
      pediatricSafety: {
        title: '1-Year Milestone & First Dentist',
        desc: 'Schedule 1-year well-visit (MMR, Varicella, HepA) and first infant pediatric dental exam.',
        emoji: '🩺',
        tag: 'Milestone Visit',
      },
    };
  }

  // 15 - 36 months
  return {
    nutrition: {
      title: 'Toddler Independence & Utensils',
      desc: 'Offer a variety of colorful foods with toddler forks & spoons; self-regulate portions.',
      emoji: '🥗',
      tag: 'Nutrition',
    },
    sleep: {
      title: 'Single Afternoon Nap (1.5–2h)',
      desc: '10–12 hours overnight sleep. Maintain strict bedtime boundaries with cozy wind-down.',
      emoji: '🌙',
      tag: 'Toddler Sleep',
    },
    playAndMovement: {
      title: 'Pretend Play & Vocabulary Burst',
      desc: 'Engage in pretend cooking or animal care; ask open-ended questions to expand vocabulary.',
      emoji: '🎨',
      tag: 'Language & Play',
    },
    pediatricSafety: {
      title: 'Toddler Screening & Social Play',
      desc: 'Screening for speech development, autism markers (M-CHAT), and water/traffic safety.',
      emoji: '🩺',
      tag: 'Pediatric Care',
    },
  };
}

