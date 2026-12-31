import { useState } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';

import type { DevinDashboardRecord } from '../server/index.ts';
import { DEVIN_KIND } from '../identity.ts';
import { type DevinConfig } from '../shared.ts';
import { devinApi } from './api.ts';
import { useTranslation } from './translation.ts';
import { UsageCard } from './usage-card.tsx';
import {
  ApiKeySecretField,
  OAuthCallbackImport,
  type UpstreamConfigSectionProps,
  type UpstreamEditorValues,
} from '@floway-dev/upstream-web';
import { callApi } from '@floway-dev/web-lib';
import { SwitchSetting } from '@floway-dev/web-ui';
import { fluentComponents } from '@floway-dev/web-winui';

const { Tab, TabList, Text } = fluentComponents;

type FormValues = UpstreamEditorValues<DevinDashboardRecord['config'], DevinDashboardRecord['state']>;

export const DevinConfigSection = ({ buildPreviewRecord, isPersisted, onPatch, readOnly, record }: UpstreamConfigSectionProps<DevinDashboardRecord>) => {
  const { t } = useTranslation();
  const { control, getValues } = useFormContext<FormValues>();
  const values = useWatch<FormValues>() as FormValues;
  const apiKey = values.config.apiKey?.trim() ?? '';
  const [method, setMethod] = useState<'browser' | 'key'>(apiKey === '' ? 'browser' : 'key');
  const previewRecord = () => buildPreviewRecord(getValues()) as never;
  // The stored usage belongs to one key; a key typed over it is another account.
  const [stateKey, setStateKey] = useState(record.config.apiKey);
  const state = readOnly || apiKey === stateKey ? values.state : null;

  return (
    <div className="grid gap-4">
      {(readOnly || apiKey !== '') && (
        <UsageCard key={apiKey} probeRecord={buildPreviewRecord(values)} readOnly={readOnly} state={state} />
      )}
      {!readOnly && (
        <TabList
          aria-label={t('editor.signIn.method')}
          selectedValue={method}
          onTabSelect={(_, data) => setMethod(data.value as 'browser' | 'key')}
        >
          <Tab value="browser">{t('editor.signIn.browser')}</Tab>
          <Tab value="key">{t('editor.signIn.key')}</Tab>
        </TabList>
      )}
      {!readOnly && method === 'browser' && (
        <OAuthCallbackImport
          kind={DEVIN_KIND}
          flowKind="oauth"
          hasAccount={apiKey !== ''}
          hint={t('editor.signIn.hint')}
          prepareKey={`${record.id}:${record.updated_at}`}
          requestAuthorizeUrl={({ challenge, state: pkceState }) =>
            callApi(() => devinApi.oauth['authorize-url'].$post({ json: { record: previewRecord(), challenge, state: pkceState } }))}
          exchangeCallback={({ code, verifier }) =>
            callApi(() => devinApi.oauth.exchange.$post({ json: { record: previewRecord(), callback: { code, verifier } } }))}
          onImported={patch => {
            onPatch(patch, isPersisted);
            setStateKey((patch.config as DevinConfig).apiKey);
            setMethod('key');
          }}
        />
      )}
      {(readOnly || method === 'key') && (
        <div className="grid gap-1">
          <ApiKeySecretField readOnly={readOnly} />
          {!readOnly && <Text size={200} className="text-fui-fg2">{t('editor.signIn.keyHint')}</Text>}
        </div>
      )}
      <Controller
        control={control}
        name="config.cacheKeepalive"
        render={({ field }) => (
          <SwitchSetting
            checked={field.value === true}
            description={t('editor.cacheKeepalive.hint')}
            disabled={readOnly}
            label={t('editor.cacheKeepalive.label')}
            onChange={field.onChange}
          />
        )}
      />
    </div>
  );
};
