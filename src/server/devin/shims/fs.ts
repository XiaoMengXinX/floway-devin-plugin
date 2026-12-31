import { unavailable } from './unavailable.ts';

export const existsSync = () => false;
export const readFileSync = unavailable('node:fs readFileSync');
export const realpathSync = unavailable('node:fs realpathSync');
export const statSync = unavailable('node:fs statSync');
