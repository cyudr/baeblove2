import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { splitQuestions } from '../lib/doctorQuestions';
import { doesNoteMatchProfile } from '../utils/care/growthRecords';

/** Questions for the doctor of the open child: the open ones and the answered ones. */
export function useDoctorQuestions() {
  const { noteRecords, activeProfile } = useApp();
  return useMemo(
    () => splitQuestions(activeProfile ? noteRecords.filter((n) => doesNoteMatchProfile(n, activeProfile)) : []),
    [noteRecords, activeProfile]
  );
}
