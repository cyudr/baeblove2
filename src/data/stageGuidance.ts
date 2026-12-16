/**
 * Age-based care guidance for the Stages tab ("This stage").
 *
 * Every line here comes from a public guideline by the AAP, CDC or WHO and lists the
 * source it came from, so the app can show where each part comes from.
 * When a guideline changes, update the text and the source together.
 * Vaccines are deliberately not listed one by one: schedules change, so the app sends
 * parents to their pediatrician and the official schedule instead.
 */

import {
  SG_BOOKLET_SOURCE,
  SG_USEFUL_NUMBERS,
  nextSgTouchpoint,
  sgHabitsFor,
  sgSafetyFor,
  sgTeethFor,
} from './sgChildHealthBooklet';
import { AGE_BRACKETS, CDC_ACTIVITY_TIPS, CDC_MILESTONE_PAGE_URLS } from './milestonesData';

export type GuidanceSourceId =
  | 'aap-wellchild'
  | 'cdc-screening'
  | 'cdc-find-ei'
  | 'aap-safe-sleep'
  | 'aap-sleep-hours'
  | 'who-breastfeeding'
  | 'cdc-vitamin-d'
  | 'cdc-foods-limit'
  | 'aap-car-seats'
  | 'aap-media'
  | 'hpb-booklet';

export interface GuidanceSource {
  org: 'AAP' | 'CDC' | 'WHO' | 'HPB';
  title: string;
  url: string;
}

export const GUIDANCE_SOURCES: Record<GuidanceSourceId, GuidanceSource> = {
  'aap-wellchild': {
    org: 'AAP',
    title: 'Well-child care: a check-up for success',
    url: 'https://www.healthychildren.org/English/family-life/health-management/pediatric-medical-home/Pages/Well-Child-Care-A-Check-Up-for-Success.aspx',
  },
  'cdc-screening': {
    org: 'CDC',
    title: 'Developmental monitoring and screening',
    url: 'https://www.cdc.gov/act-early/about/developmental-monitoring-and-screening.html',
  },
  'cdc-find-ei': {
    org: 'CDC',
    title: 'Find early intervention services',
    url: 'https://www.cdc.gov/FindEI',
  },
  'aap-safe-sleep': {
    org: 'AAP',
    title: 'How to keep your sleeping baby safe',
    url: 'https://www.healthychildren.org/English/ages-stages/baby/sleep/Pages/a-parents-guide-to-safe-sleep.aspx',
  },
  'aap-sleep-hours': {
    org: 'AAP',
    title: 'How many hours of sleep does your child need?',
    url: 'https://www.healthychildren.org/English/healthy-living/sleep/Pages/healthy-sleep-habits-how-many-hours-does-your-child-need.aspx',
  },
  'who-breastfeeding': {
    org: 'WHO',
    title: 'Breastfeeding',
    url: 'https://www.who.int/health-topics/breastfeeding',
  },
  'cdc-vitamin-d': {
    org: 'CDC',
    title: 'Vitamin D for infants and toddlers',
    url: 'https://www.cdc.gov/infant-toddler-nutrition/vitamins-minerals/vitamin-d.html',
  },
  'cdc-foods-limit': {
    org: 'CDC',
    title: 'Foods and drinks to avoid or limit',
    url: 'https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/foods-and-drinks-to-avoid-or-limit.html',
  },
  'aap-car-seats': {
    org: 'AAP',
    title: 'Car seats: information for families',
    url: 'https://www.healthychildren.org/English/safety-prevention/on-the-go/Pages/Car-Safety-Seats-Information-for-Families.aspx',
  },
  'hpb-booklet': {
    org: 'HPB',
    title: SG_BOOKLET_SOURCE.title,
    url: SG_BOOKLET_SOURCE.url,
  },
  'aap-media': {
    org: 'AAP',
    title: 'Why to avoid TV for infants and toddlers',
    url: 'https://www.healthychildren.org/English/family-life/Media/Pages/Why-to-Avoid-TV-Before-Age-2.aspx',
  },
};

