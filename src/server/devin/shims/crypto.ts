import { sha256 } from '@noble/hashes/sha2.js';

import { Buffer } from './buffer.ts';

const encoder = new TextEncoder();

export const createHash = (_algorithm: 'sha256') => {
  const state = sha256.create();
  const hash = {
    update: (text: string) => {
      state.update(encoder.encode(text));
      return hash;
    },
    digest: (encoding: 'hex' | 'base64url') => Buffer.from(state.digest()).toString(encoding),
  };
  return hash;
};

export const randomBytes = (length: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(length)));

export const randomUUID = () => crypto.randomUUID();
