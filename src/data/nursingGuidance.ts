/**
 * Short health notes shown on the Nursing tab. Every line comes from a public guideline and
 * names its source, so the app can show where it comes from. When a guideline changes,
 * update the text and the source together.
 */
export interface NursingGuidanceSource {
  label: string;
  url: string;
}

export const NURSING_SOURCES = {
  cdcHowOften: {
    label: 'CDC, How Much and How Often to Breastfeed',
    url: 'https://www.cdc.gov/infant-toddler-nutrition/breastfeeding/how-much-and-how-often.html',
  },
  nhsMastitis: {
    label: 'NHS, Mastitis',
    url: 'https://www.nhs.uk/conditions/mastitis/',
  },
  nhsHowToStop: {
    label: 'NHS, How to stop breastfeeding',
    url: 'https://www.nhs.uk/baby/breastfeeding-and-bottle-feeding/breastfeeding/how-to-stop/',
  },
  healthHubStorage: {
    label: 'HealthHub Singapore, breast milk storage times',
    url: 'https://healthhub.sg/live-healthy/how-do-you-breastfeed-at-work',
  },
  cdcStorage: {
    label: 'CDC, Breast Milk Storage and Preparation',
    url: 'https://www.cdc.gov/breastfeeding/breast-milk-preparation-and-storage/handling-breastmilk.html',
  },
} satisfies Record<string, NursingGuidanceSource>;

export const NURSING_GUIDANCE = {
  clusterFeeding: {
    text: 'Some babies feed as often as every hour at times. This is often called cluster feeding.',
    source: NURSING_SOURCES.cdcHowOften,
  },
  comfort: {
    text: 'A swollen, hot or painful area, a hard lump or a burning pain can be mastitis. See a doctor if it does not start to get better 12 to 24 hours after treating it at home.',
    source: NURSING_SOURCES.nhsMastitis,
  },
  weaning: {
    text: 'Drop one feed, then wait until you and your baby are settled before dropping another. Stopping gradually helps prevent engorged breasts and mastitis.',
    source: NURSING_SOURCES.nhsHowToStop,
  },
  warmRoom: {
    text: 'The 4-hour guide is for a room at 25°C or cooler. The guidelines give no time for a warmer room, so chill the milk as soon as you can.',
    source: NURSING_SOURCES.healthHubStorage,
  },
} as const;

/**
 * Storage times published by HealthHub Singapore (hours). Ranges use the upper end as the
 * limit and the lower end as the "use soon" point (for example frozen 3 to 6 months).
 * HealthHub gives no time for milk thawed at room temperature, so that rule is left as it is.
 */
export const SG_HEALTHHUB_FRESHNESS_RULES = {
  room: { maxHours: 4, warnHours: 1 },
  fridge: { maxHours: 48, warnHours: 12 },
  thawedInFridge: { maxHours: 24, warnHours: 6 },
  freezer: { maxHours: 4380, warnHours: 2190 },
  'deep-freezer': { maxHours: 8760, warnHours: 4380 },
} as const;
