/**
 * Gemini prompt, response schema and request text for "Optimise History with Gemini"
 * (`OptimizeHistoryModal`). Gemini only proposes edits; the person reviews every change
 * before anything is saved.
 *
 * Priorities, in order: never lose information, never invent a value, then tidy up.
 * Code lists (stool colours, feeding methods, diaper types, caregivers) come from
 * `APP_CONFIG`, so the prompt stays in step with the forms.
 *
 * The person picks which jobs to run (`OPTIMIZE_PRESETS`) and can add their own
 * instructions, which win over the presets but never over the golden rules.
 */
import { APP_CONFIG } from '../appConfig.ts';

const STOOL_CODES = APP_CONFIG.diaper.stoolTypeOptions.map((o) => o.code);
const STOOL_LIST = APP_CONFIG.diaper.stoolTypeOptions
  .map((o) => `"${o.code}" (${APP_CONFIG.diaper.stoolTypeWords[o.code] ?? o.label})`)
  .join(', ');
const METHOD_LIST = APP_CONFIG.feeding.methodOptions.map((o) => `"${o.value}"`).join(', ');
const DIAPER_LIST = APP_CONFIG.diaper.presets.map((p) => `"${p}"`).join(', ');
const CAREGIVERS = APP_CONFIG.ui.caregiverPresets;

/** Columns a "needs input" row can point at, with the label shown in the app. */
export const NEEDS_INPUT_FIELD_LABELS = {
  time: 'Time',
  feeding_method: 'Feeding method',
  milk_mL: 'Milk amount',
  feed_duration_min: 'Feed length',
  diaper: 'Diaper type',
  stool: 'Stool colour',
  name: 'Caregiver',
  measurement: 'Weight, length or temperature',
} as const;
export type NeedsInputField = keyof typeof NEEDS_INPUT_FIELD_LABELS;
const NEEDS_INPUT_FIELDS = Object.keys(NEEDS_INPUT_FIELD_LABELS) as NeedsInputField[];

export type OptimizePresetId = 'notes' | 'tidy' | 'missing';

/** Jobs the person can switch on and off in the Optimise History pop-up. */
export const OPTIMIZE_PRESETS: ReadonlyArray<{ id: OptimizePresetId; label: string; hint: string }> = [
  { id: 'notes', label: 'Move notes into fields', hint: 'Amounts, times and colours typed in notes go into their own fields.' },
  { id: 'tidy', label: 'Fix units and spelling', hint: 'Grams to kg, Fahrenheit to °C, diaper casing, caregiver name spellings.' },
  { id: 'missing', label: 'Find missing details', hint: 'Lists records with an empty field you should fill in yourself.' },
];
export const DEFAULT_OPTIMIZE_PRESETS: OptimizePresetId[] = ['notes', 'tidy', 'missing'];
/** Longest custom instruction sent to Gemini. */
export const OPTIMIZE_CUSTOM_MAX_CHARS = 600;

