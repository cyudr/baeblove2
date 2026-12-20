import { useEffect, useRef, useState } from 'react';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

/** One-click "Install" pill. Renders nothing when the app is installed or the browser can't install it. */
export function InstallAppButton({ className = '' }: { className?: string }) {
  const { mode, install, markInstalled } = useInstallPrompt();
  const [showHelp, setShowHelp] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showHelp) return;
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setShowHelp(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [showHelp]);

  if (!mode) return null;

  return (
    <div ref={wrapRef} className={className || 'relative'}>
      <button
        type="button"
        onClick={() => setShowHelp((v) => !v)}
        title="Install BaebLove on this device"
        className="px-2.5 py-1 text-[0.6875rem] font-bold rounded-full bg-white/85 hover:bg-white dark:bg-stone-800/85 dark:hover:bg-stone-800 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 shadow-2xs transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install app</span>
      </button>

      {showHelp && (
        <div
          role="dialog"
          aria-label="Install BaebLove"
          className="absolute right-0 top-full mt-2 w-60 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-3 shadow-lg text-xs text-stone-700 dark:text-stone-200 space-y-2 z-30"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-stone-900 dark:text-white">{mode === 'ios' ? 'Add to Home Screen' : 'Install BaebLove'}</span>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              aria-label="Close"
              className="bae-close -my-2 -mr-2 p-0.5 rounded-md text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {mode === 'ios' ? (
            <>
              <p className="flex items-center gap-1.5">
                <span>1. Tap</span>
                <Share className="w-3.5 h-3.5 text-sky-600" />
                <span className="font-semibold">Share</span>
                <span>in the browser bar</span>
              </p>
              <p className="flex items-center gap-1.5">
                <span>2. Choose</span>
                <SquarePlus className="w-3.5 h-3.5" />
                <span className="font-semibold">Add to Home Screen</span>
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowHelp(false);
                void install();
              }}
              className="w-full min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Install now
            </button>
          )}
          <button
            type="button"
            onClick={markInstalled}
            className="w-full min-h-10 px-3 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
          >
            {mode === 'ios' ? 'I have added it' : 'I have already installed it'}. Hide this button
          </button>
        </div>
      )}
    </div>
  );
}
