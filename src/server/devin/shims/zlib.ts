export { gunzipSync } from 'fflate';

// Requests are compressed as they are sent (chat-message.ts): the platform's own
// compressor is asynchronous, and one in JavaScript takes tens of seconds for
// a long conversation in the interpreter Floway uses on Cloudflare.
export const gzipSync = (message: Uint8Array): Uint8Array => message;
