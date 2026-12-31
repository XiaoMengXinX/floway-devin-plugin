import { DEVIN_KIND } from '../identity.ts';
import { devinConfigSchema, devinStateSchema, type DevinConfig, type DevinState } from '../shared.ts';
import { getDevinModels } from './models.ts';
import { DEVIN_DEFAULT_OPTIONS } from './options.ts';
import { createDevinRoutes } from './routes.ts';
import { createSendDevinStage } from './send-devin.ts';
import { runDevinScheduledTask } from './usage.ts';
import { compose, required } from '@floway-dev/pipeline';
import type { ServerPluginContext } from '@floway-dev/plugin-sdk';
import {
  createDecodeProtocolResponseStage,
  OPERATION_RESPONSE,
  PROTOCOL_OPS,
  protocolOpSpaces,
  UPSTREAM_REQUEST,
  upstreamSpace,
  type UpstreamPipelineMap,
} from '@floway-dev/upstream';
import {
  cloneValue,
  defineUpstreamControlPlaneRegistration,
  hasSecret,
  type AnyUpstreamControlPlaneRegistration,
  type DashboardUpstreamRecordBase,
} from '@floway-dev/upstream-control-plane';

export type { DevinRoutes } from './routes.ts';

export type DevinDashboardRecord = DashboardUpstreamRecordBase & {
  kind: typeof DEVIN_KIND;
  config: Partial<DevinConfig> & { apiKeySet?: boolean };
  state: DevinState | null;
};

const redactConfig = ({ apiKey, ...config }: DevinConfig) => ({ ...config, apiKeySet: hasSecret(apiKey) });

const storedStateSchema = devinStateSchema.nullable();

const DEVIN_REQUEST = { ...UPSTREAM_REQUEST, 'inbound.http.headers': required } as const;

const pipelines = {
  openaiChatCompletions: compose({
    name: `devin:${PROTOCOL_OPS.openaiChatCompletions.slug}`,
    spaces: [upstreamSpace, protocolOpSpaces.openaiChatCompletions],
    request: DEVIN_REQUEST,
    response: OPERATION_RESPONSE,
    stages: [
      createDecodeProtocolResponseStage('openaiChatCompletions'),
      createSendDevinStage('openaiChatCompletions'),
    ],
  }),
  anthropicMessages: compose({
    name: `devin:${PROTOCOL_OPS.anthropicMessages.slug}`,
    spaces: [upstreamSpace, protocolOpSpaces.anthropicMessages],
    request: DEVIN_REQUEST,
    response: OPERATION_RESPONSE,
    stages: [
      createDecodeProtocolResponseStage('anthropicMessages'),
      createSendDevinStage('anthropicMessages'),
    ],
  }),
} satisfies UpstreamPipelineMap;

export const controlPlaneRegistration = defineUpstreamControlPlaneRegistration<DevinDashboardRecord>()({
  kind: DEVIN_KIND,
  runtime: {
    kind: DEVIN_KIND,
    defaultOptions: DEVIN_DEFAULT_OPTIONS,
    catalogMode: 'remote',
    pipelines,
    getModels: getDevinModels,
    runScheduledTask: runDevinScheduledTask,
  },
  createBodyFields: {
    config: devinConfigSchema,
    state: storedStateSchema.exactOptional(),
  },
  normalizeConfig: record => devinConfigSchema.parse(record.config),
  validateCreateState: raw => storedStateSchema.parse(raw ?? null),
  normalizeImportState: raw => storedStateSchema.parse(raw ?? null),
  stateSurvivesConfigChange: (previous, next) =>
    devinConfigSchema.parse(previous).apiKey === devinConfigSchema.parse(next).apiKey,
  serializeRedacted: (base, upstream) => ({
    ...base,
    kind: DEVIN_KIND,
    config: redactConfig(devinConfigSchema.parse(upstream.config)),
    state: storedStateSchema.parse(upstream.state),
  }),
  serializeFull: (base, upstream) => ({
    ...base,
    kind: DEVIN_KIND,
    config: cloneValue(devinConfigSchema.parse(upstream.config)),
    state: storedStateSchema.parse(upstream.state),
  }),
  serializeBlueprint: base => ({ ...base, kind: DEVIN_KIND, config: { apiKey: '', cacheKeepalive: false }, state: null }),
  createRoutes: createDevinRoutes,
});

export const setup = (ctx: ServerPluginContext<AnyUpstreamControlPlaneRegistration>): void => {
  ctx.registerUpstream(controlPlaneRegistration);
};
