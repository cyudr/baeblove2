import { describe, expect, it } from 'vitest';
import { answerQuestion, newQuestion, notesWithAnswers, splitQuestions } from '../src/lib/doctorQuestions';
import { followSessionEdit, removeFeedFromRow, routineFeedFor } from '../src/lib/nursingLinks';
import { weigh, weighingOf, withWeighing, type Weighing } from '../src/lib/weighedLatch';
import type { BreastfeedingSession, NoteRecord, RoutineRecord } from '../src/types';

describe('latch weighed before and after', () => {
  const w = weigh('5.960', '6,010') as Weighing;

  it('gives 1 mL for each gram gained', () => expect(w).toEqual({ beforeKg: 5.96, afterKg: 6.01, ml: 50 }));

  it('waits for both weights and refuses unlikely ones', () => {
    expect(weigh('5.960', '')).toBeNull();
    expect(weigh('5.960', '5.900')).toHaveProperty('error');
    expect(weigh('5.960', '6.500')).toHaveProperty('error');
    expect(weigh('5960', '6010')).toHaveProperty('error');
  });

  it('keeps one line in the remark beside the own words', () => {
    const once = withWeighing('sleepy latch', w);
    expect(once).toBe('Weighed 5.960 to 6.010 kg, about 50 mL · sleepy latch');
    expect(withWeighing(once, w)).toBe(once);
    expect(weighingOf(once)).toEqual(w);
    expect(withWeighing(once, null)).toBe('sleepy latch');
  });

  const session = { id: 's', dbId: 5, profileId: 'p', date: '2026-12-29', time: '10:00', sessionType: 'latch', side: 'left', durationMin: 12 } as BreastfeedingSession;
  const notes = withWeighing('', w);

  it('counts the milk in the Routine feed, follows an edit and is taken out with the feed', () => {
    expect(routineFeedFor(session, 5, 'p')).not.toHaveProperty('emb_mL');
    expect(routineFeedFor({ ...session, notes }, 5, 'p')).toMatchObject({ emb_mL: 50, feeding_method: 'latch', remark: `Latch (Left) · ${notes}` });
    const row = { id: 1, date: '2026-12-29', time: '10:00', emb_mL: null, formula_mL: null, feed_duration_min: 12, name: null, remark: 'Latch (Left)', linked_table: 'nursing', linked_id: 5 } as unknown as RoutineRecord;
    expect(followSessionEdit(session, { ...session, notes }, row)).toMatchObject({ emb_mL: 50 });
    // An amount typed in Routine itself is left alone.
    expect(followSessionEdit(session, { ...session, notes }, { ...row, emb_mL: 80 })).not.toHaveProperty('emb_mL');
    expect(removeFeedFromRow({ ...session, notes }, { ...row, emb_mL: 50 })).toBe('delete');
    expect(removeFeedFromRow(session, { ...row, emb_mL: 50 })).not.toBe('delete');
  });
});

describe('questions for the doctor', () => {
  const note = (id: number, over: Partial<NoteRecord>): NoteRecord => ({ id, created_at: `2026-12-0${id}T08:00:00Z`, name: 'Mum', notes: '', remark: null, profile_id: 7, ...over });

  it('keeps the answer with the question, and leaves other notes alone', () => {
    const a = note(1, newQuestion('Is the rash normal?', 'Mum'));
    const b = note(2, newQuestion('When to start solids?', 'Dad'));
    const { open } = splitQuestions([b, a, note(3, { notes: 'First smile' })]);
    expect(open.map((q) => q.id)).toEqual([1, 2]);
    const done = { ...a, ...answerQuestion(open[0], ' Yes, it clears up. ', '2027-01-02') } as NoteRecord;
    const after = splitQuestions([done, b]);
    expect(after.open.map((q) => q.id)).toEqual([2]);
    expect(after.answered[0]).toMatchObject({ question: 'Is the rash normal?', answer: 'Yes, it clears up.', answeredOn: '2027-01-02' });
    expect(notesWithAnswers('All well', open, { 1: 'Yes', 2: ' ' })).toBe('All well\nQuestion: Is the rash normal?\nAnswer: Yes');
  });
});
