import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { fetchAutoBackupStatus, fetchBackupPhotos, runAutoBackupNow, type AutoBackupStatus } from '../../../lib/autoBackupClient';
import { formatDateWords } from '../../../utils/formatDate';

interface AutoBackupCardProps {
  subtleBtn: string;
}

const formatSize = (bytes: number | null) => {
  if (bytes == null) return '';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/**
 * Settings, Reports & backup, inside the Backup card: the daily backup the server makes by itself, with the date of
 * the latest one, a download and "Back up now". Hidden when the server is not set up for it.
 */
export const AutoBackupCard: React.FC<AutoBackupCardProps> = ({ subtleBtn }) => {
  const [status, setStatus] = useState<AutoBackupStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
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
  /** One zip with the latest records file and every photo copy. */
  const download = async () => {
    if (!latest?.url || downloading) return;
    setDownloading(true);
    setMessage(null);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const files = [{ path: latest.file, url: latest.url }, ...(await fetchBackupPhotos())];
      for (const f of files) {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error('A file could not be read.');
        zip.file(f.path, await res.arrayBuffer());
      }
      const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = latest.file.replace(/\.json\.gz$/, '.zip');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      const photos = files.length - 1;
      setMessage({ ok: true, text: photos > 0 ? `Downloaded with ${photos} ${photos === 1 ? 'photo' : 'photos'}.` : 'Downloaded.' });
    } catch {
      setMessage({ ok: false, text: 'The backup could not be downloaded. Please try again.' });
    }
    setDownloading(false);
  };
  return (
    <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-stone-800">
      <div>
        <h3 className="text-sm font-bold text-stone-900 dark:text-white">Automatic backup</h3>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Every night all records and Journal photos are saved in a private storage area. The newest 60 files are kept, and the first of each month. Download one now and then to keep a copy somewhere else.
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
        <button type="button" onClick={() => void download()} disabled={!latest?.url || downloading} className={subtleBtn}>
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Downloading…' : 'Download latest'}</span>
        </button>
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
