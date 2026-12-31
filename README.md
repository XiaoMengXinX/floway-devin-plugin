# floway-devin-plugin

[Floway](https://github.com/Menci/Floway)的上游插件，把一个Devin账号接入Floway。

Devin协议的实现来自npm包[@magpie-community/opencode-devin-auth](https://github.com/magpie-community/plugins/tree/main/packages/devin)。本项目负责把它接到Floway的pipeline、模型目录、用量和控制台界面。

本项目是社区作品，与Floway、magpie、Cognition（Devin）、Windsurf均无隶属关系。它使用订阅账号的session token调用Devin后端，请自行确认这种用法是否符合Devin的服务条款。

## 安装

从[Release 1.0.0](https://github.com/XiaoMengXinX/floway-devin-plugin/releases/download/1.0.0/xiaomengxin.devin-1.0.0.flwplg)下载插件，在Floway的插件页面上传，然后新建Devin上游并登录。

GitHub Actions在每次push时使用[Menci/Floway最新的Plugin SDK](https://github.com/Menci/Floway/releases/tag/sdk-latest)构建和校验插件。`main`通过检查后会更新同一个`1.0.0` Release和tag。安装包版本固定为`1.0.0`，可通过Release说明中的commit确认构建来源。

## 功能

- 模型目录：列出账号可用的模型族，包括上下文长度、图片输入、effort档位和Devin公布的价格。fast和priority版本是单独的模型。
- 协议：Claude走Anthropic Messages，Gemini走OpenAI Chat Completions，其他模型两者都支持。Responses和Gemini GenerateContent由Floway翻译。
- 登录：浏览器登录，或填写`cog_` key、Devin CLI的session token。
- 用量：每日、每周额度，ACU用量和额外用量余额，支持手动刷新和Floway的定时刷新。
- 缓存保活：可选，默认关闭，说明见下文。
- 出站请求遵循该上游在Floway中配置的代理。

行为说明：

- 图片请使用内嵌base64数据。Gemini工具调用的后续请求需保留客户端收到的`extra_content.google.thought_signature`。
- 对话必须以user消息或tool result结尾，assistant prefill返回400。
- 不提供Messages的`count_tokens`。
- Floway的请求记录中，发往Devin的正文由protobuf解码成JSON后保存，其中不含带账号token的客户端元数据，也不含temperature和top_p。实际发送的格式记在`x-devin-wire-content-type`头中。

### 缓存保活

Devin的提示词缓存只保留5分钟，每次读取会重新计时。在上游设置中开启后，一次回复结束且至少一半的prompt在缓存中时，插件每285秒把同一请求末尾加上`continue`、`max_tokens`设为1再发一次，最多6次，约延长28分钟。

- 同一会话有新请求、大部分prompt没进缓存、连续两次基本没读到缓存、返回401、402或429，或者插件、上游或调用方API key被停用时停止。修改上游配置后，下一次对话会按新配置决定是否保活。
- 每次按整段上下文的缓存读取计费，计入发起会话的API key和模型的用量统计，不出现在请求记录中。
- 定时器在进程内存里，重启后不恢复；Cloudflare版Floway上不生效。

## 构建

需要Node.js 26.13或更高版本和pnpm 10。以下命令从原版Floway下载最新SDK，校验SHA-256，并使用该SDK构建。

```bash
pnpm run fetch-sdk
pnpm install --ignore-scripts --no-frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm run check
```

产物在`dist/`，可以在Floway的插件页面上传，或在`.env`中填写`FLOWAY_ADMIN_KEY`后运行`pnpm run upload`。

## 浏览器登录

1. 在Floway中新建Devin上游，打开授权页面并登录。
2. 浏览器跳转到`http://127.0.0.1:41739/callback?...`，页面无法加载属于正常现象。
3. 复制地址栏中的完整地址，粘贴回Floway。

## 更新

```bash
pnpm up @magpie-community/opencode-devin-auth --latest   # 原插件
pnpm run update-sdk                                      # 使用.env中FLOWAY_URL指定实例的SDK
pnpm run build
```

## 实现

```
scripts/port-magpie.mjs     构建时由npm包生成magpie.generated.mjs
src/shared.ts               配置与状态的schema，server和web共用
src/server/
  send-devin.ts             pipeline的发送stage
  keepalive.ts              缓存保活的接入和用量记录
  models.ts                 模型目录
  usage.ts                  账号与用量
  routes.ts                 登录和用量的控制面接口
  devin/routes.ts           把原插件的fetch接到Floway的fetcher
  devin/chat-message.ts     请求压缩和请求记录用的解码
  devin/shims/              Node.js内置模块的替代实现
src/web/                    控制台界面
```

`port-magpie.mjs`将Magpie的Node.js依赖替换为Web API实现，并适配Floway的代理、模型查询、thinking和保活定时器。每次模型查询只在当前请求内共享结果。Gemini签名由调用方传回。Cloudflare上的sval会保留模板字符串中的转义符，因此构建时会将这些片段转换为等价的字符串表达式。

## 第三方代码

上游项目和依赖的版权声明见[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
