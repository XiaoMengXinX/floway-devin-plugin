import { unavailable } from './unavailable.ts';

const rejected = (name: string) => {
  const fail = unavailable(`node:fs/promises ${name}`);
  return async (..._args: unknown[]) => fail();
};

export const mkdir = rejected('mkdir');
export const readdir = rejected('readdir');
export const readFile = rejected('readFile');
export const rename = rejected('rename');
export const rm = rejected('rm');
export const stat = rejected('stat');
export const unlink = rejected('unlink');
export const writeFile = rejected('writeFile');
