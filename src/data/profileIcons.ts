/**
 * Preset profile icons for child / pregnancy profiles.
 *
 * The choice is stored in the existing `ChildProfile.avatarIcon` field (part of the
 * profile payload, so no schema change). Stored values are preset ids such as
 * `cn-zodiac:dragon`. Any other value (including the legacy 'Baby' / 'HeartPulse'
 * defaults, or 'auto') means "automatic": the Chinese zodiac animal of the birth
 * date, or of the due date for a pregnancy profile.
 *
 * Icons are standard Unicode emoji, so there is no third-party artwork.
 */

export interface ProfileIconPreset {
  id: string;
  emoji: string;
  label: string;
  /** Short extra line, e.g. the date range of a Western sign. */
  hint?: string;
}

export interface ProfileIconSet {
  id: string;
  title: string;
  icons: ProfileIconPreset[];
}

export const AUTO_PROFILE_ICON = 'auto';

/** Chinese zodiac, in cycle order starting with the Rat (1900, 1912, ... 2020 were Rat years). */
const CHINESE_ZODIAC: ProfileIconPreset[] = [
  { id: 'cn-zodiac:rat', emoji: '🐭', label: 'Rat' },
  { id: 'cn-zodiac:ox', emoji: '🐮', label: 'Ox' },
  { id: 'cn-zodiac:tiger', emoji: '🐯', label: 'Tiger' },
  { id: 'cn-zodiac:rabbit', emoji: '🐰', label: 'Rabbit' },
  { id: 'cn-zodiac:dragon', emoji: '🐲', label: 'Dragon' },
  { id: 'cn-zodiac:snake', emoji: '🐍', label: 'Snake' },
  { id: 'cn-zodiac:horse', emoji: '🐴', label: 'Horse' },
  { id: 'cn-zodiac:goat', emoji: '🐑', label: 'Goat' },
  { id: 'cn-zodiac:monkey', emoji: '🐵', label: 'Monkey' },
  { id: 'cn-zodiac:rooster', emoji: '🐔', label: 'Rooster' },
  { id: 'cn-zodiac:dog', emoji: '🐶', label: 'Dog' },
  { id: 'cn-zodiac:pig', emoji: '🐷', label: 'Pig' },
];

const WESTERN_SIGNS: ProfileIconPreset[] = [
  { id: 'west-sign:aries', emoji: '♈', label: 'Aries', hint: 'Mar 21 – Apr 19' },
  { id: 'west-sign:taurus', emoji: '♉', label: 'Taurus', hint: 'Apr 20 – May 20' },
  { id: 'west-sign:gemini', emoji: '♊', label: 'Gemini', hint: 'May 21 – Jun 20' },
  { id: 'west-sign:cancer', emoji: '♋', label: 'Cancer', hint: 'Jun 21 – Jul 22' },
  { id: 'west-sign:leo', emoji: '♌', label: 'Leo', hint: 'Jul 23 – Aug 22' },
  { id: 'west-sign:virgo', emoji: '♍', label: 'Virgo', hint: 'Aug 23 – Sep 22' },
  { id: 'west-sign:libra', emoji: '♎', label: 'Libra', hint: 'Sep 23 – Oct 22' },
  { id: 'west-sign:scorpio', emoji: '♏', label: 'Scorpio', hint: 'Oct 23 – Nov 21' },
  { id: 'west-sign:sagittarius', emoji: '♐', label: 'Sagittarius', hint: 'Nov 22 – Dec 21' },
  { id: 'west-sign:capricorn', emoji: '♑', label: 'Capricorn', hint: 'Dec 22 – Jan 19' },
  { id: 'west-sign:aquarius', emoji: '♒', label: 'Aquarius', hint: 'Jan 20 – Feb 18' },
  { id: 'west-sign:pisces', emoji: '♓', label: 'Pisces', hint: 'Feb 19 – Mar 20' },
];

const LITTLE_ONES: ProfileIconPreset[] = [
  { id: 'baby:baby', emoji: '👶', label: 'Baby' },
  { id: 'baby:baby-light', emoji: '👶🏻', label: 'Baby, light skin tone' },
  { id: 'baby:baby-medium-light', emoji: '👶🏼', label: 'Baby, medium-light skin tone' },
  { id: 'baby:baby-medium', emoji: '👶🏽', label: 'Baby, medium skin tone' },
  { id: 'baby:baby-medium-dark', emoji: '👶🏾', label: 'Baby, medium-dark skin tone' },
  { id: 'baby:baby-dark', emoji: '👶🏿', label: 'Baby, dark skin tone' },
  { id: 'baby:child', emoji: '🧒', label: 'Child' },
  { id: 'baby:girl', emoji: '👧', label: 'Girl' },
  { id: 'baby:boy', emoji: '👦', label: 'Boy' },
  { id: 'baby:angel', emoji: '👼', label: 'Baby angel' },
  { id: 'baby:bottle', emoji: '🍼', label: 'Baby bottle' },
  { id: 'baby:footprints', emoji: '👣', label: 'Little footprints' },
];

const SKY_AND_NATURE: ProfileIconPreset[] = [
  { id: 'nature:sun', emoji: '☀️', label: 'Sun' },
  { id: 'nature:moon', emoji: '🌙', label: 'Moon' },
  { id: 'nature:rainbow', emoji: '🌈', label: 'Rainbow' },
  { id: 'nature:cloud', emoji: '☁️', label: 'Cloud' },
  { id: 'nature:sparkles', emoji: '✨', label: 'Sparkles' },
  { id: 'nature:sunflower', emoji: '🌻', label: 'Sunflower' },
  { id: 'nature:tulip', emoji: '🌷', label: 'Tulip' },
  { id: 'nature:clover', emoji: '🍀', label: 'Clover' },
  { id: 'nature:seedling', emoji: '🌱', label: 'Seedling' },
  { id: 'nature:wave', emoji: '🌊', label: 'Wave' },
  { id: 'nature:snowflake', emoji: '❄️', label: 'Snowflake' },
  { id: 'nature:apple', emoji: '🍎', label: 'Apple' },
];

