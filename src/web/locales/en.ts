export const localeEn = {
  kind: {
    label: 'Devin',
    description: 'Devin subscription',
  },
  windows: {
    daily: '1 day',
    weekly: '7 days',
    acu: 'ACUs',
  },
  editor: {
    signIn: {
      method: 'Sign-in method',
      browser: 'Browser',
      key: 'API key',
      hint: 'After signing in, the browser opens a 127.0.0.1 page that fails to load. Copy its full address and paste it below.',
      keyHint: 'A cog_ key from Devin settings, or a Devin CLI session token.',
    },
    cacheKeepalive: {
      label: 'Keep the prompt cache warm',
      hint: 'Devin drops a prompt cache after 5 minutes. After a reply, resends the conversation every 285 seconds, up to 6 times, so a later turn still reads the cache. Each resend is billed as a cache read of the whole context and counted in usage. Not available on Cloudflare deployments.',
    },
    usage: {
      title: 'Subscription usage',
      load: 'Load',
      refresh: 'Refresh',
      resets: 'Resets {{time}}',
      updated: 'Updated {{time}}',
      balance: 'Extra usage balance: {{amount}}',
      empty: 'Load usage to check the credential.',
      none: 'Devin reported no usage limits for this account.',
      backgroundFailed: 'The last refresh failed: {{message}}',
    },
  },
} as const;
