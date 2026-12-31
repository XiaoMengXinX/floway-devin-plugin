import { Hono } from 'hono';
import { z } from 'zod';

import { DEVIN_KIND } from '../identity.ts';
import { devinConfigSchema, type DevinConfig, type DevinState } from '../shared.ts';
import { AUTHORIZE, SIGNED_OUT, exchange } from './devin/magpie.generated.mjs';
import { withServer } from './devin/routes.ts';
import { refreshDevinUsage } from './usage.ts';
import { getRepo } from '@floway-dev/gateway-repo';
import {
  backgroundSchedulerFromContext,
  getRuntimeLocation,
  userFromContext,
  zValidator,
  type AuthVars,
  type CtxWithJson,
} from '@floway-dev/gateway-runtime';
import { createUpstreamRuntimeRepo } from '@floway-dev/upstream';
import {
  oauthAuthorizeUrlBody,
  recordOnlyBody,
  resolveControlPlaneFetcher,
  upstreamErrorMessage,
  upstreamRecordEnvelope,
  type UpstreamControlPlaneRouteDeps,
} from '@floway-dev/upstream-control-plane';

// Devin sends the browser back to a loopback address, as its CLI asks it to.
// Nothing listens there: the operator copies the address the browser lands on
// into the dashboard. The exchange has to name the same address.
const REDIRECT_URI = 'http://127.0.0.1:41739/callback';

const exchangeBody = z.object({
  record: upstreamRecordEnvelope,
  callback: z.object({ code: z.string().min(1), verifier: z.string().min(1) }),
});

// A new upstream has no key until this exchange gives it one.
const draftConfigSchema = devinConfigSchema.omit({ apiKey: true });

const buildAuthorizeUrl = (challenge: string, state: string): string =>
  `${AUTHORIZE}?${new URLSearchParams({
    redirect_uri: REDIRECT_URI,
    state,
    prompt: 'select_account',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    cli_pkce_marker: '1',
  }).toString()}`;

type RecordEnvelope = z.infer<typeof upstreamRecordEnvelope>;

export const createDevinRoutes = (deps: UpstreamControlPlaneRouteDeps) => {
  const recordError = async (c: Parameters<typeof userFromContext>[0], record: RecordEnvelope) => {
    const denied = await deps.fullUpstreamActionError(userFromContext(c), record.id);
    if (denied !== null) return denied;
    return record.kind === DEVIN_KIND ? null : { status: 400 as const, error: 'Upstream is not a Devin upstream' };
  };

  const fetcherFor = (request: Request, record: RecordEnvelope) => resolveControlPlaneFetcher({
    override: record.proxy_fallback_list,
    upstreamId: record.id || undefined,
    runtimeLocation: getRuntimeLocation(request),
  });

  const authorizeUrl = async (c: CtxWithJson<typeof oauthAuthorizeUrlBody>) => {
    const { record, challenge, state } = c.req.valid('json');
    const denied = await recordError(c, record);
    if (denied !== null) return c.json({ error: denied.error }, denied.status);
    return c.json({ authorize_url: buildAuthorizeUrl(challenge, state) });
  };

  const exchangeCode = async (c: CtxWithJson<typeof exchangeBody>) => {
    const { record, callback } = c.req.valid('json');
    const denied = await recordError(c, record);
    if (denied !== null) return c.json({ error: denied.error }, denied.status);

    let patch: { config: DevinConfig; state: DevinState };
    try {
      const fetcher = await fetcherFor(c.req.raw, record);
      const { key } = await withServer(fetcher, server => exchange(callback.code, callback.verifier, REDIRECT_URI, server));
      const state = await refreshDevinUsage('', key, fetcher, createUpstreamRuntimeRepo(getRepo()));
      if (state.error === SIGNED_OUT) return c.json({ error: SIGNED_OUT }, 400);
      patch = {
        config: { ...draftConfigSchema.parse(record.config), apiKey: key },
        state,
      };
    } catch (error) {
      return c.json({ error: upstreamErrorMessage(error) }, 400);
    }

    if (record.id !== '') {
      const previous = await getRepo().upstreams.getById(record.id);
      if (previous?.kind !== DEVIN_KIND) return c.json({ error: 'Upstream not found' }, 404);
      await deps.saveUpstream({
        previous,
        next: { ...previous, ...patch, updatedAt: new Date().toISOString() },
        refreshContext: { runtimeLocation: getRuntimeLocation(c.req.raw), scheduler: backgroundSchedulerFromContext(c) },
      });
    }
    return c.json({ patch });
  };

  const readUsage = async (c: CtxWithJson<typeof recordOnlyBody>) => {
    const { record } = c.req.valid('json');
    const denied = await recordError(c, record);
    if (denied !== null) return c.json({ error: denied.error }, denied.status);
    try {
      const { apiKey } = devinConfigSchema.parse(record.config);
      const state = await refreshDevinUsage(record.id, apiKey, await fetcherFor(c.req.raw, record), createUpstreamRuntimeRepo(getRepo()));
      return state.error === null ? c.json({ state }) : c.json({ error: state.error }, 502);
    } catch (error) {
      return c.json({ error: upstreamErrorMessage(error) }, 400);
    }
  };

  return new Hono<{ Variables: AuthVars }>()
    .post('/oauth/authorize-url', zValidator('json', oauthAuthorizeUrlBody), authorizeUrl)
    .post('/oauth/exchange', zValidator('json', exchangeBody), exchangeCode)
    .post('/usage', zValidator('json', recordOnlyBody), readUsage);
};

export type DevinRoutes = ReturnType<typeof createDevinRoutes>;
