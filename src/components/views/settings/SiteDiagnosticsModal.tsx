import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, KeyRound, Lock, RefreshCw, Server, X, XCircle } from 'lucide-react';
import { hasSitePassword, verifySitePassword } from '../../../utils/authConfig';
import { checkDatabaseSession, checkRoutes, fetchDiagnostics, type DiagnosticItem } from '../../../lib/siteDiagnostics';
import { DatabaseCheckCard } from './DatabaseCheckCard';

type PartId = 'services' | 'env';

interface PartState {
  running: boolean;
  items: DiagnosticItem[] | null;
  failure: string | null;
  showDetails: boolean;
}

const EMPTY: PartState = { running: false, items: null, failure: null, showDetails: false };

const PARTS: Array<{ id: PartId; title: string; hint: string; icon: typeof Server }> = [
  { id: 'services', title: 'Site services', hint: 'Server routes, database, storage, Gemini and push. Health only.', icon: Server },
  { id: 'env', title: 'Settings keys', hint: 'Which keys exist in Vercel. Values are never read out.', icon: KeyRound },
];

const StateIcon: React.FC<{ state: DiagnosticItem['state'] }> = ({ state }) =>
  state === 'ok' ? (
    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
  ) : state === 'optional' ? (
    <span className="w-4 h-4 shrink-0 mt-0.5 flex items-center justify-center">
      <span className="w-2 h-2 rounded-full bg-stone-300 dark:bg-stone-600" />
    </span>
  ) : state === 'missing' ? (
    <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
  ) : (
    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
  );

const DiagnosticPart: React.FC<{
  title: string;
  hint: string;
  icon: typeof Server;
  state: PartState;
  onRun: () => void;
  onToggle: () => void;
}> = ({ title, hint, icon: Icon, state, onRun, onToggle }) => {
  const items = state.items ?? [];
  const bad = items.filter((i) => i.state === 'missing' || i.state === 'problem').length;
  const off = items.filter((i) => i.state === 'optional').length;
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">{title}</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">{hint}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={state.running}
          className="shrink-0 min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-stone-900 dark:bg-stone-100 dark:text-stone-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${state.running ? 'animate-spin' : ''}`} />
          {state.running ? 'Checking' : state.items ? 'Check again' : 'Run check'}
        </button>
      </div>

      {state.failure && (
        <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
          {state.failure}
        </div>
      )}

      {state.items && (
        <>
          <div
            className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
              bad > 0
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {bad > 0 ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            <span className="min-w-0">
              <span className="font-bold">
                {bad > 0 ? `${bad} ${bad === 1 ? 'item needs' : 'items need'} attention.` : 'Everything checked is healthy.'}
              </span>{' '}
              {items.length - bad - off} of {items.length} fine
              {off > 0 ? `, ${off} optional and not set up` : ''}.
            </span>
          </div>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={state.showDetails}
            className="w-full min-h-11 flex items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
          >
            <span>Details</span>
            <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${state.showDetails ? 'rotate-180' : ''}`} />
          </button>
          {state.showDetails && (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-y border-stone-100 dark:border-stone-800">
              {items.map((i) => (
                <li key={i.id} className="py-2 flex items-start gap-2">
                  <StateIcon state={i.state} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold font-mono text-stone-900 dark:text-white break-all">{i.label}</div>
                    <div className="text-xs text-stone-600 dark:text-stone-300 break-words">{i.note}</div>
                  </div>
                  {i.link && (
                    <a
                      href={i.link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 min-h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center"
                    >
                      {i.link.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};

/**
 * History tools → Site diagnostics: site services, settings keys and the database check,
 * run together or one part at a time. Opens behind the site password (the same `bae_Key`
 * password that unlocks the site); when no password is configured there is nothing to ask for.
 * The checks report existence and health only: no key value is read out, shown or logged.
 */
export const SiteDiagnosticsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const needsPassword = hasSitePassword();
  const [checking, setChecking] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [attempt, setAttempt] = useState('');
  const [wrong, setWrong] = useState(false);
  // Kept in memory only while the tool is open, to send with the server checks.
  const [password, setPassword] = useState('');
  const [parts, setParts] = useState<Record<PartId, PartState>>({ services: EMPTY, env: EMPTY });
  const [databaseRun, setDatabaseRun] = useState(0);

  // Ask again, and start clean, every time the tool is opened.
  useEffect(() => {
    if (isOpen) {
      setUnlocked(false);
      setAttempt('');
      setWrong(false);
      setPassword('');
      setParts({ services: EMPTY, env: EMPTY });
      setDatabaseRun(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;
  const open = unlocked || !needsPassword;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checking) return;
    setChecking(true);
    const check = await verifySitePassword(attempt);
    setChecking(false);
    if (check.isValid) {
      setPassword(attempt.trim());
      setUnlocked(true);
      setAttempt('');
    } else setWrong(true);
  };

  const patch = (id: PartId, next: Partial<PartState>) => setParts((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }));

  const runPart = async (id: PartId) => {
    patch(id, { running: true, failure: null });
    try {
      const fromServer = await fetchDiagnostics(id, password);
      const items = id === 'services' ? [await checkDatabaseSession(), ...(await checkRoutes()), ...fromServer] : fromServer;
      patch(id, { running: false, items });
    } catch (e) {
      // Without the server part, the route check still says what is deployed.
      const items = id === 'services' ? await checkRoutes() : null;
      patch(id, { running: false, items, failure: e instanceof Error ? e.message : 'The check could not run.' });
    }
  };

  const runAll = () => {
    void runPart('services');
    void runPart('env');
    setDatabaseRun((n) => n + 1);
  };

  const anyRunning = parts.services.running || parts.env.running;

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Site diagnostics"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bae-panel relative w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              {open ? <Activity className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Site diagnostics</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {open ? 'Reads only. No key value is shown, sent to this device or logged.' : 'Enter the site password to open this tool.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {open ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={runAll}
              disabled={anyRunning}
              className="w-full min-h-11 rounded-2xl text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${anyRunning ? 'animate-spin' : ''}`} />
              {anyRunning ? 'Checking' : 'Run all checks'}
            </button>
            {PARTS.map((p) => (
              <div key={p.id} className="pt-3 border-t border-stone-100 dark:border-stone-800">
                <DiagnosticPart
                  title={p.title}
                  hint={p.hint}
                  icon={p.icon}
                  state={parts[p.id]}
                  onRun={() => void runPart(p.id)}
                  onToggle={() => patch(p.id, { showDetails: !parts[p.id].showDetails })}
                />
              </div>
            ))}
            <div className="pt-3 border-t border-stone-100 dark:border-stone-800">
              <DatabaseCheckCard runSignal={databaseRun} />
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <input
              type="password"
              value={attempt}
              autoComplete="current-password"
              aria-label="Site password"
              placeholder="Site password"
              onChange={(e) => {
                setAttempt(e.target.value);
                setWrong(false);
              }}
              className="w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
            />
            {wrong && <p className="text-xs text-rose-700 dark:text-rose-300">That password is not correct.</p>}
            <button
              type="submit"
              className="w-full min-h-11 rounded-2xl text-sm font-bold text-white bg-stone-900 dark:bg-stone-100 dark:text-stone-900 cursor-pointer"
            >
              Open
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
