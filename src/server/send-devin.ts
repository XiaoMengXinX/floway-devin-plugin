import { DEVIN_KIND } from '../identity.ts';
import { devinConfigSchema } from '../shared.ts';
import { compressChatMessage, describeChatMessage } from './devin/chat-message.ts';
import { _internal } from './devin/magpie.generated.mjs';
import { bindServer, type DevinFetcher } from './devin/routes.ts';
import { prepareKeepalive } from './keepalive.ts';
import type { DevinUpstreamData } from './models.ts';
import type { GatewayServices } from '@floway-dev/gateway-data-plane/pipeline-stages';
import { isFailoverTransportError, type Fetcher } from '@floway-dev/http';
import { isBase64ImageDataUrl } from '@floway-dev/protocols/common';
import { unspillAllLazyText } from '@floway-dev/json-shared';
import {
  carryResources,
  createStream,
  defineTerminal,
  err,
  headersFromWebHeaders,
  ok,
  optional,
  required,
  secret,
  service,
  type HttpHeaders,
  type Result,
} from '@floway-dev/pipeline';
import {
  createSnapshotConfigReader,
  PROTOCOL_OPS,
  type HttpCapture,
  type HttpTransportFailure,
  type OutboundHttpResponse,
  type ProtocolOpMap,
  type UpstreamModel,
  type UpstreamServices,
  type UpstreamSnapshot,
} from '@floway-dev/upstream';

type DevinServices = UpstreamServices & Partial<Pick<GatewayServices, 'auth' | 'runtimeLocation'>>;

type DevinOp = 'openaiChatCompletions' | 'anthropicMessages';

const readConfig = createSnapshotConfigReader(DEVIN_KIND, config => devinConfigSchema.parse(config));

const ANSWER = { openaiChatCompletions: _internal.complete, anthropicMessages: _internal.completeMessages };

// Devin answers a conversation that ends with the assistant's words as if the
// user had asked it to go on, so a prefill is turned away instead.
const PREFILL_ERROR = 'The conversation must end with a user message or a tool result; assistant prefill is not supported.';

const unsupportedImage = (content: unknown): boolean => Array.isArray(content) && content.some(block => {
  if (block.type === 'image_url') {
    const url = typeof block.image_url === 'string' ? block.image_url : block.image_url.url;
    return !isBase64ImageDataUrl(url);
  }
  if (block.type === 'image') return block.source.type !== 'base64';
  return block.type === 'tool_result' && unsupportedImage(block.content);
});

const invalidRequest = (op: DevinOp, message: string): Response => {
  const error = { type: 'invalid_request_error', message };
  return Response.json(op === 'anthropicMessages' ? { type: 'error', error } : { error }, { status: 400 });
};

const aborted = (signal: AbortSignal): HttpTransportFailure => ({ kind: 'aborted', reason: signal.reason });

interface Wire {
  readonly close: (reason?: unknown) => void;
}

// The log shows the message as JSON; `x-devin-wire-content-type` says what was sent.
const capturedHeaders = (headers: Record<string, string>): HttpHeaders => Object.entries(headers).map(([name, value]) => {
  switch (name.toLowerCase()) {
  case 'authorization': return [name, secret(value)] as const;
  case 'content-type': return ['x-devin-wire-content-type', value] as const;
  default: return [name, value] as const;
  }
}).concat([['content-type', 'application/json']]);

// Passes a reply's bytes on while recording them. magpie stops reading at the
// stream's end frame, so the reply is closed by the caller rather than at EOF.
const recordReply = (response: Response, recorder: ReturnType<HttpCapture> | undefined): { response: Response; wire: Wire } => {
  recorder?.recordResponse({ status: response.status, headers: headersFromWebHeaders(response.headers) });
  const reader = response.body?.getReader();
  let open = true;
  const settle = (record: () => void): void => {
    if (!open) return;
    open = false;
    record();
  };
  const wire: Wire = {
    close: reason => settle(() => {
      if (reason === undefined) recorder?.finish();
      else recorder?.cancel(reason);
      void reader?.cancel(reason).catch(() => {});
    }),
  };
  if (reader === undefined) {
    wire.close();
    return { response, wire };
  }
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          settle(() => recorder?.finish());
          controller.close();
          return;
        }
        recorder?.recordChunk(value);
        controller.enqueue(value);
      } catch (error) {
        settle(() => recorder?.fail(error));
        controller.error(error);
      }
    },
    cancel: reason => wire.close(reason),
  });
  return { response: new Response(body, { status: response.status, headers: response.headers }), wire };
};

