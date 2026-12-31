import { DEVIN_KIND } from '../identity.ts';
import { devinConfigSchema, devinStateSchema, type DevinObservation, type DevinState, type DevinUsageWindow } from '../shared.ts';
import { _internal, usage, type DevinUsageWindow as MagpieWindow } from './devin/magpie.generated.mjs';
import { withServer } from './devin/routes.ts';
import type { Fetcher } from '@floway-dev/http';
import {
  recordUpstreamMetrics,
  runScheduledUsageRefresh,
  type UpstreamRecord,
  type UpstreamRuntimeRepo,
  type UpstreamScheduledOptions,
} from '@floway-dev/upstream';

const WINDOW_IDS: Record<string, DevinUsageWindow['id']> = { '1 day': 'daily', '7 days': 'weekly', ACUs: 'acu' };

const readWindow = ({ name, used, resetsAt, display }: MagpieWindow): DevinUsageWindow[] => {
  const id = WINDOW_IDS[name];
  if (id === undefined || used === undefined) return [];
  return [{
    id,
    usedPercent: used,
    resetsAt: resetsAt === undefined ? null : new Date(typeof resetsAt === 'number' ? resetsAt * 1000 : resetsAt).toISOString(),
    amount: display ?? null,
  }];
};

export const observeDevinAccount = async (apiKey: string, fetcher: Fetcher): Promise<DevinObservation> => {
  let account: DevinObservation['account'] = null;
  const result = await withServer(fetcher, async server => {
    // usage() asks for the model list in the background when it has none.
    await _internal.configsFor(apiKey, server);
    return await usage(apiKey, server, status => {
      const who = _internal.whoOfStatus(status);
      if (who !== undefined) account = { name: who.user, plan: who.plan };
    });
  });
  if (result.error !== undefined) throw new Error(result.error);
  return { fetchedAt: Date.now(), account, windows: result.windows.flatMap(readWindow), balance: result.balance ?? null };
};

const errorMessage = (error: unknown, key: string): string =>
  (error instanceof Error ? error.message : String(error)).replaceAll(key, '[redacted]');

const isSavedKey = (record: UpstreamRecord | null, apiKey: string): boolean =>
  record?.kind === DEVIN_KIND && devinConfigSchema.parse(record.config).apiKey === apiKey;

// Reads the account and keeps what came of it on the upstream, unless the
// upstream isn't saved with this key.
export const refreshDevinUsage = async (upstreamId: string, apiKey: string, fetcher: Fetcher, repo: UpstreamRuntimeRepo): Promise<DevinState> => {
  const saved = upstreamId === '' ? null : await repo.upstreams.getById(upstreamId);
  const attemptedAt = Date.now();
  const outcome = await observeDevinAccount(apiKey, fetcher).then(
    observation => ({ observation, error: null }),
    (error: unknown) => ({ observation: null, error: errorMessage(error, apiKey) }),
  );
  const state: DevinState = { attemptedAt, ...outcome };
  if (saved === null || !isSavedKey(saved, apiKey)) return state;

  let written: DevinState | undefined;
  await repo.upstreams.saveState(upstreamId, (current, version) => {
    if (version !== saved.version) {
      written = undefined;
      return current;
    }
    const previous = devinStateSchema.nullable().parse(current);
    written = { ...state, observation: state.observation ?? previous?.observation ?? null };
    return written;
  });
  if (written === undefined) return state;
  if (state.observation !== null) {
    await recordUpstreamMetrics(
      repo,
      upstreamId,
      state.observation.windows.map(({ id, usedPercent }) => ({ name: 'quota.used_percent', labels: { window: id }, value: usedPercent })),
      state.observation.fetchedAt,
    );
  }
  return written;
};

export const runDevinScheduledTask = async (record: UpstreamRecord, options: UpstreamScheduledOptions): Promise<void> => {
  const { apiKey } = devinConfigSchema.parse(record.config);
  const state = devinStateSchema.nullable().parse(record.state);
  await runScheduledUsageRefresh(record, options, state?.observation?.fetchedAt ?? null, async (fetcher, repo) => {
    const { error } = await refreshDevinUsage(record.id, apiKey, fetcher, repo);
    if (error !== null) throw new Error(`Devin usage refresh failed: ${error}`);
  });
};
