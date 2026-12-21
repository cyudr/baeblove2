import React from 'react';
import type {
  ChildProfile,
} from '../../../types';
import { AutoBackupCard } from './AutoBackupCard';
import {
  BookOpen,
  ChevronRight,
  Download,
  FileText,
  Upload,
} from 'lucide-react';

import { type SettingsSubTab } from '../settingsPages';

import {
  type ReportRange,
  Segmented,
  cardCls,
} from './settingsViewShared';

export interface SettingsReportsPageProps {
  activeProfile: ChildProfile | undefined;
  backupStatus: {
        ok: boolean;
        text: string;
    } | null;
  darkBtn: string;
  formulasSummary: string;
  onOpenExportModal: (tab?: 'report' | 'backup') => void;
  onOpenFormulaModal: () => void;
  queuedExport: {
        kind: 'zip';
        profile: ChildProfile;
    } | {
        kind: 'json';
    } | null;
  reportRange: ReportRange;
  reportStats: {
        fromLabel: string;
        weight: string;
        gain: string;
        feedsPerDay: string;
        milestones: string;
    } | null;
  requestBackupDownload: () => void;
  setIsImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setReportRange: React.Dispatch<React.SetStateAction<ReportRange>>;
  subTab: SettingsSubTab;
  subtleBtn: string;
}

/** Reports and backup page of Settings, moved out of SettingsAndProfilesView.tsx with its code unchanged. */
export const SettingsReportsPage: React.FC<SettingsReportsPageProps> = ({
  activeProfile,
  backupStatus,
  darkBtn,
  formulasSummary,
  onOpenExportModal,
  onOpenFormulaModal,
  queuedExport,
  reportRange,
  reportStats,
  requestBackupDownload,
  setIsImportOpen,
  setReportRange,
  subTab,
  subtleBtn,
}) => {
  return (
    <>
        {subTab === 'clinical' && (
          <div className="space-y-3">
            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <div className="text-xs font-bold text-amber-700 dark:text-amber-400">For the pediatrician</div>
                <h2 className="text-lg font-bold text-stone-900 dark:text-white">Visit summary</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Growth percentiles, checkups and milestones in one printable page.
                </p>
              </div>
              {reportStats && (
                <>
                  <Segmented
                    label="Summary period"
                    value={reportRange}
                    onChange={setReportRange}
                    options={[
                      { id: 'last-visit', label: 'Since last visit' },
                      { id: '30d', label: '30 days' },
                      { id: 'all', label: 'All' },
                    ]}
                  />
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/40 p-3 space-y-2">
                    <div className="text-xs text-stone-500 dark:text-stone-400">{reportStats.fromLabel}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { k: 'Latest weight', v: reportStats.weight },
                        { k: 'Weight change', v: reportStats.gain },
                        { k: 'Feeds per day', v: reportStats.feedsPerDay },
                        { k: 'Milestones', v: reportStats.milestones },
                      ].map((s) => (
                        <div key={s.k}>
                          <div className="text-xs text-stone-500 dark:text-stone-400">{s.k}</div>
                          <div className="font-mono tabular-nums text-base font-bold text-stone-900 dark:text-white">{s.v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={() => onOpenExportModal('report')}
                disabled={!activeProfile}
                className={`${darkBtn} w-full`}
              >
                <FileText className="w-4 h-4" />
                <span>Preview &amp; print</span>
              </button>
            </section>

            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-white">Backup</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Everything for all profiles as one JSON file. Spreadsheet export per child is under Family. Import
                  reads either one, or your own spreadsheet, and shows new, duplicate and conflicting rows before
                  adding anything.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={requestBackupDownload} disabled={queuedExport !== null} className={`${subtleBtn} border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300`}>
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
                <button type="button" onClick={() => setIsImportOpen(true)} className={subtleBtn}>
                  <Upload className="w-4 h-4" />
                  <span>Import…</span>
                </button>
              </div>
              {backupStatus && (
                <p
                  className={`text-xs font-semibold ${
                    backupStatus.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {backupStatus.text}
                </p>
              )}
            </section>

            <AutoBackupCard cardCls={cardCls} subtleBtn={subtleBtn} />

            <button
              type="button"
              onClick={onOpenFormulaModal}
              className={`${cardCls} w-full min-h-16 px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 cursor-pointer`}
            >
              <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm sm:text-base font-bold text-stone-900 dark:text-white">Formulas &amp; sources</span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">{formulasSummary}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
            </button>
          </div>
        )}
    </>
  );
};