export type GuidanceTopicId =
  | 'checkup'
  | 'sleep'
  | 'feeding'
  | 'play'
  | 'safety'
  | 'sg-checkup'
  | 'sg-habits'
  | 'sg-safety'
  | 'sg-teeth';

export interface GuidanceTopic {
  id: GuidanceTopicId;
  tag: string;
  title: string;
  points: string[];
  sources: GuidanceSourceId[];
  /** Extra source links that are not in GUIDANCE_SOURCES (for example a CDC milestone page). */
  links?: Array<{ label: string; url: string }>;
}

const DAYS_PER_MONTH = 30.4375;

interface WellChildVisit {
  /** Age of the visit in days. */
  day: number;
  label: string;
  /** Screenings the AAP recommends at this visit, besides growth and a physical exam. */
  screenings: string[];
}

const months = (m: number) => Math.round(m * DAYS_PER_MONTH);

/** AAP well-child visit schedule, with the screenings tied to specific visits. */
export const WELL_CHILD_VISITS: WellChildVisit[] = [
  { day: 4, label: 'First checkup (3 to 5 days old)', screenings: [] },
  { day: months(1), label: '1-month checkup', screenings: ['Screening of the birth parent for postpartum depression'] },
  { day: months(2), label: '2-month checkup', screenings: ['Screening of the birth parent for postpartum depression'] },
  { day: months(4), label: '4-month checkup', screenings: ['Screening of the birth parent for postpartum depression'] },
  { day: months(6), label: '6-month checkup', screenings: ['Screening of the birth parent for postpartum depression'] },
  { day: months(9), label: '9-month checkup', screenings: ['General developmental screening'] },
  { day: months(12), label: '12-month checkup', screenings: [] },
  { day: months(15), label: '15-month checkup', screenings: [] },
  { day: months(18), label: '18-month checkup', screenings: ['General developmental screening', 'Autism screening'] },
  { day: months(24), label: '2-year checkup', screenings: ['Autism screening'] },
  { day: months(30), label: '30-month checkup', screenings: ['General developmental screening'] },
  { day: months(36), label: '3-year checkup', screenings: [] },
];

/** The visit at or after this age; a visit up to 14 days past still counts as current. */
export function nextWellChildVisit(ageDays: number): WellChildVisit | null {
  return WELL_CHILD_VISITS.find((v) => v.day >= ageDays - 14) ?? null;
}

/** "due about now", "in about 3 weeks", "in about 2 months": one wording on Overview and Stages. */
export function whenText(daysAway: number): string {
  if (daysAway <= 7) return 'due about now';
  const weeks = Math.round(daysAway / 7);
  if (weeks < 9) return `in about ${weeks} week${weeks === 1 ? '' : 's'}`;
  return `in about ${Math.round(daysAway / DAYS_PER_MONTH)} months`;
}

function checkupTopic(ageDays: number): GuidanceTopic {
  const visit = nextWellChildVisit(ageDays);
  if (!visit) {
    return {
      id: 'checkup',
      tag: 'Checkups',
      title: 'A checkup every year from age 3',
      points: [
        'The AAP recommends a well-child visit every year from age 3, to check growth and development.',
        'Ask your pediatrician which vaccines are due.',
      ],
      sources: ['aap-wellchild'],
    };
  }
  const points = [
    'Your pediatrician checks growth (weight, length and head size), does a physical exam and asks about development.',
    ...visit.screenings.map((s) => `Recommended at this visit: ${s.toLowerCase()}.`),
    'Ask which vaccines are due at this visit.',
    'Bring your questions. Noting what your baby can do (the milestone checklist) helps the conversation.',
  ];
  const sources: GuidanceSourceId[] = ['aap-wellchild'];
  if (visit.screenings.length > 0) sources.push('cdc-screening');
  return {
    id: 'checkup',
    tag: 'Next checkup',
    title: `${visit.label}, ${whenText(visit.day - ageDays)}`,
    points,
    sources,
  };
}

