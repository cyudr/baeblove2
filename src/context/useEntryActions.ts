import React from 'react';
import {
  ChildProfile,
  Gender,
  BabyMeasurement,
  FetalMeasurement,
  CompletedMilestone,
  KickSession,
  LoveNote,
  NursingRecord,
  BreastfeedingSession,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  MilkFreshnessConfig,
} from '../types';
import { computeExactAgeFromBirth, getLocalTodayDateStr } from '../utils/ageCalculator';
import {
  insertNursingRecord,
  updateNursingRecord,
  deleteNursingRecord,
} from '../lib/careTablesStorage';
import {
  type EntryRow,
  upsertEntry,
  upsertEntries,
  deleteEntryById,
  deleteEntriesByProfileId,
  updateEntriesProfileName,
  toProfileRow,
  toBabyMeasurementRow,
  toFetalMeasurementRow,
  toMilestoneRow,
  toKickSessionRow,
  toLoveNoteRow,
  toBreastfeedingSessionRow,
  toMilkStashItemRow,
  toMedicineCourseRow,
  toSettingRow,
  makeBabyMeasurementEntryId,
  makeFetalMeasurementEntryId,
  makeMilestoneEntryId,
  makeKickSessionEntryId,
  makeLoveNoteEntryId,
  makeBreastfeedingSessionEntryId,
  makeMilkStashItemEntryId,
  makeMedicineCourseEntryId,
} from '../lib/entriesStorage';
import {
  mergeMilkFreshnessConfig,
  normalizeCaregiverList,
  nursingRecordToSession,
  sessionToNursingInput,
  upsertById,
  upsertMilestone,
} from './appContextHelpers';

export interface UseEntryActionsInput {
  activeProfile: ChildProfile;
  activeProfileId: string;
  babyMeasurements: BabyMeasurement[];
  breastfeedingSessions: BreastfeedingSession[];
  completedMilestones: CompletedMilestone[];
  fetalMeasurements: FetalMeasurement[];
  getProfileNameById: (id: string | null | undefined) => string | null;
  kickSessions: KickSession[];
  loveNotes: LoveNote[];
  medicineCourses: MedicineCourse[];
  milkStashItems: MilkStashItem[];
  profiles: ChildProfile[];
  resolvedProfileId: string;
  setActiveProfileIdState: React.Dispatch<React.SetStateAction<string>>;
  setBabyMeasurements: React.Dispatch<React.SetStateAction<BabyMeasurement[]>>;
  setBreastfeedingSchedule: React.Dispatch<React.SetStateAction<BreastfeedingScheduleSettings>>;
  setBreastfeedingSessions: React.Dispatch<React.SetStateAction<BreastfeedingSession[]>>;
  setCaregivers: React.Dispatch<React.SetStateAction<string[]>>;
  setCompletedMilestones: React.Dispatch<React.SetStateAction<CompletedMilestone[]>>;
  setFetalMeasurements: React.Dispatch<React.SetStateAction<FetalMeasurement[]>>;
  setKickSessions: React.Dispatch<React.SetStateAction<KickSession[]>>;
  setLoveNotes: React.Dispatch<React.SetStateAction<LoveNote[]>>;
  setMedicineCourses: React.Dispatch<React.SetStateAction<MedicineCourse[]>>;
  setMilkFreshnessConfig: React.Dispatch<React.SetStateAction<MilkFreshnessConfig>>;
  setMilkStashItems: React.Dispatch<React.SetStateAction<MilkStashItem[]>>;
  setNursingRecords: React.Dispatch<React.SetStateAction<NursingRecord[]>>;
  setProfiles: React.Dispatch<React.SetStateAction<ChildProfile[]>>;
}

