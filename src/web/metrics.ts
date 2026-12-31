import { WINDOW_SECONDS, type DevinUsageWindow } from '../shared.ts';
import {
  quotaPercentDisplay,
  resolveUpstreamMetricDisplaySeries,
  upstreamMetricAxisPriority,
  type UpstreamMetricDisplay,
  type UpstreamMetricDisplayOptions,
  type UpstreamMetricIdentity,
  type UpstreamMetricSample,
} from '@floway-dev/upstream-shared';

export const METRIC_LABEL_KEYS = [
  'monitoring.upstreams.series.namedRemaining',
  'monitoring.upstreams.series.namedUsage',
  'monitoring.upstreams.series.remaining',
  'monitoring.upstreams.series.usage',
] as const;

const resolveDisplay = ({ name, labels }: UpstreamMetricIdentity, options: UpstreamMetricDisplayOptions): UpstreamMetricDisplay | null => {
  if (name !== 'quota.used_percent' || typeof labels.window !== 'string' || !Object.hasOwn(WINDOW_SECONDS, labels.window)) return null;
  const id = labels.window as DevinUsageWindow['id'];
  const used = options.quotaDisplay === 'used';
  return quotaPercentDisplay(options, 'used', {
    name: id,
    ...(id === 'acu'
      ? { labelKey: `monitoring.upstreams.series.${used ? 'namedUsage' : 'namedRemaining'}`, labelValues: { name: 'ACU' } }
      : { labelKey: `monitoring.upstreams.series.${used ? 'usage' : 'remaining'}` }),
    axisPriority: upstreamMetricAxisPriority.subscriptionQuota,
    windowSeconds: WINDOW_SECONDS[id],
    emptyValue: null,
    form: 'area',
  });
};

export const resolveMetricDisplays = (samples: readonly UpstreamMetricSample[], options: UpstreamMetricDisplayOptions) =>
  resolveUpstreamMetricDisplaySeries(samples, options, resolveDisplay);
