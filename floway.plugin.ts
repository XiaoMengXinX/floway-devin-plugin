import { DEVIN_KIND, PLUGIN_ID } from './src/identity.ts';
import { defineFlowayPlugin } from '@floway-dev/plugin-sdk';

export default defineFlowayPlugin({
  id: PLUGIN_ID,
  name: 'Devin',
  version: '1.0.0',
  description: {
    en: 'Connect a Devin subscription through Magpie.',
    'zh-Hans': '通过Magpie接入Devin订阅。',
  },
  internalHostModules: {
    server: [
      '@floway-dev/gateway-repo',
      '@floway-dev/gateway-runtime',
      '@floway-dev/http',
      '@floway-dev/platform',
    ],
  },
  contributions: {
    upstreams: [
      { kind: DEVIN_KIND, displayName: 'Devin' },
    ],
  },
  server: {
    entry: './src/server/index.ts',
  },
  web: {
    entry: './src/web/index.tsx',
    locales: {
      en: './src/web/locales/en.ts',
      'zh-Hans': './src/web/locales/zh-Hans.ts',
    },
  },
});
