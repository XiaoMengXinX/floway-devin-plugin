import type { DevinDashboardRecord } from '../server/index.ts';
import { DEVIN_KIND } from '../identity.ts';
import { WINDOW_SECONDS } from '../shared.ts';
import { DevinConfigSection } from './config-section.tsx';
import { METRIC_LABEL_KEYS, resolveMetricDisplays } from './metrics.ts';
import type { WebPluginContext } from '@floway-dev/plugin-sdk';
import {
  defineUpstreamWebRegistration,
  meterDetail,
  shownPercent,
  trimApiKeyConfig,
  windowLengthLabel,
  withApiKeyField,
  type AnyUpstreamWebRegistration,
} from '@floway-dev/upstream-web';

const DevinIcon = ({ className }: { readonly className?: string }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path clipRule="evenodd" d="M5 3h6.5a9 9 0 0 1 0 18H5V3Zm3.5 3.5v11h3a5.5 5.5 0 0 0 0-11h-3Z" fillRule="evenodd" />
  </svg>
);

export const webRegistration = defineUpstreamWebRegistration<DevinDashboardRecord>()({
  kind: DEVIN_KIND,
  catalogMode: 'remote',
  defaultName: 'Devin',
  displayName: 'Devin',
  icon: { kind: 'component', Component: DevinIcon },
  supportsUsageRefresh: true,
  upstreamIdField: { visible: false },
  formatSummary: (record, t) => record.state?.observation?.account?.name ?? t('kind.description'),
  formatPlanLabel: record => record.state?.observation?.account?.plan || null,
  buildSignals: (record, { locale, quotaDisplay, t }) => {
    const observation = record.state?.observation;
    return (observation?.windows ?? []).map(({ id, usedPercent, resetsAt }) => {
      const seconds = WINDOW_SECONDS[id];
      const label = seconds === null ? t(`windows.${id}`) : windowLengthLabel(seconds / 60, locale);
      return {
        key: id,
        percent: usedPercent,
        value: shownPercent(t, usedPercent, quotaDisplay),
        label,
        detail: meterDetail(t, label, usedPercent, quotaDisplay, resetsAt, observation!.fetchedAt, locale),
      };
    });
  },
  cloneForCopy: (source, base) => ({ ...base, kind: DEVIN_KIND, config: structuredClone(source.config), state: null }),
  prepareFormConfig: record => withApiKeyField(record.config),
  normalizeSubmitConfig: trimApiKeyConfig,
  validateForm: (values, mode, ctx) => {
    if ((mode === 'create' || !values.config.apiKeySet) && !values.config.apiKey?.trim()) {
      ctx.addIssue({ code: 'custom', message: 'upstreamWeb.editor.validation.credential', path: ['config'] });
    }
  },
  resolveMetricDisplays,
  metricLabelKeys: METRIC_LABEL_KEYS,
  ConfigSection: DevinConfigSection,
});

export const setup = (ctx: WebPluginContext<AnyUpstreamWebRegistration>): void => {
  ctx.registerUpstream(webRegistration);
};
