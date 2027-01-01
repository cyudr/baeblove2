import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  /** What failed, in the user's words: "Routine", "baeblove". */
  area: string;
  /** Full screen (nothing else is left to show) instead of a card inside the page. */
  fullScreen?: boolean;
  /** Shown above the message, so the other sub tabs stay in reach. */
  subTabs?: React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/**
 * Keeps one broken screen from blanking the whole app. When something inside throws while
 * drawing, this shows a short message with Try again and Reload; the tab bar and the other
 * tabs keep working. Give it a `key` (the tab id) so moving to another tab starts clean.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[${this.props.area}] could not be shown:`, error, info.componentStack);
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    const card = (
      <div
        role="alert"
        className="mx-auto mt-6 max-w-md rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 text-center space-y-3 shadow-sm"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-stone-900 dark:text-white">{this.props.area} hit a problem</h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
          Your records are safe. Try again, or reload the app.
          {this.props.fullScreen ? '' : ' The other tabs still work.'}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => this.setState({ failed: false })}
            className="min-h-11 rounded-2xl border border-stone-300 dark:border-stone-700 px-4 text-sm font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 inline-flex items-center gap-2 rounded-2xl bg-emerald-700 px-4 text-sm font-bold text-white cursor-pointer"
          >
            <RotateCw className="h-4 w-4" />
            Reload
          </button>
        </div>
      </div>
    );
    if (!this.props.fullScreen) return <>{this.props.subTabs}{card}</>;
    return <div className="min-h-screen bg-stone-100 dark:bg-stone-950 p-4 flex items-start justify-center">{card}</div>;
  }
}
