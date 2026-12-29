import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useDoctorQuestions } from '../../../hooks/useDoctorQuestions';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { addedText, newQuestion, type DoctorQuestion } from '../../../lib/doctorQuestions';
import { formatRecentDate } from '../../../utils/formatDate';
import { CaregiverChips } from '../../common/CaregiverChips';
import { FoldCard } from '../../common/FoldCard';

const FIELD =
  'w-full min-w-0 px-3 py-2 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';
const ANSWERED_SHOWN = 5;

/** Growth tab: write a question down when it comes up. The Visit form then shows the open ones. */
export const DoctorQuestionsCard: React.FC = () => {
  const { addNoteRecord, removeNoteRecord } = useApp();
  const { open, answered } = useDoctorQuestions();
  const [text, setText] = useState('');
  const [by, setBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    const res = await addNoteRecord(newQuestion(text, by.trim() || null));
    setSaving(false);
    setError(res.error ?? null);
    if (!res.error) setText('');
  };

  const remove = async (q: DoctorQuestion) => {
    if (!(await confirmDelete('question for the doctor'))) return;
    setError((await removeNoteRecord(q.id)).error ?? null);
  };

  const row = (q: DoctorQuestion) => (
    <li key={q.id} className="flex items-start gap-1 py-1.5">
      <div className="min-w-0 flex-1 py-1">
        <p className="text-sm font-semibold text-stone-900 dark:text-white break-words">{q.question}</p>
        {q.answer && <p className="text-sm text-stone-700 dark:text-stone-200 break-words">{q.answer}</p>}
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {q.answeredOn ? `Answered at the visit: ${formatRecentDate(q.answeredOn)}` : addedText(q)}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void remove(q)}
        aria-label={`Delete the question: ${q.question}`}
        className="w-11 h-11 shrink-0 rounded-lg inline-flex items-center justify-center text-stone-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </li>
  );

  return (
    <FoldCard
      title="Questions for the doctor"
      summary={open.length === 0 ? 'Write one down for the next visit' : `${open.length} to ask at the next visit`}
    >
      {open.length > 0 && <ul className="divide-y divide-stone-100 dark:divide-stone-800">{open.map(row)}</ul>}
      <form onSubmit={add} className="space-y-2">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Your question"
          aria-label="Question for the doctor"
          className={FIELD}
        />
        <CaregiverChips value={by} onChange={setBy} />
        {error && <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={!text.trim() || saving}
          className="w-full h-11 rounded-2xl bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Add question'}
        </button>
      </form>
      {answered.length > 0 && (
        <div className="pt-1 border-t border-stone-100 dark:border-stone-800">
          <h4 className="pt-2 text-xs font-bold text-stone-500 dark:text-stone-400">Answered</h4>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">{answered.slice(0, ANSWERED_SHOWN).map(row)}</ul>
          {answered.length > ANSWERED_SHOWN && (
            <p className="text-xs text-stone-500 dark:text-stone-400">Older ones are in the Journal (Stages).</p>
          )}
        </div>
      )}
    </FoldCard>
  );
};
