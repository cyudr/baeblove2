import { formatDateWords } from './formatDate';

declare const __APP_COMMIT__: string | undefined;
declare const __APP_BUILT_ON__: string | undefined;

const commit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : '';
const builtOn = typeof __APP_BUILT_ON__ === 'string' ? __APP_BUILT_ON__ : '';

/** Which build this device is running, for example "Version 8aae855 · built 17 December". */
export const APP_VERSION_LABEL = `Version ${commit || 'local'}${builtOn ? ` · built ${formatDateWords(builtOn)}` : ''}`;
