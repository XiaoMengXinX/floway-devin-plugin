import { decodeForgivingBase64, decodeHex, encodeBase64, encodeBase64url, encodeHex } from '@floway-dev/json-shared';

type Encoding = 'utf8' | 'latin1' | 'hex' | 'base64' | 'base64url';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class Bytes extends Uint8Array {
  override toString(encoding: Encoding = 'utf8', start = 0, end = this.length): string {
    const part = new Uint8Array(this.buffer, this.byteOffset, this.length).subarray(start, end);
    switch (encoding) {
    case 'utf8': return decoder.decode(part);
    case 'latin1': return String.fromCharCode(...part);
    case 'hex': return encodeHex(part);
    case 'base64': return encodeBase64(part);
    case 'base64url': return encodeBase64url(part);
    }
  }
}

// Node takes either alphabet and skips what isn't base64, and magpie relies on
// it: it decodes any `dv_`/`dx_` tool call id a client sends to see whether the
// id is one of its own.
const decodeBase64 = (text: string): Uint8Array => {
  const symbols = text.replace(/=.*$/s, '').replaceAll('-', '+').replaceAll('_', '/').replace(/[^A-Za-z0-9+/]/g, '');
  return decodeForgivingBase64(symbols.length % 4 === 1 ? symbols.slice(0, -1) : symbols);
};

const decode = (text: string, encoding: Encoding): Uint8Array => {
  switch (encoding) {
  case 'utf8': return encoder.encode(text);
  case 'hex': return decodeHex(text);
  case 'base64':
  case 'base64url': return decodeBase64(text);
  case 'latin1': throw new Error('Decoding latin1 is not supported');
  }
};

const from = (value: string | ArrayLike<number>, encoding: Encoding = 'utf8'): Bytes =>
  new Bytes(typeof value === 'string' ? decode(value, encoding) : value);

const concat = (parts: readonly Uint8Array[]): Bytes => {
  const out = new Bytes(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const byteLength = (text: string): number => encoder.encode(text).length;

export const Buffer = { from, concat, byteLength };
