import React, { useState } from 'react';
import { CheckCircle2, KeyRound, LogOut } from 'lucide-react';
import { changeOwnPassword } from '../../../lib/authSession';

interface AccountCardProps {
  email: string;
  onSignOut: () => void;
  cardCls: string;
  subtleBtn: string;
  darkBtn: string;
}

/** Settings, Privacy: who is signed in on this device, sign out, and change own password. */
export const AccountCard: React.FC<AccountCardProps> = ({ email, onSignOut, cardCls, subtleBtn, darkBtn }) => {
  const [changing, setChanging] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const problem = await changeOwnPassword(newPassword);
    setBusy(false);
    if (problem) {
      setMessage({ ok: false, text: problem });
    } else {
      setMessage({ ok: true, text: 'Password changed.' });
      setNewPassword('');
      setChanging(false);
    }
  };

  return (
    <section className={`${cardCls} p-4 space-y-3`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-stone-900 dark:text-white">Signed in</div>
          <div className="text-xs text-stone-500 dark:text-stone-400 break-all">{email || 'Email sign-in'}</div>
        </div>
        <button type="button" onClick={onSignOut} className={`${subtleBtn} shrink-0`}>
          <LogOut className="w-4 h-4" />
          <span>Sign out</span>
        </button>
      </div>

      {changing ? (
        <form onSubmit={save} className="space-y-2">
          <label htmlFor="account-new-password" className="block text-xs font-bold text-stone-700 dark:text-stone-300">
            New password
          </label>
          <input
            id="account-new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full h-11 px-3 rounded-2xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm text-stone-900 dark:text-white outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setChanging(false);
                setNewPassword('');
                setMessage(null);
              }}
              className={subtleBtn}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy || !newPassword} className={darkBtn}>
              {busy ? 'Saving...' : 'Save password'}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setChanging(true);
            setMessage(null);
          }}
          className={`${subtleBtn} w-full`}
        >
          <KeyRound className="w-4 h-4" />
          <span>Change my password</span>
        </button>
      )}

      {message && (
        <div
          className={`text-xs flex items-center gap-1.5 ${
            message.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
          }`}
        >
          {message.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}
    </section>
  );
};
