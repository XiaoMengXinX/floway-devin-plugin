import { devinConfigSchema } from '../shared.ts';
import { _internal, tierOf, type DevinFamily, type DevinListedModel, type DevinModelConfigs } from './devin/magpie.generated.mjs';
import { withServer } from './devin/routes.ts';
import { DEVIN_DEFAULT_OPTIONS } from './options.ts';
import type { Fetcher } from '@floway-dev/http';
import { tokenBasePricing } from '@floway-dev/pricing';
import {
  resolveEffectiveOptions,
  UpstreamModelsUnavailableError,
  type UpstreamGetModelsOptions,
  type UpstreamModel,
  type UpstreamOptionValues,
  type UpstreamRecord,
} from '@floway-dev/upstream';

export interface DevinUpstreamData {
  // The model's family, which magpie picks the variant to ask for from.
  readonly family: DevinFamily;
}

const listFamilies = (families: readonly DevinFamily[], { images, free, prices }: DevinModelConfigs): DevinListedModel[] =>
  _internal.listed(families, [], images ?? {}, free, prices);

// Claude keeps its thinking signatures and cache marks only on Messages, and
// Gemini its thought signatures and schema rules only on Chat Completions.
const endpointsFor = (id: string): UpstreamModel['endpoints'] => {
  if (/claude/i.test(id)) return { anthropicMessages: {} };
  if (/gemini/i.test(id)) return { openaiChatCompletions: {} };
  return { openaiChatCompletions: {}, anthropicMessages: {} };
};

const reasoningFor = (model: DevinListedModel, family: DevinFamily) => {
  const supported = model.efforts.filter(effort => effort !== 'none');
  if (supported.length === 0) return undefined;
  const preset = tierOf(_internal.variantFor([family], model.id, ''))[1];
  return {
    effort: { supported, default: supported.includes(preset) ? preset : supported[0]! },
    ...(model.efforts.includes('none') ? { can_disable: true } : {}),
  };
};

const projectModel = (model: DevinListedModel, family: DevinFamily, options: UpstreamOptionValues): UpstreamModel => {
  const reasoning = reasoningFor(model, family);
  return {
    id: model.id,
    upstreamModelId: model.id,
    display_name: model.name,
    owned_by: 'devin',
    limits: {
      ...(model.context > 0 ? { max_context_window_tokens: model.context } : {}),
      ...(model.output > 0 ? { max_output_tokens: model.output } : {}),
    },
    kind: 'generation',
    endpoints: endpointsFor(model.id),
    generation: {
      modalities: { input: model.image === true ? ['text', 'image'] : ['text'], output: ['text'] },
      ...(reasoning === undefined ? {} : { reasoning }),
    },
    ...(model.cost === undefined
      ? {}
      : {
          pricing: tokenBasePricing({
            input_tokens: String(model.cost.input),
            input_cache_read_tokens: String(model.cost.cache.read),
            output_tokens: String(model.cost.output),
          }),
        }),
    upstreamData: { family } satisfies DevinUpstreamData,
    options,
    opaqueBlobCompatibilityScope: { bindToUpstream: true },
  };
};

export const projectModels = (configs: DevinModelConfigs, options: UpstreamOptionValues): UpstreamModel[] => {
  const families = configs.families ?? [];
  const owners = new Map<string, DevinFamily>();
  for (const family of families) {
    for (const { id } of listFamilies([family], configs)) if (!owners.has(id)) owners.set(id, family);
  }
  // A family's own id wins over another family's tier of the same name.
  for (const family of families) owners.set(family.uid, family);
  return listFamilies(families, configs).map(model => projectModel(model, owners.get(model.id)!, options));
};

export const fetchDevinModels = async (apiKey: string, fetcher: Fetcher, options: UpstreamOptionValues, signal?: AbortSignal): Promise<UpstreamModel[]> => {
  signal?.throwIfAborted();
  const fetchModels: Fetcher = signal === undefined ? fetcher : (url, init) => fetcher(url, {
    ...init,
    signal: init.signal ? AbortSignal.any([signal, init.signal]) : signal,
  });
  const configs = await withServer(fetchModels, server => _internal.configsFor(apiKey, server));
  signal?.throwIfAborted();
  if (configs.error !== '' || configs.families === null) {
    throw new UpstreamModelsUnavailableError(null, new Error(configs.error || 'Devin listed no models'));
  }
  return projectModels(configs, options);
};

export const getDevinModels = (record: UpstreamRecord, { fetcher, signal }: UpstreamGetModelsOptions): Promise<UpstreamModel[]> =>
  fetchDevinModels(
    devinConfigSchema.parse(record.config).apiKey,
    fetcher,
    resolveEffectiveOptions(DEVIN_DEFAULT_OPTIONS, [record.optionOverrides]),
    signal,
  );
