import React, { useEffect, useState } from 'react';
import { Database, CheckCircle2, AlertTriangle, XCircle, ChevronDown, Copy, RefreshCw, Lock, X } from 'lucide-react';
import { getConfiguredPasswords, validatePassword } from '../../../utils/authConfig';
import { runSchemaCheck, type SchemaCheckResult, type TableResult } from '../../../lib/schemaCheck';

const issueCount = (t: TableResult) =>
  !t.exists || t.error ? 1 : t.columns.filter((c) => c.status === 'missing' || c.status === 'type-mismatch').length;

/**
 * Settings → Data and History: checks the Supabase connection and compares every table,
 * column and data type with supabase/schema.sql. Read-only; any fix is SQL the owner runs.
 */
export const DatabaseCheckCard: React.FC = () => {
  const [result, setResult] = useState<SchemaCheckResult | null>(null);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [openTable, setOpenTable] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const run = async () => {
    setRunning(true);
    setFailure(null);
    setCopied(false);
    setShowDetails(false);
    try {
      setResult(await runSchemaCheck());
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'The check could not run.');
    }
    setRunning(false);
  };

  const copySql = async () => {
    if (!result?.fixSql) return;
    try {
      await navigator.clipboard.writeText(result.fixSql);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const problems = result ? result.tables.reduce((n, t) => n + issueCount(t), 0) : 0;
  const unknownTypes = result
    ? result.tables.reduce((n, t) => n + t.columns.filter((c) => c.status === 'type-unknown').length, 0)
    : 0;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">Database check</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Connection, tables, columns and data types. Reads only, changes nothing.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="shrink-0 min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-stone-900 dark:bg-stone-100 dark:text-stone-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Checking' : result ? 'Check again' : 'Run check'}
        </button>
      </div>

      {failure && (
        <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
          {failure}
        </div>
      )}

      {result && (
        <div className="space-y-2.5">
          <div
            className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
              !result.connected
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                : problems > 0
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {!result.connected ? (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : problems > 0 ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="min-w-0">
              {!result.connected ? (
                <>Not connected. {result.connectionError}</>
              ) : (
                <>
                  <span className="font-bold">
                    Connected{result.latencyMs !== null ? ` (${result.latencyMs} ms)` : ''}.
                  </span>{' '}
                  {problems === 0
                    ? `All ${result.tables.length} tables match what the app expects.`
                    : `${problems} ${problems === 1 ? 'item needs' : 'items need'} attention.`}{' '}
                  {result.exactTypes
                    ? 'Data types were read from the database.'
                    : 'This database does not share its type list with the app, so data types were judged from a few saved rows per table.'}
                  {unknownTypes > 0
                    ? ` ${unknownTypes} ${unknownTypes === 1 ? 'column has' : 'columns have'} no saved value to judge yet.`
                    : ''}
                </>
              )}
            </span>
          </div>

          {result.connected && (
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              className="w-full min-h-11 flex items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
            >
              <span>Details for each table</span>
              <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
            </button>
          )}

          {result.connected && showDetails && (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-y border-stone-100 dark:border-stone-800">
              {result.tables.map((t) => {
                const issues = issueCount(t);
                const isOpen = openTable === t.name;
                return (
                  <li key={t.name}>
                    <button
                      type="button"
                      onClick={() => setOpenTable(isOpen ? null : t.name)}
                      aria-expanded={isOpen}
                      className="w-full min-h-11 flex items-center gap-2 text-left cursor-pointer"
                    >
                      {issues > 0 ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      <span className="min-w-0 flex-1 text-xs font-bold font-mono text-stone-900 dark:text-white break-all">
                        {t.name}
                      </span>
                      <span className="shrink-0 text-xs text-stone-600 dark:text-stone-300">
                        {!t.exists
                          ? 'Table missing'
                          : t.error
                            ? 'Could not read'
                            : t.isPrivate
                              ? 'Private, server only'
                              : issues > 0
                                ? `${issues} to fix`
                              : `${t.columns.length} columns match`}
                      </span>
                      <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className="pb-2.5 space-y-1.5">
                        {!t.exists && (
                          <p className="text-xs text-stone-600 dark:text-stone-300">
                            This table is not in the database. Run supabase/schema.sql in the Supabase SQL Editor; it
                            only creates what is missing.
                          </p>
                        )}
                        {t.isPrivate && (
                          <p className="text-xs text-stone-600 dark:text-stone-300">
                            Only the server can read this table, so its columns are not checked from here.
                          </p>
                        )}
                        {t.error && <p className="text-xs text-rose-700 dark:text-rose-300 break-words">{t.error}</p>}
                        {t.columns.map((c) => (
                          <div key={c.name} className="flex items-start gap-2 text-xs">
                            <span
                              className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                                c.status === 'ok'
                                  ? 'bg-emerald-500'
                                  : c.status === 'type-unknown'
                                    ? 'bg-stone-300 dark:bg-stone-600'
                                    : 'bg-amber-500'
                              }`}
                            />
                            <span className="min-w-0 flex-1 font-mono text-stone-900 dark:text-white break-all">{c.name}</span>
                            <span className="shrink-0 max-w-[55%] text-right text-stone-600 dark:text-stone-300">
                              {c.status === 'missing'
                                ? `Missing (expects ${c.expectedType})`
                                : c.status === 'type-mismatch'
                                  ? `Is ${c.actualType}, expects ${c.expectedType}`
                                  : c.status === 'type-unknown'
                                    ? `${c.expectedType} (no value to judge)`
                                    : c.expectedType}
                            </span>
                          </div>
                        ))}
                        {t.extraColumns.length > 0 && (
                          <p className="text-xs text-stone-500 dark:text-stone-400 break-words">
                            Also in the database, not used by this check: {t.extraColumns.join(', ')}.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {result.fixSql && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-900 dark:text-white">SQL for the missing columns</div>
                <button
                  type="button"
                  onClick={() => void copySql()}
                  className="min-h-9 px-2.5 rounded-lg text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-800 dark:text-stone-100 whitespace-pre-wrap break-words">
                {result.fixSql}
              </pre>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Paste it in the Supabase SQL Editor. It only adds empty columns; no existing data is changed.
              </p>
            </div>
          )}
          {problems > 0 && result.tables.some((t) => t.columns.some((c) => c.status === 'type-mismatch')) && (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              A different data type is reported only. Changing a column type can rewrite saved data, so no SQL is
              offered for it.
            </p>
          )}
        </div>
      )}
    </section>
  );
};

/**
 * History tools → Database check. Opens behind the site password (the same `bae_Key`
 * password that unlocks the site); when no password is configured there is nothing to ask for.
 */
export const DatabaseCheckModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const needsPassword = getConfiguredPasswords().length > 0;
  const [unlocked, setUnlocked] = useState(false);
  const [attempt, setAttempt] = useState('');
  const [wrong, setWrong] = useState(false);

  // Ask again every time the tool is opened.
  useEffect(() => {
    if (isOpen) {
      setUnlocked(false);
      setAttempt('');
      setWrong(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;
  const open = unlocked || !needsPassword;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validatePassword(attempt)) {
      setUnlocked(true);
      setAttempt('');
    } else setWrong(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Database check"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bae-panel relative w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 space-y-3"
      >
        <div className="flex justify-end -mb-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {open ? (
          <DatabaseCheckCard />
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-stone-900 dark:text-white">Database check</h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">Enter the site password to open this tool.</p>
              </div>
            </div>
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
