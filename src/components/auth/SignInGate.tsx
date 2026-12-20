import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { signInWithEmail } from '../../lib/authSession';
import { authenticateUser, hasSitePassword as siteHasPassword, verifySitePassword } from '../../utils/authConfig';
import { adoptDatabaseSession } from '../../lib/familySession';

interface SignInGateProps {
  /** Called when the site password (the second way in) was accepted. */
  onSitePassword: () => void;
}

const fieldCls =
  'w-full pl-9 pr-10 py-2.5 rounded-xl border text-sm transition-all outline-hidden border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20';
const labelCls = 'block text-xs font-bold text-stone-700 dark:text-stone-300';

/**
 * The door of the app when email sign-in is switched on: email and password first, and the
 * site password below it as a second way in (when one is configured).
 */
export const SignInGate: React.FC<SignInGateProps> = ({ onSitePassword }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hasSitePassword = siteHasPassword();
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteOpen, setSiteOpen] = useState(false);
  const [sitePassword, setSitePassword] = useState('');
  const [showSitePassword, setShowSitePassword] = useState(false);
  const [siteError, setSiteError] = useState<string | null>(null);

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    const problem = await signInWithEmail(email, password);
    // On success the app opens by itself (the session listener in App.tsx).
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  const submitSitePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (siteBusy) return;
    setSiteError(null);
    setSiteBusy(true);
    const check = await verifySitePassword(sitePassword);
    setSiteBusy(false);
    if (check.isValid) {
      await adoptDatabaseSession(check.session);
      authenticateUser();
      onSitePassword();
    } else {
      setSiteError(
        check.error === 'That password is not correct.' ? 'That site password is not correct.' : check.error ?? 'Please try again.'
      );
    }
  };

  const errorBox = (text: string) => (
    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2">
      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
      <span>{text}</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-linear-to-b from-amber-50/70 via-stone-100 to-emerald-50/40 dark:from-stone-950 dark:via-stone-900 dark:to-stone-950 flex flex-col items-center justify-center p-4 sm:p-6 text-stone-900 dark:text-stone-100">
      <div className="w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-6 sm:p-8 space-y-5 relative overflow-hidden">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-linear-to-tr from-amber-500 via-rose-500 to-emerald-500 text-white shadow-md mx-auto mb-1">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-white tracking-tight">Sign in to BaebLove</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xs mx-auto leading-relaxed">
            Use the email and password the site owner gave you.
          </p>
        </div>

        <form onSubmit={submitEmail} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="sign-in-email" className={labelCls}>
              Email
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
                <Mail className="w-4 h-4" />
              </div>
              <input
                id="sign-in-email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@example.com"
                className={fieldCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sign-in-password" className={labelCls}>
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
                <KeyRound className="w-4 h-4" />
              </div>
              <input
                id="sign-in-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className={fieldCls}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && errorBox(error)}

          <button
            type="submit"
            disabled={busy || !email.trim() || !password}
            className="w-full py-3 px-4 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{busy ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        {hasSitePassword && (
          <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-3">
            {!siteOpen ? (
              <button
                type="button"
                onClick={() => setSiteOpen(true)}
                className="w-full h-11 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                <span>Use the site password instead</span>
              </button>
            ) : (
              <form onSubmit={submitSitePassword} className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="sign-in-site-password" className={labelCls}>
                    Site password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      id="sign-in-site-password"
                      type={showSitePassword ? 'text' : 'password'}
                      autoFocus
                      autoComplete="off"
                      value={sitePassword}
                      onChange={(e) => {
                        setSitePassword(e.target.value);
                        if (siteError) setSiteError(null);
                      }}
                      className={fieldCls}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSitePassword(!showSitePassword)}
                      className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 transition-colors"
                      aria-label={showSitePassword ? 'Hide site password' : 'Show site password'}
                    >
                      {showSitePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {siteError && errorBox(siteError)}
                <button
                  type="submit"
                  disabled={!sitePassword.trim() || siteBusy}
                  className="w-full h-11 px-4 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-bold hover:bg-stone-800 dark:hover:bg-white disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Open with the site password</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