const CUDDLY_FRIENDS: ProfileIconPreset[] = [
  { id: 'friends:teddy', emoji: '🧸', label: 'Teddy' },
  { id: 'friends:chick', emoji: '🐣', label: 'Chick' },
  { id: 'friends:panda', emoji: '🐼', label: 'Panda' },
  { id: 'friends:koala', emoji: '🐨', label: 'Koala' },
  { id: 'friends:fox', emoji: '🦊', label: 'Fox' },
  { id: 'friends:lion', emoji: '🦁', label: 'Lion' },
  { id: 'friends:frog', emoji: '🐸', label: 'Frog' },
  { id: 'friends:whale', emoji: '🐳', label: 'Whale' },
  { id: 'friends:butterfly', emoji: '🦋', label: 'Butterfly' },
  { id: 'friends:unicorn', emoji: '🦄', label: 'Unicorn' },
  { id: 'friends:blossom', emoji: '🌸', label: 'Blossom' },
  { id: 'friends:star', emoji: '⭐', label: 'Star' },
];

export const PROFILE_ICON_SETS: ProfileIconSet[] = [
  { id: 'cn-zodiac', title: 'Chinese zodiac', icons: CHINESE_ZODIAC },
  { id: 'baby', title: 'Little ones', icons: LITTLE_ONES },
  { id: 'west-sign', title: 'Star signs', icons: WESTERN_SIGNS },
  { id: 'friends', title: 'Cuddly friends', icons: CUDDLY_FRIENDS },
  { id: 'nature', title: 'Sky and nature', icons: SKY_AND_NATURE },
];

const PRESETS_BY_ID: Record<string, ProfileIconPreset> = Object.fromEntries(
  PROFILE_ICON_SETS.flatMap((s) => s.icons.map((i) => [i.id, i] as const)),
);

/**
 * Lunar New Year (first day of the Chinese lunar year) as MMDD, for 1950–2100.
 * Generated from the lunar-javascript calendar library.
 */
const LUNAR_NEW_YEAR_FIRST = 1950;
const LUNAR_NEW_YEAR_MMDD: string[] = [
  '0217 0206 0127 0214 0203 0124 0212 0131 0218 0208',
  '0128 0215 0205 0125 0213 0202 0121 0209 0130 0217',
  '0206 0127 0215 0203 0123 0211 0131 0218 0207 0128',
  '0216 0205 0125 0213 0202 0220 0209 0129 0217 0206',
  '0127 0215 0204 0123 0210 0131 0219 0207 0128 0216',
  '0205 0124 0212 0201 0122 0209 0129 0218 0207 0126',
  '0214 0203 0123 0210 0131 0219 0208 0128 0216 0205',
  '0125 0212 0201 0122 0210 0129 0217 0206 0126 0213',
  '0203 0123 0211 0131 0219 0208 0128 0215 0204 0124',
  '0212 0201 0122 0210 0130 0217 0206 0126 0214 0202',
  '0123 0211 0201 0219 0208 0128 0215 0204 0124 0212',
  '0202 0121 0209 0129 0217 0205 0126 0214 0203 0123',
  '0211 0131 0219 0207 0127 0215 0205 0124 0212 0202',
  '0122 0209 0129 0217 0206 0126 0214 0203 0124 0210',
  '0130 0218 0207 0127 0215 0205 0125 0212 0201 0121',
  '0209',
]
  .join(' ')
  .split(' ');

function parseYmd(dateStr: string | undefined): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr ?? '');
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** The Chinese zodiac animal for a YYYY-MM-DD date, using Lunar New Year as the year boundary. */
export function getChineseZodiacForDate(dateStr: string | undefined): ProfileIconPreset | null {
  const date = parseYmd(dateStr);
  if (!date) return null;
  const idx = date.y - LUNAR_NEW_YEAR_FIRST;
  // Outside the table, fall back to Feb 4 (close to the usual boundary).
  const mmdd = LUNAR_NEW_YEAR_MMDD[idx] ?? '0204';
  const newYearMonth = Number(mmdd.slice(0, 2));
  const newYearDay = Number(mmdd.slice(2));
  const beforeNewYear = date.m < newYearMonth || (date.m === newYearMonth && date.d < newYearDay);
  const zodiacYear = beforeNewYear ? date.y - 1 : date.y;
  const animal = (((zodiacYear - 1900) % 12) + 12) % 12;
  return CHINESE_ZODIAC[animal];
}

/** Whether the stored avatarIcon is an explicit preset pick (vs automatic). */
export function isPresetProfileIcon(avatarIcon: string | undefined): boolean {
  return !!avatarIcon && avatarIcon in PRESETS_BY_ID;
}

/** The icon to show for a profile: its picked preset, else the zodiac animal of its date. */
export function resolveProfileIcon(profile: {
  avatarIcon?: string;
  dateOfEvent?: string;
}): ProfileIconPreset | null {
  if (profile.avatarIcon && PRESETS_BY_ID[profile.avatarIcon]) return PRESETS_BY_ID[profile.avatarIcon];
  return getChineseZodiacForDate(profile.dateOfEvent);
}