function sleepTopic(ageDays: number): GuidanceTopic {
  const m = ageDays / DAYS_PER_MONTH;
  const safeSleep = [
    'Place your baby on their back for every sleep, naps included.',
    'Use a firm, flat surface (crib or bassinet) with only a fitted sheet: no pillows, bumpers, blankets or soft toys.',
    'Share a room, not a bed, ideally for at least the first 6 months.',
    'Dress your baby in no more than one layer more than you wear, and no hat indoors.',
    'A pacifier at naps and bedtime is fine once breastfeeding is going well.',
  ];
  if (m < 12) {
    const hours =
      m < 4
        ? 'Newborns sleep in short stretches around the clock. Before 4 months there is no set target, because normal sleep varies so much.'
        : 'From 4 to 12 months, babies need 12 to 16 hours of sleep in 24 hours, naps included.';
    const swaddle =
      m < 6 ? ['If you swaddle, stop as soon as your baby shows signs of trying to roll over.'] : [];
    return {
      id: 'sleep',
      tag: 'Sleep',
      title: m < 4 ? 'Safe sleep, every sleep' : '12 to 16 hours a day, safely',
      points: [hours, ...safeSleep, ...swaddle],
      sources: ['aap-safe-sleep', 'aap-sleep-hours'],
    };
  }
  const toddler = m < 24;
  return {
    id: 'sleep',
    tag: 'Sleep',
    title: toddler ? '11 to 14 hours a day' : '10 to 13 hours a day',
    points: [
      toddler
        ? 'From 1 to 2 years, children need 11 to 14 hours of sleep in 24 hours, naps included.'
        : 'From 3 to 5 years, children need 10 to 13 hours of sleep in 24 hours, naps included. Between 2 and 3, aim for 11 to 14.',
      'A regular bedtime and a calm routine help children get the sleep they need.',
    ],
    sources: ['aap-sleep-hours'],
  };
}

function feedingTopic(ageDays: number): GuidanceTopic {
  const m = ageDays / DAYS_PER_MONTH;
  if (m < 6) {
    return {
      id: 'feeding',
      tag: 'Feeding',
      title: 'Only breast milk or formula for now',
      points: [
        'The WHO recommends breast milk only for the first 6 months, starting within the first hour after birth.',
        'No water, juice or other foods yet.',
        'Breastfed and partly breastfed babies need 400 IU of vitamin D a day from shortly after birth. Babies drinking at least 32 oz (about 950 ml) of formula a day get enough from formula.',
      ],
      sources: ['who-breastfeeding', 'cdc-vitamin-d', 'cdc-foods-limit'],
    };
  }
  if (m < 12) {
    return {
      id: 'feeding',
      tag: 'Feeding',
      title: 'Starting solid foods, milk still first',
      points: [
        'Start solid foods at about 6 months and keep breastfeeding; the WHO recommends breastfeeding up to 2 years or beyond.',
        'Before 12 months, avoid honey (risk of botulism), cow\'s milk as a drink, and juice.',
        'No added sugar, salty foods, or unpasteurized milk, cheese or juice.',
        'Breastfed and partly breastfed babies still need 400 IU of vitamin D a day.',
      ],
      sources: ['who-breastfeeding', 'cdc-foods-limit', 'cdc-vitamin-d'],
    };
  }
  if (m < 24) {
    return {
      id: 'feeding',
      tag: 'Feeding',
      title: 'Family foods, no added sugar',
      points: [
        'Under age 2, avoid added sugars, sugar-sweetened drinks (including flavored milk and juice drinks) and caffeine.',
        'Juice is not needed. If you offer it, give no more than 4 oz (about 120 ml) of 100% juice a day.',
        'Limit salty foods, and avoid high-mercury fish such as shark, swordfish and king mackerel.',
        'The WHO recommends continuing breastfeeding up to 2 years or beyond, alongside family foods.',
      ],
      sources: ['cdc-foods-limit', 'who-breastfeeding'],
    };
  }
  return {
    id: 'feeding',
    tag: 'Feeding',
    title: 'Healthy family meals',
    points: [
      'Keep 100% juice to no more than 4 oz (about 120 ml) a day up to age 3.',
      'Limit salty foods and sugary drinks, and avoid high-mercury fish such as shark, swordfish and king mackerel.',
    ],
    sources: ['cdc-foods-limit'],
  };
}

