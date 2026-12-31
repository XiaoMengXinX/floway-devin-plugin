import { _internal } from './magpie.generated.mjs';
import type { DevinRequestInit } from './routes.ts';

// A GetChatMessage body is one Connect frame: a flags byte, the message's
// length and the message.
const FRAME_HEAD = 5;

const gzipFrame = async (frame: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => {
  const compressed = new Blob([frame.subarray(FRAME_HEAD)]).stream().pipeThrough(new CompressionStream('gzip'));
  const message = new Uint8Array(await new Response(compressed).arrayBuffer());
  const out = new Uint8Array(FRAME_HEAD + message.length);
  out[0] = frame[0]!;
  new DataView(out.buffer).setUint32(1, message.length);
  out.set(message, FRAME_HEAD);
  return out;
};

// magpie marks a large message as gzipped and leaves the compression to here
// (shims/zlib.ts).
export const compressChatMessage = async (init: DevinRequestInit): Promise<DevinRequestInit> =>
  init.headers['Connect-Content-Encoding'] === 'gzip' && typeof init.body !== 'string'
    ? { ...init, body: await gzipFrame(init.body) }
    : init;

const decoder = new TextDecoder();
const ROLES: Record<number, string> = { 1: 'user', 2: 'assistant', 4: 'tool' };

const read = (message: Uint8Array) => {
  const fields = _internal.fields(message);
  const all = (num: number): Uint8Array[] => fields.flatMap(field => (field.num === num && field.data !== null ? [field.data] : []));
  const text = (num: number): string | undefined => {
    const [data] = all(num);
    return data === undefined ? undefined : decoder.decode(data);
  };
  const int = (num: number): number | undefined => fields.find(field => field.num === num && field.wire === 0)?.n;
  return { all, text, int };
};

const some = <T>(items: T[]): T[] | undefined => (items.length > 0 ? items : undefined);

const readPrompt = (data: Uint8Array) => {
  const prompt = read(data);
  const role = prompt.int(2) ?? 0;
  return {
    role: ROLES[role] ?? role,
    text: prompt.text(3),
    tool_calls: some(prompt.all(6).map(read).map(call => ({ id: call.text(1), name: call.text(2), arguments: call.text(3) }))),
    tool_call_id: prompt.text(7),
    cache: prompt.all(8).length > 0 ? 'ephemeral' : undefined,
    images: some(prompt.all(10).map(read).map(image => ({ type: image.text(2), data: image.text(1) }))),
    thinking: prompt.text(11),
    signature: prompt.text(12),
    signature_type: prompt.text(18),
    signature_model: prompt.text(22),
  };
};

// The message as JSON for the request log, without its client metadata (field
// 1), which holds the account's token. Field numbers are those magpie's
// encodeRequest and encodeMsg write.
export const describeChatMessage = (frame: Uint8Array): Uint8Array<ArrayBuffer> => {
  const message = read(frame.subarray(FRAME_HEAD));
  const [sampling] = message.all(8);
  return new TextEncoder().encode(JSON.stringify({
    model: message.text(21),
    max_tokens: sampling === undefined ? undefined : read(sampling).int(2),
    prompts: message.all(3).map(readPrompt),
    tools: some(message.all(10).map(read).map(tool => ({ name: tool.text(1), description: tool.text(2), schema: tool.text(3) }))),
  }));
};