export const OPTIMIZE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: {
      type: 'STRING',
      description:
        'One or two plain sentences: what kinds of fixes were found and how many rows. Full words, no praise, no advice.',
    },
    routineEdits: {
      type: 'ARRAY',
      description: 'Only routine rows with at least one real fix. Leave every other row out.',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'INTEGER', description: 'Exact id of the existing routine record.' },
          reason: {
            type: 'STRING',
            description:
              'Shown to the parent. Under 15 words, plain full words, saying what moved where, e.g. "Moved 90 mL breast milk from the note into Breast milk".',
          },
          time: { type: 'STRING', nullable: true, description: '24-hour HH:MM. Keep the existing value unless it was empty.' },
          emb_mL: { type: 'INTEGER', nullable: true, description: 'Expressed breast milk, whole mL.' },
          formula_mL: { type: 'INTEGER', nullable: true, description: 'Formula, whole mL.' },
          feed_duration_min: { type: 'INTEGER', nullable: true, description: 'Feed length, whole minutes.' },
          feeding_method: { type: 'STRING', nullable: true, description: `One of ${METHOD_LIST}, or null.` },
          diaper: { type: 'STRING', nullable: true, description: `One of ${DIAPER_LIST}, or null.` },
          diaper_load: { type: 'INTEGER', nullable: true, description: 'Number of diapers this row stands for (1, 2, 3...), or null.' },
          stool: { type: 'STRING', nullable: true, description: `Stool colour code only: one of ${STOOL_CODES.map((c) => `"${c}"`).join(', ')}, or null.` },
          name: { type: 'STRING', nullable: true, description: 'Caregiver who logged it, or null.' },
          remark: {
            type: 'STRING',
            nullable: true,
            description: 'The note with moved facts taken out and everything else kept word for word; null only if nothing is left.',
          },
        },
        required: ['id', 'reason', 'time', 'emb_mL', 'formula_mL', 'feed_duration_min', 'feeding_method', 'diaper', 'diaper_load', 'stool', 'name', 'remark'],
      },
    },
    growthEdits: {
      type: 'ARRAY',
      description: 'Only growth rows with at least one real fix. Leave every other row out.',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'INTEGER', description: 'Exact id of the existing growth record.' },
          reason: {
            type: 'STRING',
            description: 'Shown to the parent. Under 15 words, plain full words, saying what moved or was converted.',
          },
          time: { type: 'STRING', nullable: true, description: '24-hour HH:MM. Keep the existing value unless it was empty.' },
          daily_weight: { type: 'NUMBER', nullable: true, description: 'Weight in kg, up to 3 decimals.' },
          daily_length: { type: 'NUMBER', nullable: true, description: 'Length in cm, 1 decimal.' },
          temperature: { type: 'NUMBER', nullable: true, description: 'Body temperature in °C, 1 decimal.' },
          name: { type: 'STRING', nullable: true, description: 'Caregiver who logged it, or null.' },
          remark: {
            type: 'STRING',
            nullable: true,
            description: 'The note with moved facts taken out and everything else kept word for word; null only if nothing is left.',
          },
        },
        required: ['id', 'reason', 'time', 'daily_weight', 'daily_length', 'temperature', 'name', 'remark'],
      },
    },
    needsInput: {
      type: 'ARRAY',
      description:
        'Rows the parent should complete by hand: a field that should be filled is empty and nothing in the row says its value. One entry per row. Empty list unless a job asks for it.',
      items: {
        type: 'OBJECT',
        properties: {
          table: { type: 'STRING', enum: ['routine', 'growth'], description: 'Which table the row is in.' },
          id: { type: 'INTEGER', description: 'Exact id of the existing record.' },
          fields: {
            type: 'ARRAY',
            description: 'Every empty column the parent should fill on this row.',
            items: { type: 'STRING', enum: [...NEEDS_INPUT_FIELDS] },
          },
          reason: {
            type: 'STRING',
            description: 'Shown to the parent. Under 15 words, plain full words, e.g. "Bottle feed with no amount".',
          },
        },
        required: ['table', 'id', 'fields', 'reason'],
      },
    },
  },
  required: ['summary', 'routineEdits', 'growthEdits', 'needsInput'],
};

const INTRO = [
  'You tidy a parent\'s baby-care log. Each record has proper columns and a free-text `remark`. Parents often type numbers into the remark instead of the column, or leave a column empty. Do only the JOBS listed below, so charts, totals and feed suggestions count every record.',
  'The parent reviews every edit before it is saved, so propose only edits you are sure of.',
];

const GOLDEN_RULES = [
  'GOLDEN RULES (these win over everything below, the parent\'s own instructions included):',
  '1. Never lose information. Every fact you take out of `remark` must appear in a column of the same row. Anything that has no column (medicine, sleep, mood, spit-up, which breast, food, who else was there) stays in `remark` word for word.',
  '2. Never invent or estimate a value. Only fill a column from something written in the same row.',
  '3. Never overwrite a filled column. If the remark disagrees with a filled column, leave the row alone.',
  '4. Never change `date` or a filled `time`, and never touch another row\'s data.',
  '5. When a note is ambiguous (unknown abbreviation, unclear unit, two possible meanings), skip the row.',
  '6. Return every schema field for each edited row: copy unchanged columns exactly as given, never blank them.',
];