function safetyTopic(ageDays: number): GuidanceTopic {
  const m = ageDays / DAYS_PER_MONTH;
  const points = [
    'Keep your child rear-facing in the car as long as possible, up to the seat\'s height or weight limit. Most convertible seats allow rear-facing to age 2 or beyond.',
    'Never put a rear-facing seat in front of an active airbag.',
  ];
  const sources: GuidanceSourceId[] = ['aap-car-seats'];
  if (m < 12) {
    points.push('Give your baby supervised tummy time every day while awake.');
    sources.push('aap-safe-sleep');
  }
  points.push(
    m < 18
      ? 'Avoid screens before 18 months, except video chats with family.'
      : 'Keep screen time to about 1 hour a day of good-quality programs, and watch together so your child learns more.',
  );
  sources.push('aap-media');
  return {
    id: 'safety',
    tag: 'Safety & screens',
    title: m < 18 ? 'Rear-facing seat, no screens yet' : 'Rear-facing seat, 1 hour of screens',
    points,
    sources,
  };
}

/** Sourced checkup, sleep, feeding and safety guidance for a baby of this age (days since birth). */
export function getStageGuidance(ageDays: number): GuidanceTopic[] {
  const day = Math.max(0, ageDays);
  return [checkupTopic(day), sleepTopic(day), feedingTopic(day), safetyTopic(day)];
}

/**
 * The same kinds of guidance from Singapore's Child Health Booklet (HPB): the next developmental
 * screening touchpoint, the Childhood Health Behaviours Checklist, the child safety checklist and
 * oral health. Content and its page references live in sgChildHealthBooklet.ts.
 */
export function getSingaporeGuidance(ageDays: number): GuidanceTopic[] {
  const day = Math.max(0, ageDays);
  const m = day / DAYS_PER_MONTH;
  const topics: GuidanceTopic[] = [];

  const tp = nextSgTouchpoint(day);
  if (tp) {
    const daysAway = Math.round(tp.months * DAYS_PER_MONTH) - day;
    topics.push({
      id: 'sg-checkup',
      tag: 'Developmental screening',
      title: `${tp.label}, ${whenText(daysAway)}`,
      points: [
        ...tp.checks.map((c) => `${c}.`),
        ...(tp.parentQuestions.length > 0
          ? [`Before the visit, answer: ${tp.parentQuestions.join(' ')} If any answer is no, tell your doctor.`]
          : []),
        'Bring the Child Health Booklet to every visit. The doctor confirms which vaccinations are due from the national schedule in the booklet.',
      ],
      sources: ['hpb-booklet'],
    });
  } else {
    topics.push({
      id: 'sg-checkup',
      tag: 'School health',
      title: 'Yearly school health checks',
      points: [
        "The School Health Service visits schools every year for health checks and vaccinations. Hand in your child's Health Booklet and immunisation records before the screening.",
      ],
      sources: ['hpb-booklet'],
    });
  }

  const habits = sgHabitsFor(m);
  topics.push({
    id: 'sg-habits',
    tag: `Healthy habits (${habits.label})`,
    title: habits.title,
    points: habits.points,
    sources: ['hpb-booklet'],
  });

  const safety = sgSafetyFor(m);
  topics.push({
    id: 'sg-safety',
    tag: `Safety checklist (${safety.label})`,
    title: m < 6 ? 'Back to sleep, in a cot, never alone' : m < 24 ? 'Choking, windows and water' : 'Kitchen, chemicals, roads and water',
    points: [...safety.points, `Useful numbers: ${SG_USEFUL_NUMBERS}`],
    sources: ['hpb-booklet'],
  });

  const teeth = sgTeethFor(m);
  topics.push({ id: 'sg-teeth', tag: 'Teeth', title: teeth.title, points: teeth.points, sources: ['hpb-booklet'] });

  return topics;
}

