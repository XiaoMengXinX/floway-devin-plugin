import { unavailable } from './unavailable.ts';

export const join = (...parts: string[]) => parts.filter(Boolean).join('/').replace(/\/+/g, '/');
export const isAbsolute = unavailable('node:path isAbsolute');
export const relative = unavailable('node:path relative');
export const resolve = unavailable('node:path resolve');