const COLUMN_RULES = [
  'COLUMN RULES (valid values and formats; apply only the parts that belong to a listed job):',
  'Routine records (feeds and diapers):',
  '- time: fill only when empty and the remark states a clock time ("7.30pm" -> "19:30", "0815" -> "08:15").',
  '- emb_mL (expressed breast milk) and formula_mL: whole mL. Read "EBM", "BM", "breast milk", "expressed" as breast milk and "FM", "formula", "F" (next to a number) as formula. A mixed bottle ("60 EBM + 30 FM") fills both. Convert ounces at 1 oz = 29.6 mL, rounded ("3 oz" -> 89). A bare number with "ml" and no milk type: skip unless the row already says which milk it is.',
  '- feed_duration_min: whole minutes. Side times add up ("L10 R15" -> 25) and the side detail stays in the remark.',
  `- feeding_method: one of ${METHOD_LIST}. Use the word written in the remark first ("direct latch", "breastfed" -> "latch"; "syringe" -> "stringe"; "cup" -> "cup"). Only when the remark says nothing: "bottle" if a mL volume is filled and no duration, "latch" if only a duration is filled.`,
  `- diaper: one of ${DIAPER_LIST}. "wet", "pee", "urine" -> "Wet"; "dirty", "poo", "poop", "stool", "BO" -> "Dirty"; "both", "wet and dirty", "pee + poo" -> "Mixed". Fix casing of existing values ("wet" -> "Wet"). If a stool colour is filled and diaper is empty, set "Dirty".`,
  `- stool: colour code only, one of ${STOOL_LIST}. Set it only when a colour is written ("yellow poo" -> "Y", "mustard" -> "Y"). Red, black and pale codes are warning signs, so set them only from an explicit colour word, never from a guess. Move any count ("Y x2", "2x") out of stool into diaper_load.`,
  '- diaper_load: how many diapers the row stands for. Take it from a count ("x2", "2 diapers", "twice"). If diaper or stool is filled and diaper_load is empty, set 1. Leave it null on feed-only rows.',
  `- name (caregiver): the app uses ${CAREGIVERS.map((c) => `"${c}"`).join(' and ')}. Map clear variants of these ("mum", "mom", "mummy", "mommy", "mother" -> "${CAREGIVERS[0] ?? 'Mum'}"; "dad", "daddy", "papa", "father" -> "${CAREGIVERS[1] ?? 'Dad'}"). For other names, only fix casing and spacing to the spelling used most in CAREGIVER NAMES IN USE. Never fill an empty name.`,
  'Growth records (weight, length, temperature):',
  '- time: fill only when empty and the remark states the measurement time.',
  '- daily_weight in kg, up to 3 decimals. Read "4.52kg", "4520g", "4.52" from the remark. A filled weight above 50 is grams: divide by 1000 (4520 -> 4.52). Pounds: 1 lb = 0.4536 kg ("9 lb 15 oz" -> 4.508).',
  '- daily_length in cm, 1 decimal. Inches: 1 in = 2.54 cm.',
  '- temperature in °C, 1 decimal. A filled value between 90 and 110 is Fahrenheit: (F - 32) / 1.8 (98.6 -> 37.0). Keep any method ("ear", "armpit") in the remark.',
  '- name: same caregiver rules as routine records.',
];

const JOB_TEXT: Record<OptimizePresetId, string[]> = {
  notes: [
    'JOB: MOVE NOTES INTO FIELDS. When a remark states a fact that has an empty column (time, milk amounts, feed length, feeding method, diaper type, stool colour, diaper count, weight, length, temperature), move it into that column using the column rules.',
    '- Remark clean-up: remove only the words you moved, plus leftover joiners and punctuation ("EBM 90ml, sleepy after" -> "Sleepy after").',
    '- Keep the parent\'s own wording, spelling and language for everything else. Do not rephrase, translate or summarise.',
    '- Set remark to null only when nothing meaningful is left.',
  ],
  tidy: [
    'JOB: FIX UNITS AND SPELLING. Make values already in columns consistent, using the column rules: diaper casing, a count stuck in stool moved to diaper_load, "Dirty" when a stool colour is filled and diaper is empty, diaper_load 1 on a diaper row with none, weight in grams to kg, temperature in Fahrenheit to °C, caregiver name variants and spellings.',
  ],
  missing: [
    'JOB: FIND MISSING DETAILS. List in `needsInput` every row where a column that should be filled is empty and nothing in the row says its value, so the parent can fill it in. One entry per row with every missing field. If the remark does state the value and the move-notes job is listed, make an edit instead of listing the row.',
    'Count these as missing (field names in brackets):',
    '- Routine feed row (a milk amount, feed length or feeding method is filled, or the remark describes a feed) with no feeding_method [feeding_method].',
    '- Feeding method "bottle", "cup" or "stringe" with emb_mL and formula_mL both empty [milk_mL].',
    '- Feeding method "latch" with feed_duration_min empty [feed_duration_min].',
    '- Diaper "Dirty" or "Mixed" with stool empty [stool].',
    '- Remark describes a diaper change but diaper is empty [diaper].',
    '- Any routine or growth row with time empty [time].',
    '- Growth row with daily_weight, daily_length and temperature all empty [measurement].',
    '- Do not list an empty caregiver name unless the parent\'s own instructions ask for it [name].',
    '- Skip rows that are only a note with nothing to log (for example "Doctor visit tomorrow").',
    '- reason says what is missing in plain words ("Bottle feed with no amount", "Dirty diaper with no stool colour").',
  ],
};