/**
 * One merged list for the Stages "This week" card: Feeding, Sleep, Play, Safety, Healthy habits,
 * Teeth and one Checkup row. Each checkup is listed once: the Singapore touchpoint leads, and the
 * AAP visit is a note under it.
 */
export function getThisWeekGuidance(ageDays: number): GuidanceTopic[] {
  const day = Math.max(0, ageDays);
  const m = day / DAYS_PER_MONTH;
  const sg = getSingaporeGuidance(day);
  const sgTopic = (id: GuidanceTopicId) => sg.find((t) => t.id === id);

  const topics: GuidanceTopic[] = [feedingTopic(day), sleepTopic(day)];

  // Play: the CDC's activity tips for the nearest milestone checklist age.
  const bracket = AGE_BRACKETS.reduce((best, b) => (Math.abs(b.months - m) < Math.abs(best.months - m) ? b : best), AGE_BRACKETS[0]);
  const tips = CDC_ACTIVITY_TIPS[bracket.months] ?? [];
  if (tips.length > 0) {
    const url = CDC_MILESTONE_PAGE_URLS[bracket.months];
    topics.push({
      id: 'play',
      tag: 'Play',
      title: `Things to do together (${bracket.label.toLowerCase()} checklist)`,
      points: tips,
      sources: [],
      links: url ? [{ label: `CDC: ${bracket.label} milestones`, url }] : [],
    });
  }

  // Safety: AAP car seat, tummy time and screens, then Singapore's home safety checklist.
  const safety = safetyTopic(day);
  const sgSafety = sgTopic('sg-safety');
  topics.push({
    ...safety,
    tag: 'Safety and screens',
    points: [...safety.points, ...(sgSafety ? sgSafety.points : [])],
    sources: [...safety.sources, ...(sgSafety ? sgSafety.sources : [])],
  });

  const habits = sgTopic('sg-habits');
  if (habits) topics.push(habits);
  const teeth = sgTopic('sg-teeth');
  if (teeth) topics.push(teeth);

  // Checkup, once: Singapore first, the AAP visit as a note.
  const sgCheckup = sgTopic('sg-checkup');
  const visit = nextWellChildVisit(day);
  const aapNote = visit
    ? `For comparison, the American Academy of Pediatrics schedule has a ${visit.label.toLowerCase()} ${whenText(visit.day - day)}${
        visit.screenings.length > 0 ? `, with ${visit.screenings.join(' and ').toLowerCase()}` : ''
      }.`
    : 'For comparison, the American Academy of Pediatrics recommends a checkup every year from age 3.';
  if (sgCheckup) {
    topics.push({
      ...sgCheckup,
      id: 'checkup',
      tag: sgCheckup.id === 'sg-checkup' && nextSgTouchpoint(day) ? 'Next checkup (Singapore)' : sgCheckup.tag,
      points: [...sgCheckup.points, aapNote],
      sources: ['hpb-booklet', 'aap-wellchild'],
    });
  } else {
    topics.push(checkupTopic(day));
  }
  return topics;
}

/** CDC advice for parents who are concerned about their child's development. */
export const ACT_EARLY_POINTS: string[] = [
  'Talk with your pediatrician if your child is not meeting the milestones for their age, loses skills they once had, or you have any other concerns.',
  'Ask for a developmental screening. You do not need to wait: acting early can make a real difference.',
  'You can also contact your local early intervention program yourself, without a doctor\'s referral.',
];
