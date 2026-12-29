import React from 'react';
import { addedText, type DoctorQuestion } from '../../../lib/doctorQuestions';

const FIELD =
  'w-full min-w-0 px-3 py-2 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';

/** Visit form: the open questions, each with room for the answer. Unanswered ones stay for the next visit. */
export const VisitQuestions: React.FC<{
  questions: DoctorQuestion[];
  answers: Record<number, string>;
  onChange: (answers: Record<number, string>) => void;
}> = ({ questions, answers, onChange }) => {
  if (questions.length === 0) return null;
  return (
    <fieldset className="rounded-2xl border border-stone-200 dark:border-stone-700 p-3 space-y-3">
      <legend className="px-1 text-xs font-bold text-stone-900 dark:text-white">Questions for the doctor</legend>
      {questions.map((q) => (
        <label key={q.id} className="block">
          <span className="block text-sm font-semibold text-stone-900 dark:text-white break-words">{q.question}</span>
          <span className="block text-xs text-stone-500 dark:text-stone-400 mb-1">{addedText(q)}</span>
          <textarea
            rows={1}
            value={answers[q.id] ?? ''}
            onChange={(e) => onChange({ ...answers, [q.id]: e.target.value })}
            placeholder="Answer"
            className={FIELD}
          />
        </label>
      ))}
      <p className="text-xs text-stone-500 dark:text-stone-400">
        Answers are saved in the visit notes. A question left empty stays for the next visit.
      </p>
    </fieldset>
  );
};
