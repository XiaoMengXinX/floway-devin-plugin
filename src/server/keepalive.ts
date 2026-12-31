import { DEVIN_KIND, PLUGIN_ID } from '../identity.ts';
import { type DevinConfig } from '../shared.ts';
import { compressChatMessage } from './devin/chat-message.ts';
import { _internal, promptSuggestion, type DevinKeep, type DevinPing } from './devin/magpie.generated.mjs';
import type { DevinFetcher, ServerBinding } from './devin/routes.ts';
import { getRepo } from '@floway-dev/gateway-repo';
import { resolveAuthenticatedApiKey } from '@floway-dev/gateway-runtime';
import { resolveControlPlaneFetcher } from '@floway-dev/upstream-control-plane';
import type { HttpHeaders } from '@floway-dev/pipeline';
import { getRuntimeKind } from '@floway-dev/platform';
import { priceRequest } from '@floway-dev/pricing';
import type { UpstreamModel, UpstreamSnapshot } from '@floway-dev/upstream';

const recordPing = async (keyId: string, upstreamId: string, model: UpstreamModel, ping: DevinPing): Promise<void> => {
  const { selector, rates } = priceRequest(model.pricing ?? null, {});
  const quantities = {
    input_tokens: ping.input,
    input_cache_read_tokens: ping.cacheRead,
    input_cache_write_tokens: ping.cacheWrite,
    output_tokens: ping.output,
  };
  await getRepo().usage.record({
    keyId,
    model: model.id,
    upstream: upstreamId,
    hour: new Date().toISOString().slice(0, 13),
    pricingSelector: selector,
    requests: 1,
    metrics: (Object.keys(quantities) as (keyof typeof quantities)[]).flatMap(metric => {
      const quantity = quantities[metric];
      return quantity ? [{ metric, quantity: String(quantity), unitPrice: rates?.[metric] ?? null }] : [];
    }),
  });
};

export interface KeepaliveInput {
  readonly config: DevinConfig;
  readonly upstream: UpstreamSnapshot;
  readonly model: UpstreamModel;
  readonly keyId: string;
  readonly headers: HttpHeaders;
  readonly request: object;
  readonly messages: boolean;
  readonly rawKey: string;
  readonly runtimeLocation: string;
  readonly binding: ServerBinding;
}

// A ping is a new billable request. Recheck its authorization and resolve the
// current proxy policy after the timer fires, independently of the first call.
const pingFetcher = (upstream: UpstreamSnapshot, keyId: string, rawKey: string, runtimeLocation: string, id: string): DevinFetcher =>
  async (url, init) => {
    const repo = getRepo();
    const [plugin, saved, auth] = await Promise.all([
      repo.plugins.getById(PLUGIN_ID),
      repo.upstreams.getById(upstream.id),
      resolveAuthenticatedApiKey(repo, rawKey),
    ]);
    init.signal?.throwIfAborted();
    if (!plugin?.enabled || plugin.serverStatus !== 'active' || !saved?.enabled || saved.kind !== DEVIN_KIND
      || saved.version !== upstream.version || !auth.ok || auth.apiKey.id !== keyId
      || (auth.apiKey.upstreamIds !== null && !auth.apiKey.upstreamIds.includes(upstream.id))) {
      _internal.stopKeepalive(id);
      throw new Error('Devin cache keepalive is no longer authorized');
    }
    const fetcher = await resolveControlPlaneFetcher({ override: saved.proxyFallbackList, runtimeLocation });
    return fetcher(url, await compressChatMessage(init));
  };

export const prepareKeepalive = (input: KeepaliveInput): DevinKeep | undefined => {
  const { config, upstream, model, keyId, rawKey, runtimeLocation, binding } = input;
  if (!config.cacheKeepalive || getRuntimeKind() !== 'node' || promptSuggestion(input.request)) return;

  const headers = new Headers(input.headers.flatMap(([name, value]) => (typeof value === 'string' ? [[name, value] as [string, string]] : [])));
  const id = [upstream.id, keyId, _internal.keepaliveKey(input.request, input.messages, headers)].join('\n');
  _internal.stopKeepalive(id);
  return {
    id,
    ..._internal.keepaliveSettings(),
    model: model.id,
    onSchedule: () => {
      binding.rebind(pingFetcher(upstream, keyId, rawKey, runtimeLocation, id));
      return binding.release;
    },
    report: result => {
      if (result.status !== 200) return;
      recordPing(keyId, upstream.id, model, result).catch((error: unknown) => {
        console.error(`Failed to record a Devin cache keepalive for ${upstream.id}:`, error);
      });
    },
  };
};
