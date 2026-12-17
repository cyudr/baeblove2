import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import {
  OPTIMIZE_RESPONSE_SCHEMA,
  OPTIMIZE_SYSTEM_INSTRUCTION,
  buildOptimizePrompt,
  countCaregiverNames,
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
});
