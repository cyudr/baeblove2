import { formatDateWords } from './formatDate';

declare const __APP_VERSION__: string | undefined;
declare const __APP_COMMIT__: string | undefined;
declare const __APP_BUILT_ON__: string | undefined;

const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const commit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : '';
const builtOn = typeof __APP_BUILT_ON__ === 'string' ? __APP_BUILT_ON__ : '';

/** Which build this device is running, for example "Version 1.03.28 · built 26 December · 8aae855". */
export const APP_VERSION_LABEL = [
  `Version ${version || commit || 'local'}`,
  builtOn && `built ${formatDateWords(builtOn)}`,
  // The commit tells apart direct commits to main, which have no pull request number of their own.
  version && commit,
]
  .filter(Boolean)
  .join(' · ');