/** Add, edit and delete actions for profiles and for the records kept in the entries table (measurements, milestones, kicks, notes, nursing sessions, milk stash, medicine courses) and the shared settings. Moved out of AppProvider with the code unchanged; AppProvider calls this hook at the same place. */
export function useEntryActions({
  activeProfile,
  activeProfileId,
  babyMeasurements,
  breastfeedingSessions,
  completedMilestones,
  fetalMeasurements,
  getProfileNameById,
  kickSessions,
  loveNotes,
  medicineCourses,
  milkStashItems,
  profiles,
  resolvedProfileId,
  setActiveProfileIdState,
  setBabyMeasurements,
  setBreastfeedingSchedule,
  setBreastfeedingSessions,
  setCaregivers,
  setCompletedMilestones,
  setFetalMeasurements,
  setKickSessions,
  setLoveNotes,
  setMedicineCourses,
  setMilkFreshnessConfig,
  setMilkStashItems,
  setNursingRecords,
  setProfiles,
}: UseEntryActionsInput) {
  const addProfile = async (
    profileData: Omit<ChildProfile, 'id'>
  ): Promise<{ id?: string; error?: string }> => {
    const newId = `profile-${Date.now()}`;
    const newProfile: ChildProfile = { ...profileData, id: newId };
    const rowsToUpsert: EntryRow[] = [
      toProfileRow(newProfile),
      toSettingRow('active_profile', newId, newProfile.name, newProfile.loggedBy),
    ];

    let birthMeasurement: BabyMeasurement | null = null;
    if (
      newProfile.type === 'baby' &&
      (newProfile.birthWeightKg !== undefined ||
        newProfile.birthLengthCm !== undefined ||
        newProfile.birthHeadCircumferenceCm !== undefined)
    ) {
      birthMeasurement = {
        id: `bm-birth-${Date.now()}`,
        profileId: newId,
        date: newProfile.dateOfEvent,
        ageInMonths: 0,
        ageInWeeks: 0,
        weightKg: newProfile.birthWeightKg,
        lengthCm: newProfile.birthLengthCm,
        headCircumferenceCm: newProfile.birthHeadCircumferenceCm,
        pediatricianVisit: true,
        notes: 'Birth measurement',
        loggedBy: newProfile.loggedBy,
      };
      rowsToUpsert.push(toBabyMeasurementRow(birthMeasurement, newProfile.name));
    }

    const result = await upsertEntries(rowsToUpsert);
    if (result.error) {
      return { error: result.error };
    }

    setProfiles((prev) => upsertById(prev, newProfile));
    setActiveProfileIdState(newId);
    if (birthMeasurement) {
      setBabyMeasurements((prev) => upsertById(prev, birthMeasurement!));
    }

    return { id: newId };
  };

  const updateProfile = async (
    id: string,
    updates: Partial<ChildProfile>
  ): Promise<{ error?: string }> => {
    const existing = profiles.find((p) => p.id === id);
    if (!existing) return { error: 'Profile not found.' };
    const updated: ChildProfile = { ...existing, ...updates };

    const rowsToUpsert: EntryRow[] = [toProfileRow(updated)];
    const updatedMeasurementsById = new Map<string, BabyMeasurement>();

    if (updated.type === 'baby') {
      const birthDateChanged =
        updates.dateOfEvent !== undefined && updates.dateOfEvent !== existing.dateOfEvent;
      const birthStatsChanged =
        'birthWeightKg' in updates ||
        'birthLengthCm' in updates ||
        'birthHeadCircumferenceCm' in updates;

      if (birthDateChanged || birthStatsChanged) {
        const profileMeasurements = babyMeasurements.filter((m) => m.profileId === id);
        const existingBirthRecord = profileMeasurements.find((m) => m.ageInMonths === 0);

        if (existingBirthRecord) {
          const syncedBirth: BabyMeasurement = {
            ...existingBirthRecord,
            date: updated.dateOfEvent,
            weightKg:
              'birthWeightKg' in updates ? updated.birthWeightKg : existingBirthRecord.weightKg,
            lengthCm:
              'birthLengthCm' in updates ? updated.birthLengthCm : existingBirthRecord.lengthCm,
            headCircumferenceCm:
              'birthHeadCircumferenceCm' in updates
                ? updated.birthHeadCircumferenceCm
                : existingBirthRecord.headCircumferenceCm,
          };
          updatedMeasurementsById.set(syncedBirth.id, syncedBirth);
          rowsToUpsert.push(toBabyMeasurementRow(syncedBirth, updated.name));
        } else if (
          updated.birthWeightKg !== undefined ||
          updated.birthLengthCm !== undefined ||
          updated.birthHeadCircumferenceCm !== undefined
        ) {
          const newBirthRecord: BabyMeasurement = {
            id: `bm-birth-${Date.now()}`,
            profileId: id,
            date: updated.dateOfEvent,
            ageInMonths: 0,
            ageInWeeks: 0,
            weightKg: updated.birthWeightKg,
            lengthCm: updated.birthLengthCm,
            headCircumferenceCm: updated.birthHeadCircumferenceCm,
            pediatricianVisit: true,
            notes: 'Birth measurement',
            loggedBy: updated.loggedBy,
          };
          updatedMeasurementsById.set(newBirthRecord.id, newBirthRecord);
          rowsToUpsert.push(toBabyMeasurementRow(newBirthRecord, updated.name));
        }

        if (birthDateChanged) {
          for (const m of profileMeasurements) {
            if (existingBirthRecord && m.id === existingBirthRecord.id) continue;
            const exact = computeExactAgeFromBirth(updated.dateOfEvent, m.date);
            if (!exact) continue;
            const recalculated: BabyMeasurement = {
              ...m,
              ageInDays: exact.totalDays,
              ageInMonths: exact.exactMonths,
              ageInWeeks: exact.exactWeeks,
            };
            updatedMeasurementsById.set(recalculated.id, recalculated);
            rowsToUpsert.push(toBabyMeasurementRow(recalculated, updated.name));
          }
        }
      }
    }

    const result = await upsertEntries(rowsToUpsert);
    if (result.error) {
      return { error: result.error };
    }

    // If the profile name changed, keep the "profile name" column consistent across all its entries
    if (updates.name !== undefined && updates.name.trim() !== existing.name.trim()) {
      void updateEntriesProfileName(id, updated.name);
      if (activeProfileId === id) {
        void upsertEntry(toSettingRow('active_profile', id, updated.name, updated.loggedBy));
      }
    }

    setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
    if (updatedMeasurementsById.size > 0) {
      setBabyMeasurements((prev) => {
        const next = prev.map((m) => updatedMeasurementsById.get(m.id) ?? m);
        for (const [mId, record] of updatedMeasurementsById.entries()) {
          if (!next.some((m) => m.id === mId)) {
            next.push(record);
          }
        }
        return next;
      });
    }

    return {};
  };

  const archiveProfile = async (id: string): Promise<{ error?: string }> => {
    const others = profiles.filter((p) => p.id !== id && !p.archived);
    if (others.length === 0) {
      return { error: 'This is the only profile. Add another profile before archiving this one.' };
    }
    const result = await updateProfile(id, { archived: true, archivedAt: new Date().toISOString() });
    if (result.error) return result;
    if (activeProfileId === id || activeProfile?.id === id) {
      setActiveProfileIdState(others[0].id);
      void upsertEntry(toSettingRow('active_profile', others[0].id, others[0].name ?? null));
    }
    return {};
  };

  const restoreProfile = (id: string): Promise<{ error?: string }> =>
    updateProfile(id, { archived: false, archivedAt: undefined });

  const deleteProfile = (id: string) => {
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);

    const nextActiveId = activeProfileId === id ? remaining[0]?.id || '' : activeProfileId;
    if (activeProfileId === id) {
      setActiveProfileIdState(nextActiveId);
    }

    // Clean up stored records associated with this profile
    setBabyMeasurements((prev) => prev.filter((m) => m.profileId !== id));
    setFetalMeasurements((prev) => prev.filter((m) => m.profileId !== id));
    setCompletedMilestones((prev) => prev.filter((m) => m.profileId !== id));
    setKickSessions((prev) => prev.filter((k) => k.profileId !== id));
    setLoveNotes((prev) => prev.filter((n) => n.profileId !== id));
    setBreastfeedingSessions((prev) => prev.filter((s) => s.profileId !== id));
    setMilkStashItems((prev) => prev.filter((item) => item.profileId !== id));
    setMedicineCourses((prev) => prev.filter((c) => c.profileId !== id));

    void deleteEntriesByProfileId(id).then(() => {
      if (activeProfileId === id) {
        const nextActiveName = remaining[0]?.name ?? null;
        return upsertEntry(toSettingRow('active_profile', nextActiveId, nextActiveName));
      }
      return undefined;
    });
  };

  const progressFetusToBaby = (params: {
    fetalProfileId: string;
    babyName: string;
    gender: Gender;
    birthDate: string;
    birthWeightKg?: number;
    birthLengthCm?: number;
    birthHeadCircumferenceCm?: number;
    notes?: string;
    loggedBy?: string;
    attachFetalHistory: boolean;
  }): string => {
    const fetus = profiles.find((p) => p.id === params.fetalProfileId);
    const newBabyId = `baby-${Date.now()}`;
    const loggerName = params.loggedBy?.trim() || fetus?.loggedBy || undefined;

    // Compute prenatal snapshot from fetal measurements & kicks
    const fMeasurements = fetalMeasurements.filter((m) => m.profileId === params.fetalProfileId);
    const fKicks = kickSessions.filter((k) => k.profileId === params.fetalProfileId);
    const lastScan = fMeasurements.length > 0 ? fMeasurements[fMeasurements.length - 1] : undefined;
    const totalKicksLogged = fKicks.reduce((acc, k) => acc + (k.kicksCount || 0), 0);

    const snapshot =
      params.attachFetalHistory && fetus
        ? {
            fetalProfileId: fetus.id,
            fetalName: fetus.name,
            dueDate: fetus.dateOfEvent,
            totalUltrasoundScans: fMeasurements.length,
            totalKickSessions: fKicks.length,
            totalKicksLogged,
            lastGestationalWeeks: lastScan?.gestationalWeeks,
            lastGestationalDays: lastScan?.gestationalDays,
            lastEfwGrams: lastScan?.efwGrams,
            scanLocation: lastScan?.scanLocation,
            notes: fetus.notes,
          }
        : undefined;

    const newBaby: ChildProfile = {
      id: newBabyId,
      name: params.babyName.trim(),
      type: 'baby',
      gender: params.gender,
      dateOfEvent: params.birthDate,
      birthWeightKg: params.birthWeightKg,
      birthLengthCm: params.birthLengthCm,
      birthHeadCircumferenceCm: params.birthHeadCircumferenceCm,
      notes: params.notes?.trim() || undefined,
      loggedBy: loggerName,
      avatarColor: params.gender === 'girl' ? 'bg-rose-600' : 'bg-emerald-600',
      avatarIcon: 'Baby',
      attachedFetalProfileId: params.attachFetalHistory ? params.fetalProfileId : undefined,
      prenatalSnapshot: snapshot,
    };

    const rowsToUpsert: EntryRow[] = [
      toProfileRow(newBaby),
      toSettingRow('active_profile', newBabyId, newBaby.name, loggerName),
    ];

    const updatedFetus: ChildProfile | null =
      fetus && params.attachFetalHistory
        ? {
            ...fetus,
            attachedToBabyId: newBabyId,
            isArchivedFetus: true,
            graduatedAt: new Date().toISOString(),
          }
        : null;

    if (updatedFetus) {
      rowsToUpsert.push(toProfileRow(updatedFetus));
    }

    // Update profiles: add new baby, and if attached, update fetus with attachedToBabyId & isArchivedFetus
    setProfiles((prev) => {
      const updatedPrev = prev.map((p) => (updatedFetus && p.id === updatedFetus.id ? updatedFetus : p));
      return upsertById(updatedPrev, newBaby);
    });

    // Add baseline newborn measurement if values provided
    if (params.birthWeightKg || params.birthLengthCm || params.birthHeadCircumferenceCm) {
      const birthMeasurement: BabyMeasurement = {
        id: `bm-${Date.now()}`,
        profileId: newBabyId,
        date: params.birthDate,
        ageInMonths: 0,
        ageInWeeks: 0,
        weightKg: params.birthWeightKg,
        lengthCm: params.birthLengthCm,
        headCircumferenceCm: params.birthHeadCircumferenceCm,
        pediatricianVisit: true,
        notes: 'Birth checkup recorded upon delivery',
        loggedBy: loggerName,
      };
      setBabyMeasurements((prev) => upsertById(prev, birthMeasurement));
      rowsToUpsert.push(toBabyMeasurementRow(birthMeasurement, newBaby.name));
    }

    // Add welcome love note
    const welcomeNote: LoveNote = {
      id: `note-${Date.now()}`,
      profileId: newBabyId,
      date: params.birthDate,
      stageLabel: 'Birth Day 🎉',
      author: loggerName || 'Family',
      emoji: '🌟',
      content: `Welcome to the world, precious ${params.babyName.trim()}! You arrived safely on ${params.birthDate}, filling all our hearts with boundless love and joy.`,
    };
    setLoveNotes((prev) => upsertById(prev, welcomeNote, true));
    rowsToUpsert.push(toLoveNoteRow(welcomeNote, newBaby.name));

    // Set active profile to the newborn baby
    setActiveProfileIdState(newBabyId);
    void upsertEntries(rowsToUpsert);

    return newBabyId;
  };

  const getAttachedFetalProfile = (babyProfileId: string): ChildProfile | undefined => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return undefined;
    return profiles.find((p) => p.id === baby.attachedFetalProfileId);
  };

  const getAttachedFetalMeasurements = (babyProfileId: string): FetalMeasurement[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return fetalMeasurements
      .filter((m) => m.profileId === baby.attachedFetalProfileId)
      .sort((a, b) => a.gestationalWeeks * 7 + a.gestationalDays - (b.gestationalWeeks * 7 + b.gestationalDays));
  };

  const getAttachedKickSessions = (babyProfileId: string): KickSession[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return kickSessions.filter((k) => k.profileId === baby.attachedFetalProfileId);
  };

  const getAttachedFetalLoveNotes = (babyProfileId: string): LoveNote[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return loveNotes.filter((n) => n.profileId === baby.attachedFetalProfileId);
  };

  const addBabyMeasurement = async (
    measurement: Omit<BabyMeasurement, 'id' | 'profileId'>
  ): Promise<{ error?: string }> => {
    const newM: BabyMeasurement = {
      ...measurement,
      id: `bm-${Date.now()}`,
      profileId: activeProfileId,
    };
    const result = await upsertEntry(
      toBabyMeasurementRow(newM, getProfileNameById(newM.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setBabyMeasurements((prev) => upsertById(prev, newM));
    return {};
  };

  const updateBabyMeasurement = async (
    id: string,
    updates: Partial<BabyMeasurement>
  ): Promise<{ error?: string }> => {
    const existing = babyMeasurements.find((m) => m.id === id);
    if (!existing) return { error: 'Measurement not found.' };
    const updated: BabyMeasurement = { ...existing, ...updates };
    const result = await upsertEntry(
      toBabyMeasurementRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setBabyMeasurements((prev) => prev.map((m) => (m.id === id ? updated : m)));
    return {};
  };

  const deleteBabyMeasurement = (id: string) => {
    setBabyMeasurements((prev) => prev.filter((m) => m.id !== id));
    void deleteEntryById(makeBabyMeasurementEntryId(id));
  };

  const addFetalMeasurement = async (
    measurement: Omit<FetalMeasurement, 'id' | 'profileId'>
  ): Promise<{ error?: string }> => {
    const newM: FetalMeasurement = {
      ...measurement,
      id: `fm-${Date.now()}`,
      profileId: activeProfileId,
    };
    const result = await upsertEntry(
      toFetalMeasurementRow(newM, getProfileNameById(newM.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setFetalMeasurements((prev) => upsertById(prev, newM));
    return {};
  };

  const updateFetalMeasurement = async (
    id: string,
    updates: Partial<FetalMeasurement>
  ): Promise<{ error?: string }> => {
    const existing = fetalMeasurements.find((m) => m.id === id);
    if (!existing) return { error: 'Measurement not found.' };
    const updated: FetalMeasurement = { ...existing, ...updates };
    const result = await upsertEntry(
      toFetalMeasurementRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setFetalMeasurements((prev) => prev.map((m) => (m.id === id ? updated : m)));
    return {};
  };

  const deleteFetalMeasurement = (id: string) => {
    setFetalMeasurements((prev) => prev.filter((m) => m.id !== id));
    void deleteEntryById(makeFetalMeasurementEntryId(id));
  };

  const sameMilestone = (m: CompletedMilestone, profileId: string, milestoneId: string) =>
    m.profileId === profileId && m.milestoneId === milestoneId;

  /** Shows the change at once, saves it, and puts the old state back if the database refused it. */
  const saveMilestone = async (next: CompletedMilestone, previous?: CompletedMilestone): Promise<{ error?: string }> => {
    setCompletedMilestones((prev) => upsertMilestone(prev, next));
    const result = await upsertEntry(
      toMilestoneRow(next, getProfileNameById(next.profileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setCompletedMilestones((prev) =>
        previous
          ? upsertMilestone(prev, previous)
          : prev.filter((m) => !sameMilestone(m, next.profileId, next.milestoneId))
      );
      return result;
    }
    return {};
  };

  const removeMilestone = async (profileId: string, milestoneId: string): Promise<{ error?: string }> => {
    const existing = completedMilestones.find((m) => sameMilestone(m, profileId, milestoneId));
    setCompletedMilestones((prev) => prev.filter((m) => !sameMilestone(m, profileId, milestoneId)));
    const result = await deleteEntryById(makeMilestoneEntryId(profileId, milestoneId));
    if (result.error) {
      if (existing) setCompletedMilestones((prev) => upsertMilestone(prev, existing));
      return result;
    }
    return {};
  };

  const toggleMilestone = async (
    milestoneId: string,
    notes?: string,
    photoUrl?: string,
    loggedBy?: string
  ): Promise<{ error?: string }> => {
    const exists = completedMilestones.find((m) => sameMilestone(m, activeProfileId, milestoneId));
    if (exists) return removeMilestone(activeProfileId, milestoneId);
    return saveMilestone({
      milestoneId,
      profileId: activeProfileId,
      dateAchieved: getLocalTodayDateStr(),
      notes,
      photoUrl,
      loggedBy: loggedBy?.trim() || undefined,
    });
  };

  const addCustomMilestone = async (milestone: {
    title: string;
    category: CompletedMilestone['customCategory'];
    dateAchieved: string;
    notes?: string;
    loggedBy?: string;
  }): Promise<{ error?: string }> =>
    saveMilestone({
      milestoneId: `custom-${Date.now()}`,
      profileId: activeProfileId,
      dateAchieved: milestone.dateAchieved,
      isCustom: true,
      customTitle: milestone.title,
      customCategory: milestone.category,
      notes: milestone.notes,
      loggedBy: milestone.loggedBy?.trim() || undefined,
    });

  const updateCompletedMilestone = async (
    milestoneId: string,
    updates: Partial<Pick<CompletedMilestone, 'dateAchieved' | 'notes' | 'loggedBy'>>
  ): Promise<{ error?: string }> => {
    const existing = completedMilestones.find((m) => sameMilestone(m, activeProfileId, milestoneId));
    if (!existing) return { error: 'This milestone is no longer ticked.' };
    const next: CompletedMilestone = { ...existing, ...updates };
    if (!next.dateAchieved) next.dateAchieved = existing.dateAchieved;
    next.notes = next.notes?.trim() || undefined;
    next.loggedBy = next.loggedBy?.trim() || undefined;
    return saveMilestone(next, existing);
  };

  const removeCompletedMilestone = (milestoneId: string) => removeMilestone(activeProfileId, milestoneId);

  const addKickSession = async (session: Omit<KickSession, 'id' | 'profileId'>): Promise<{ error?: string }> => {
    const newSession: KickSession = {
      ...session,
      id: `kick-${Date.now()}`,
      profileId: activeProfileId,
    };
    setKickSessions((prev) => upsertById(prev, newSession, true));
    const result = await upsertEntry(
      toKickSessionRow(newSession, getProfileNameById(activeProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setKickSessions((prev) => prev.filter((k) => k.id !== newSession.id));
      return result;
    }
    return {};
  };

  const deleteKickSession = (id: string) => {
    setKickSessions((prev) => prev.filter((k) => k.id !== id));
    void deleteEntryById(makeKickSessionEntryId(id));
  };

  const addLoveNote = async (note: Omit<LoveNote, 'id' | 'profileId'>): Promise<{ error?: string }> => {
    const newNote: LoveNote = {
      ...note,
      id: `note-${Date.now()}`,
      profileId: activeProfileId,
    };
    setLoveNotes((prev) => upsertById(prev, newNote, true));
    const result = await upsertEntry(
      toLoveNoteRow(newNote, getProfileNameById(activeProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setLoveNotes((prev) => prev.filter((n) => n.id !== newNote.id));
      return result;
    }
    return {};
  };

  const deleteLoveNote = (id: string) => {
    setLoveNotes((prev) => prev.filter((n) => n.id !== id));
    void deleteEntryById(makeLoveNoteEntryId(id));
  };

  const addBreastfeedingSession = async (
    session: Omit<BreastfeedingSession, 'id' | 'profileId'>
  ): Promise<{ session?: BreastfeedingSession; error?: string }> => {
    const targetProfileId = resolvedProfileId || activeProfileId;
    if (!targetProfileId) {
      return { error: 'Select or create a profile first before logging nursing sessions.' };
    }
    const nursingInput = sessionToNursingInput(session, targetProfileId);
    const result = await insertNursingRecord(nursingInput);
    if (result.error || !result.record) {
      return { error: result.error || 'Unable to save session to "nursing" table.' };
    }
    const createdRecord = result.record;
    setNursingRecords((prev) => {
      const exists = prev.some((r) => r.id === createdRecord.id);
      const next = exists
        ? prev.map((r) => (r.id === createdRecord.id ? createdRecord : r))
        : [createdRecord, ...prev];
      return next.sort((a, b) => {
        const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
        const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
        return bKey.localeCompare(aKey);
      });
    });
    return { session: nursingRecordToSession(createdRecord, targetProfileId) };
  };

  const updateBreastfeedingSession = async (
    id: string,
    updates: Partial<BreastfeedingSession>
  ): Promise<{ error?: string }> => {
    const nursingMatch = id.match(/^nursing-(\d+)$/);
    if (nursingMatch) {
      const dbId = Number(nursingMatch[1]);
      const result = await updateNursingRecord(dbId, sessionToNursingInput(updates));
      if (result.error) return { error: result.error };
      if (result.record) {
        const updated = result.record;
        setNursingRecords((prev) => prev.map((r) => (r.id === dbId ? updated : r)));
      }
      return {};
    }

    // Backward-compatible update for legacy rows still stored in `entries`
    const existing = breastfeedingSessions.find((s) => s.id === id);
    if (!existing) return { error: 'Session not found.' };
    const updated: BreastfeedingSession = { ...existing, ...updates, id };
    const result = await upsertEntry(
      toBreastfeedingSessionRow(
        updated,
        getProfileNameById(updated.profileId) ?? activeProfile?.name
      )
    );
    if (result.error) return { error: result.error };
    setBreastfeedingSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
    return {};
  };

  const deleteBreastfeedingSession = async (id: string): Promise<{ error?: string }> => {
    const nursingMatch = id.match(/^nursing-(\d+)$/);
    if (nursingMatch) {
      const dbId = Number(nursingMatch[1]);
      setNursingRecords((prev) => prev.filter((r) => r.id !== dbId));
      return deleteNursingRecord(dbId);
    }

    setBreastfeedingSessions((prev) => prev.filter((s) => s.id !== id));
    return deleteEntryById(makeBreastfeedingSessionEntryId(id));
  };

  const addMilkStashItem = async (
    item: Omit<MilkStashItem, 'id' | 'profileId'>
  ): Promise<{ item?: MilkStashItem; error?: string }> => {
    const targetProfileId = resolvedProfileId || activeProfileId;
    if (!targetProfileId) {
      return { error: 'Select or create a profile first before adding milk stash.' };
    }
    const newItem: MilkStashItem = {
      ...item,
      id: `stash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId: targetProfileId,
      createdAt: item.createdAt ?? new Date().toISOString(),
    };
    const result = await upsertEntry(
      toMilkStashItemRow(newItem, getProfileNameById(targetProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      return { error: result.error };
    }
    setMilkStashItems((prev) => upsertById(prev, newItem, true));
    return { item: newItem };
  };

  const updateMilkStashItem = async (
    id: string,
    updates: Partial<MilkStashItem>
  ): Promise<{ error?: string }> => {
    const existing = milkStashItems.find((item) => item.id === id);
    if (!existing) return { error: 'Stash item not found.' };
    const updated: MilkStashItem = { ...existing, ...updates, id };
    const result = await upsertEntry(
      toMilkStashItemRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return { error: result.error };
    setMilkStashItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
    return {};
  };

  const deleteMilkStashItem = async (id: string): Promise<{ error?: string }> => {
    setMilkStashItems((prev) => prev.filter((item) => item.id !== id));
    return deleteEntryById(makeMilkStashItemEntryId(id));
  };

  /** Adds a course, or replaces the one with the same id. */
  const saveMedicineCourse = async (
    course: Omit<MedicineCourse, 'id' | 'profileId'> & { id?: string }
  ): Promise<{ course?: MedicineCourse; error?: string }> => {
    const existing = course.id ? medicineCourses.find((c) => c.id === course.id) : undefined;
    const targetProfileId = existing?.profileId || resolvedProfileId || activeProfileId;
    if (!targetProfileId) return { error: 'Select or create a profile first.' };
    const next: MedicineCourse = {
      ...course,
      id: existing?.id ?? `course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId: targetProfileId,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const result = await upsertEntry(
      toMedicineCourseRow(next, getProfileNameById(targetProfileId) ?? activeProfile?.name)
    );
    if (result.error) return { error: result.error };
    setMedicineCourses((prev) => upsertById(prev, next, true));
    return { course: next };
  };

  const deleteMedicineCourse = async (id: string): Promise<{ error?: string }> => {
    const result = await deleteEntryById(makeMedicineCourseEntryId(id));
    if (!result.error) setMedicineCourses((prev) => prev.filter((c) => c.id !== id));
    return result;
  };

  const updateCaregivers = (names: string[]) => {
    const next = normalizeCaregiverList(names);
    if (!next) return;
    setCaregivers(next);
    void upsertEntry(toSettingRow('caregivers', next));
  };

  const updateBreastfeedingSchedule = (updates: Partial<BreastfeedingScheduleSettings>) => {
    setBreastfeedingSchedule((prev) => {
      const next: BreastfeedingScheduleSettings = { ...prev, ...updates };
      void upsertEntry(toSettingRow('breastfeeding_schedule', next));
      return next;
    });
  };

  const updateMilkFreshnessConfig = (
    updates: Partial<Omit<MilkFreshnessConfig, 'rules'>> & {
      rules?: Partial<MilkFreshnessConfig['rules']>;
    }
  ) => {
    setMilkFreshnessConfig((prev) => {
      const next: MilkFreshnessConfig = {
        calculationMode: updates.calculationMode ?? prev.calculationMode,
        rules: {
          ...prev.rules,
          ...(updates.rules ?? {}),
        },
        roomIsWarm: updates.roomIsWarm ?? prev.roomIsWarm,
      };
      void upsertEntry(toSettingRow('breastfeeding_freshness', next));
      return next;
    });
  };

  const resetMilkFreshnessConfig = () => {
    const defaults = mergeMilkFreshnessConfig(null);
    setMilkFreshnessConfig(defaults);
    void upsertEntry(toSettingRow('breastfeeding_freshness', defaults));
  };

  return {
    addBabyMeasurement,
    addBreastfeedingSession,
    addCustomMilestone,
    addFetalMeasurement,
    addKickSession,
    addLoveNote,
    addMilkStashItem,
    addProfile,
    archiveProfile,
    deleteBabyMeasurement,
    deleteBreastfeedingSession,
    deleteFetalMeasurement,
    deleteKickSession,
    deleteLoveNote,
    deleteMedicineCourse,
    deleteMilkStashItem,
    deleteProfile,
    getAttachedFetalLoveNotes,
    getAttachedFetalMeasurements,
    getAttachedFetalProfile,
    getAttachedKickSessions,
    progressFetusToBaby,
    removeCompletedMilestone,
    resetMilkFreshnessConfig,
    restoreProfile,
    saveMedicineCourse,
    toggleMilestone,
    updateBabyMeasurement,
    updateBreastfeedingSchedule,
    updateBreastfeedingSession,
    updateCaregivers,
    updateCompletedMilestone,
    updateFetalMeasurement,
    updateMilkFreshnessConfig,
    updateMilkStashItem,
    updateProfile,
  };
}
