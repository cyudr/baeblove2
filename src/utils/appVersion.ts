import { formatDateWords } from './formatDate';

declare const __APP_VERSION__: string | undefined;
declare const __APP_COMMIT__: string | undefined;
declare const __APP_BUILT_ON__: string | undefined;

const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const commit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : '';
const builtOn = typeof __APP_BUILT_ON__ === 'string' ? __APP_BUILT_ON__ : '';

/** The released version this device runs, such as 1.4.2; '' in a preview or a build without one. */
export const APP_VERSION = /^\d+\.\d+\.\d+$/.test(version) ? version : '';

/** Which build this device is running, for example "Version 1.4.2 · built 26 December". */
export const APP_VERSION_LABEL = `Version ${version || commit || 'local'}${builtOn ? ` · built ${formatDateWords(builtOn)}` : ''}`;