const WRITING = 'WRITING: `reason` and `summary` are read by a tired parent on a phone. Plain, short, full words (no "tmr", "w/", "approx"). State facts only; no praise, advice or health comments.';

export interface OptimizeJobChoice {
  presets: OptimizePresetId[];
  /** The parent's own instructions; win over the presets, never over the golden rules. */
  custom?: string;
}

/** Trims the custom instruction and caps its length; empty means none. */
export function cleanCustomInstruction(text: string | null | undefined): string {
  return (text ?? '').trim().slice(0, OPTIMIZE_CUSTOM_MAX_CHARS);
}

/** Builds the system instruction for the jobs the parent picked. */
export function buildOptimizeSystemInstruction({ presets, custom }: OptimizeJobChoice): string {
  const picked = OPTIMIZE_PRESETS.map((p) => p.id).filter((id) => presets.includes(id));
  const customText = cleanCustomInstruction(custom);
  const lines: string[] = [...INTRO, '', ...GOLDEN_RULES, '', ...COLUMN_RULES, ''];
  if (picked.length > 0) {
    lines.push(`JOBS TO DO (only these): ${picked.map((id) => OPTIMIZE_PRESETS.find((p) => p.id === id)?.label).join('; ')}.`);
  } else {
    lines.push('JOBS TO DO: only the parent\'s own instructions below.');
  }
  for (const id of picked) lines.push('', ...JOB_TEXT[id]);
  if (!picked.includes('notes')) lines.push('', 'Do not move anything out of remarks unless the parent\'s own instructions ask for it; return each remark unchanged.');
  if (!picked.includes('tidy')) lines.push('', 'Do not change values already in columns unless the parent\'s own instructions ask for it.');
  if (!picked.includes('missing')) lines.push('', 'Leave `needsInput` empty unless the parent\'s own instructions ask you to point out rows.');
  if (customText) {
    lines.push(
      '',
      'PARENT\'S OWN INSTRUCTIONS (follow these first; they override the jobs and column rules above where they differ, but never the golden rules). Use routineEdits and growthEdits for fixes the row itself supports, and needsInput for rows the parent must check or complete:',
      '"""',
      customText,
      '"""',
    );
  }
  lines.push('', WRITING);
  return lines.join('\n');
}

/** Default instruction: every preset, no custom text. */
export const OPTIMIZE_SYSTEM_INSTRUCTION = buildOptimizeSystemInstruction({ presets: DEFAULT_OPTIMIZE_PRESETS });

export interface OptimizePromptInput {
  routine: unknown[];
  growth: unknown[];
  /** Caregiver names across every selected record with how often each is used. */
  caregiverCounts: Array<{ name: string; count: number }>;
}

/** Counts caregiver spellings exactly as stored, most used first. */
export function countCaregiverNames(names: Array<string | null | undefined>): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const raw of names) {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function buildOptimizePrompt({ routine, growth, caregiverCounts }: OptimizePromptInput): string {
  const names = caregiverCounts.length > 0 ? caregiverCounts.map((c) => `${c.name} (${c.count})`).join(', ') : 'none';
  return [
    'Check these records using the rules and the listed jobs. Each row is JSON with its current column values.',
    `\nCAREGIVER NAMES IN USE (across all selected records, most used first): ${names}`,
    routine.length > 0 ? `\nROUTINE RECORDS (${routine.length}):\n${JSON.stringify(routine)}` : '\nROUTINE RECORDS: []',
    growth.length > 0 ? `\nGROWTH RECORDS (${growth.length}):\n${JSON.stringify(growth)}` : '\nGROWTH RECORDS: []',
    '\nReturn only rows with a real fix or a real gap. Empty lists are a good answer when the records are already complete and tidy.',
  ].join('\n');
}
