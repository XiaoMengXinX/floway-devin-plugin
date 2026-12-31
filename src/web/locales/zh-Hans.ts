export const localeZhHans = {
  kind: {
    label: 'Devin',
    description: 'Devin订阅',
  },
  windows: {
    daily: '1天',
    weekly: '7天',
    acu: 'ACU',
  },
  editor: {
    signIn: {
      method: '登录方式',
      browser: '浏览器登录',
      key: 'API密钥',
      hint: '登录完成后，浏览器会打开一个无法加载的127.0.0.1页面。复制该页面的完整地址，粘贴到下方。',
      keyHint: '填写在Devin设置中创建的cog_密钥，或Devin CLI的session token。',
    },
    cacheKeepalive: {
      label: '缓存保活',
      hint: 'Devin的提示词缓存只保留5分钟。开启后，每次回复结束会每285秒重发一次对话，最多6次，让之后的回合仍能读到缓存。每次重发按整段上下文的缓存读取计费，并计入用量统计。Cloudflare部署不支持。',
    },
    usage: {
      title: '订阅用量',
      load: '加载',
      refresh: '刷新',
      resets: '{{time}}重置',
      updated: '更新于{{time}}',
      balance: '额外用量余额：{{amount}}',
      empty: '加载用量以检查凭据。',
      none: 'Devin没有返回该账号的用量限制。',
      backgroundFailed: '最近一次刷新失败：{{message}}',
    },
  },
} as const;
