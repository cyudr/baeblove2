/**
 * Confetti for small celebrations. The confetti code is downloaded the first time it is
 * needed, so it is not part of the file the app starts with. A failure is never shown: the
 * action it celebrates has already been saved.
 */
type ConfettiOptions = import('canvas-confetti').Options;

export function celebrate(options: ConfettiOptions): void {
  void import('canvas-confetti')
    .then((mod) => mod.default(options))
    .catch((err) => console.warn('Confetti could not run:', err));
}