// One attempt's requests to Devin. magpie sends a second one when Devin
// refuses a thinking signature, after it is done with the first.
const createDial = (fetcher: Fetcher, upstreamId: string, capture: HttpCapture | undefined) => {
  let wire: Wire | null = null;
  let failure: unknown;
  let startedAt: number | undefined;
  return {
    fetcher: (async (url, init) => {
      wire?.close();
      wire = null;
      const recorder = capture?.({
        upstreamId,
        url,
        method: 'POST',
        headers: capturedHeaders(init.headers),
        body: describeChatMessage(init.body as Uint8Array),
      });
      const request = await compressChatMessage(init);
      startedAt ??= performance.now();
      let response: Response;
      try {
        response = await fetcher(url, request);
      } catch (error) {
        recorder?.fail(error);
        failure = error;
        throw error;
      }
      const recorded = recordReply(response, recorder);
      wire = recorded.wire;
      return recorded.response;
    }) satisfies DevinFetcher,
    close: (reason?: unknown) => wire?.close(reason),
    // What the transport threw, which magpie words as a 502.
    get failure() { return failure; },
    get startedAt() { return startedAt === undefined ? {} : { 'outbound.dialStartedAt': startedAt }; },
  };
};

// Sends the operation through magpie's Devin client and gives its reply as the
// raw HTTP response of an API that speaks the operation's own protocol.
export const createSendDevinStage = <Op extends DevinOp>(op: Op) => defineTerminal({
  name: `devin:${PROTOCOL_OPS[op].slug}:send`,
  services: service<DevinServices>(),
  request: {
    upstream: required<UpstreamSnapshot>(),
    model: required<UpstreamModel>(),
    payload: required<ProtocolOpMap[Op]['request']['payload']>(),
    'inbound.http.headers': required<HttpHeaders>(),
  },
  response: {
    'outbound.http.response': required<Result<OutboundHttpResponse, HttpTransportFailure>>(),
    'outbound.dialStartedAt': optional<number>(),
  },
  execute: async (req, scope) => {
    const { services, signal } = scope;
    const config = readConfig(req.upstream);
    const { family } = req.model.upstreamData as DevinUpstreamData;
    const payload = await unspillAllLazyText(req.payload, services.fileStore);
    if (signal.aborted) return { 'outbound.http.response': err(aborted(signal)) };

    const fetcher = services.http.fetcher(req.upstream);
    const dial = createDial(fetcher, req.upstream.id, services.http.capture);
    const retention = services.attemptRetention;

    const request = { ...payload, model: req.model.upstreamModelId, stream: true };
    const binding = bindServer(dial.fetcher);
    let reply: Response;
    try {
      if (payload.messages.at(-1)?.role === 'assistant') {
        reply = invalidRequest(op, PREFILL_ERROR);
      } else if (payload.messages.some(message => unsupportedImage(message.content))) {
        reply = invalidRequest(op, 'Devin requires inline base64 images.');
      } else {
        const keep = services.auth && services.runtimeLocation !== undefined ? prepareKeepalive({
          config,
          upstream: req.upstream,
          model: req.model,
          keyId: services.auth.apiKey.id,
          rawKey: services.auth.apiKey.key,
          runtimeLocation: services.runtimeLocation,
          headers: req['inbound.http.headers'],
          request,
          messages: op === 'anthropicMessages',
          binding,
        }) : undefined;
        retention?.arm();
        reply = await ANSWER[op]({ key: config.apiKey, server: binding.server, families: [family], noted: false, keep }, request, signal);
      }
    } catch (error) {
      dial.close(error);
      retention?.disarm();
      if (signal.aborted) return { 'outbound.http.response': err(aborted(signal)), ...dial.startedAt };
      throw error;
    } finally {
      // magpie has sent the request and any retries. A timer can rebind its
      // URL later, when the stream delivers the final usage event.
      binding.releaseRequest();
    }

    const { startedAt } = dial;
    if (!reply.ok) {
      dial.close();
      retention?.disarm();
      if (signal.aborted) return { 'outbound.http.response': err(aborted(signal)), ...startedAt };
      if (isFailoverTransportError(dial.failure)) return { 'outbound.http.response': err({ kind: 'transport', error: dial.failure }), ...startedAt };
    }

    const head = { status: reply.status, headers: [['content-type', reply.headers.get('content-type')!]] as HttpHeaders };
    const reader = reply.body!.getReader();
    const cancel = (reason?: unknown): void => {
      dial.close(reason ?? new Error('The reply was discarded'));
      void reader.cancel(reason).catch(() => {});
    };
    const body = createStream<Result<Uint8Array, HttpTransportFailure>>(scope, producer => (async function* () {
      const onAbort = (): void => cancel(producer.signal.reason);
      producer.signal.addEventListener('abort', onAbort, { once: true });
      if (producer.signal.aborted) onAbort();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (producer.signal.aborted) {
            yield err(aborted(producer.signal));
            return;
          }
          if (done) {
            dial.close();
            return;
          }
          yield ok(value);
        }
      } finally {
        producer.signal.removeEventListener('abort', onAbort);
        cancel();
      }
    })(), { onDisposeUnopened: () => cancel() });

    return { 'outbound.http.response': carryResources(ok({ head, body }), body), ...startedAt };
  },
});
