import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { fetchAutoBackupStatus, runAutoBackupNow, type AutoBackupStatus } from '../../../lib/autoBackupClient';
import { formatDateWords } from '../../../utils/formatDate';

interface AutoBackupCardProps {
  subtleBtn: string;
}

const formatSize = (bytes: number | null) => {
  if (bytes == null) return '';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/**
 * Settings, Reports & backup, inside the Backup card: the weekly backup the server makes by itself, with the date of
 * the latest one, a download and "Back up now". Hidden when the server is not set up for it.
 */
export const AutoBackupCard: React.FC<AutoBackupCardProps> = ({ subtleBtn }) => {
  const [status, setStatus] = useState<AutoBackupStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => setStatus(await fetchAutoBackupStatus()), []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!status?.configured) return null;

  const backUpNow = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const problem = await runAutoBackupNow();
    await load();
    setBusy(false);
    setMessage(problem ? { ok: false, text: problem } : { ok: true, text: 'Backup saved.' });
  };

  const latest = status.latest;
  return (
    <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-stone-800">
      <div>
        <h3 className="text-sm font-bold text-stone-900 dark:text-white">Automatic backup</h3>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Once a week the whole database is saved as one file in a private storage area. The newest 60 are kept.
        </p>
      </div>
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/40 p-3">
        <div className="text-xs text-stone-500 dark:text-stone-400">Latest backup</div>
        <div className="text-sm font-bold text-stone-900 dark:text-white">
          {latest ? formatDateWords(latest.date) : 'None yet'}
        </div>
        {latest && (
          <div className="text-xs text-stone-500 dark:text-stone-400">
            {[formatSize(latest.bytes), `${status.count} kept`].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={backUpNow} disabled={busy} className={subtleBtn}>
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          <span>{busy ? 'Backing up…' : 'Back up now'}</span>
        </button>
        {latest?.url ? (
          <a href={latest.url} download={latest.file} className={subtleBtn}>
            <Download className="w-4 h-4" />
            <span>Download latest</span>
          </a>
        ) : (
          <button type="button" disabled className={subtleBtn}>
            <Download className="w-4 h-4" />
            <span>Download latest</span>
          </button>
        )}
      </div>
      {(message || status.error) && (
        <p
          className={`text-xs font-semibold ${
            message?.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
          }`}
          role="status"
        >
          {message?.text ?? status.error}
        </p>
      )}
    </div>
  );
};
