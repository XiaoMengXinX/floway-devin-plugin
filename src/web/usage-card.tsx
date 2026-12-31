import { useCallback, useState } from 'react';

import { DEVIN_KIND } from '../identity.ts';
import { type DevinState } from '../shared.ts';
import { devinApi } from './api.ts';
import { useTranslation } from './translation.ts';
import { QuotaProgressRow, UpstreamKindIcon, useQuotaDisplay } from '@floway-dev/upstream-web';
import { callApi } from '@floway-dev/web-lib';
import { AdaptiveTime, OutcomeMessageBar, ResourceListActions, SECTION_STACK_CLASS, SectionHeader, StatusBadge, useRefresh } from '@floway-dev/web-ui';
import { fluentComponents } from '@floway-dev/web-winui';

const { Text } = fluentComponents;

export const UsageCard = ({ probeRecord, readOnly, state: stored }: {
  readonly probeRecord: Record<string, unknown>;
  readonly readOnly: boolean;
  readonly state: DevinState | null;
}) => {
  const { t } = useTranslation();
  const quotaDisplay = useQuotaDisplay();
  const [refreshed, setRefreshed] = useState<DevinState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const state = refreshed ?? stored;
  const observation = state?.observation ?? null;

  const { refresh, refreshing } = useRefresh(useCallback(async (signal: AbortSignal) => {
    setError(null);
    const { data, error: failure } = await callApi(
      () => devinApi.usage.$post({ json: { record: probeRecord as never } }, { init: { signal } }),
    );
    if (signal.aborted) return;
    if (failure) setError(failure.message);
    else setRefreshed(data.state);
  }, [probeRecord]));

  return (
    <section className={SECTION_STACK_CLASS}>
      {observation?.account && (
        <div className="flex items-center gap-3 min-w-0">
          <UpstreamKindIcon kind={DEVIN_KIND} className="h-8 w-8 shrink-0" />
          <Text block className="min-w-0 flex-1" weight="semibold" truncate wrap={false}>{observation.account.name}</Text>
          {observation.account.plan && <StatusBadge tone="accent">{observation.account.plan}</StatusBadge>}
        </div>
      )}
      <SectionHeader
        level={3}
        title={t('editor.usage.title')}
        actions={!readOnly && (
          <ResourceListActions
            appearance="subtle"
            onRefresh={() => void refresh()}
            refreshLabel={t(`editor.usage.${observation ? 'refresh' : 'load'}`)}
            refreshing={refreshing}
          />
        )}
      />
      {observation?.windows.map(window => (
        <QuotaProgressRow
          key={window.id}
          label={t(`windows.${window.id}`)}
          percent={window.usedPercent}
          quotaDisplay={quotaDisplay}
          right={window.amount === null ? undefined : <Text size={200} className="text-fui-fg3 tabular-nums">{window.amount}</Text>}
          footer={window.resetsAt === null ? undefined : (
            <Text size={200} className="text-fui-fg3 tabular-nums">
              <AdaptiveTime
                direction="any"
                format={({ text }) => t('editor.usage.resets', { time: text })}
                value={window.resetsAt}
              />
            </Text>
          )}
        />
      ))}
      {observation?.balance && <Text size={200}>{t('editor.usage.balance', { amount: observation.balance })}</Text>}
      {observation !== null && observation.windows.length === 0 && observation.balance === null && (
        <Text size={200} className="text-fui-fg3">{t('editor.usage.none')}</Text>
      )}
      {observation !== null && (
        <Text size={200} align="end" className="text-fui-fg3">
          <AdaptiveTime format={({ text }) => t('editor.usage.updated', { time: text })} value={observation.fetchedAt} />
        </Text>
      )}
      {state === null && !refreshing && <Text size={200} className="text-fui-fg3">{t('editor.usage.empty')}</Text>}
      {state?.error != null && (
        <OutcomeMessageBar intent="warning">{t('editor.usage.backgroundFailed', { message: state.error })}</OutcomeMessageBar>
      )}
      {error !== null && <OutcomeMessageBar onDismiss={() => setError(null)}>{error}</OutcomeMessageBar>}
    </section>
  );
};
