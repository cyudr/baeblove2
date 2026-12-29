import type { NewNoteRecordInput, NoteRecord } from '../types';
import { formatRecentDate } from '../utils/formatDate';

/**
 * Questions for the doctor (Growth tab and the Visit form). Each one is an ordinary Journal note
 * with this remark, so it is in the backup, the Journal and every other phone without a new table.
 * Without the remark (changed in the Journal) it is a plain note again; nothing is lost.
 */
const OPEN = 'Question for the doctor';
const ANSWERED = /^Question for the doctor, answered (\d{4}-\d{2}-\d{2})/;
const ANSWER_MARK = '\nAnswer: ';

export interface DoctorQuestion {
  id: number;
  question: string;
  by: string | null;
  addedAt: string;
  answer: string | null;
  answeredOn: string | null;
}

export const newQuestion = (question: string, by: string | null): NewNoteRecordInput => ({
  notes: question.trim(),
  name: by,
  remark: OPEN,
});

/** The change that keeps the answer with its question. */
export const answerQuestion = (q: DoctorQuestion, answer: string, date: string): NewNoteRecordInput => ({
  notes: `${q.question}${ANSWER_MARK}${answer.trim()}`,
  remark: `${OPEN}, answered ${date}`,
});

export function toDoctorQuestion(note: NoteRecord): DoctorQuestion | null {
  const remark = (note.remark ?? '').trim();
  const answered = ANSWERED.exec(remark);
  if (remark !== OPEN && !answered) return null;
  const text = note.notes ?? '';
  const at = answered ? text.lastIndexOf(ANSWER_MARK) : -1;
  return {
    id: note.id,
    question: at >= 0 ? text.slice(0, at) : text,
    by: note.name,
    addedAt: note.created_at,
    answer: at >= 0 ? text.slice(at + ANSWER_MARK.length) : null,
    answeredOn: answered ? answered[1] : null,
  };
}

/** Oldest open question first, then the answered ones, newest first. */
export function splitQuestions(notes: NoteRecord[]): { open: DoctorQuestion[]; answered: DoctorQuestion[] } {
  const all = notes.map(toDoctorQuestion).filter((q): q is DoctorQuestion => q !== null);
  return {
    open: all.filter((q) => !q.answeredOn).sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
    answered: all.filter((q) => q.answeredOn).sort((a, b) => b.answeredOn!.localeCompare(a.answeredOn!) || b.id - a.id),
  };
}

/** Visit notes with the answered questions written under them. */
export function notesWithAnswers(notes: string, open: DoctorQuestion[], answers: Record<number, string>): string {
  const lines = open.filter((q) => answers[q.id]?.trim()).map((q) => `Question: ${q.question}${ANSWER_MARK}${answers[q.id].trim()}`);
  return [notes.trim(), ...lines].filter(Boolean).join('\n');
}

export const addedText = (q: DoctorQuestion): string =>
  [`Added ${formatRecentDate(toLocalDate(q.addedAt))}`, q.by].filter(Boolean).join(', ').replace('Added Today', 'Added today').replace('Added Yesterday', 'Added yesterday');

function toLocalDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
