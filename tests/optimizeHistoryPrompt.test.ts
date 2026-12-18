import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import {
  OPTIMIZE_RESPONSE_SCHEMA,
  OPTIMIZE_SYSTEM_INSTRUCTION,
  buildOptimizePrompt,
  buildOptimizeSystemInstruction,
  cleanCustomInstruction,
  countCaregiverNames,
  OPTIMIZE_CUSTOM_MAX_CHARS,
} from '../src/lib/optimizeHistoryPrompt';

describe('Optimise History prompt (src/lib/optimizeHistoryPrompt.ts)', () => {
  it('lists every stool code, feeding method and diaper type the forms offer', () => {
    for (const o of APP_CONFIG.diaper.stoolTypeOptions) expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain(`"${o.code}"`);
    for (const o of APP_CONFIG.feeding.methodOptions) expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain(`"${o.value}"`);
    for (const p of APP_CONFIG.diaper.presets) expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain(`"${p}"`);
    const stoolField = OPTIMIZE_RESPONSE_SCHEMA.properties.routineEdits.items.properties.stool.description;
    for (const o of APP_CONFIG.diaper.stoolTypeOptions) expect(stoolField).toContain(`"${o.code}"`);
  });

  it('counts caregiver spellings across the whole selection, most used first', () => {
    expect(countCaregiverNames(['Mum', 'mum', 'Mum', null, ' ', 'Dad'])).toEqual([
      { name: 'Mum', count: 2 },
      { name: 'Dad', count: 1 },
      { name: 'mum', count: 1 },
    ]);
  });

  it('puts the caregiver counts and both record lists in the request', () => {
    const prompt = buildOptimizePrompt({
      routine: [{ id: 1, remark: 'EBM 90ml' }],
      growth: [],
      caregiverCounts: [{ name: 'Mum', count: 3 }],
    });
    expect(prompt).toContain('Mum (3)');
    expect(prompt).toContain('ROUTINE RECORDS (1)');
    expect(prompt).toContain('GROWTH RECORDS: []');
  });

  it('includes only the picked jobs and always the golden rules', () => {
    const onlyMissing = buildOptimizeSystemInstruction({ presets: ['missing'] });
    expect(onlyMissing).toContain('GOLDEN RULES');
    expect(onlyMissing).toContain('JOB: FIND MISSING DETAILS');
    expect(onlyMissing).not.toContain('JOB: MOVE NOTES INTO FIELDS');
    expect(onlyMissing).toContain('return each remark unchanged');

    expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain('JOB: MOVE NOTES INTO FIELDS');
    expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain('JOB: FIX UNITS AND SPELLING');
    expect(OPTIMIZE_SYSTEM_INSTRUCTION).toContain('JOB: FIND MISSING DETAILS');
    expect(OPTIMIZE_SYSTEM_INSTRUCTION).not.toContain("PARENT'S OWN INSTRUCTIONS");
  });

  it('adds the custom instruction after the jobs, below the golden rules', () => {
    const text = buildOptimizeSystemInstruction({ presets: [], custom: '  Also list rows with no caregiver  ' });
    expect(text).toContain('Also list rows with no caregiver');
    expect(text.indexOf('GOLDEN RULES')).toBeLessThan(text.indexOf("PARENT'S OWN INSTRUCTIONS"));
    expect(text).toContain('only the parent');
    expect(cleanCustomInstruction('x'.repeat(OPTIMIZE_CUSTOM_MAX_CHARS + 50))).toHaveLength(OPTIMIZE_CUSTOM_MAX_CHARS);
  });

  it('asks for missing details in the response schema', () => {
    expect(OPTIMIZE_RESPONSE_SCHEMA.required).toContain('needsInput');
    expect(OPTIMIZE_RESPONSE_SCHEMA.properties.needsInput.items.properties.fields.items.enum).toContain('stool');
  });
});
