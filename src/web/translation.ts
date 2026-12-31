import { DEVIN_KIND } from '../identity.ts';
import type { localeEn } from './locales/en.ts';
import { upstreamVendorLocaleNamespace } from '@floway-dev/upstream-web';
import { createTypedTranslation, type FlattenCatalog } from '@floway-dev/web-i18n';

export const { useTranslation } = createTypedTranslation<FlattenCatalog<typeof localeEn>>(
  upstreamVendorLocaleNamespace(DEVIN_KIND),
);
