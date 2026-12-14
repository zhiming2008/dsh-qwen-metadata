# 千问模型元数据 (Qianwen model metadata)

**一句话**：你在 DSH 里接千问网关时，模型往往只写了个名字。这个插件按**模型名**去千问平台自己的模型清单里查一次，把上下文长度、输出上限、能不能看图、会不会推理补上——**只对你指定为千问的那几条路由生效**，别的厂商一个字节都不动。

## 为什么需要它

DSH 底层的 pi-ai 适配器只认它自带目录里的模型。你手写的 `qwen/deepseek-v4.1-flash-1017` 它不认识，于是这个模型被当成"什么都不支持"：

- 上下文按默认的 256K 算，长对话提前压缩；
- 没有推理等级，`reasoningEffort: high` 这类配置要么被忽略、要么直接被判为不支持；
- 只能收文字，发图片会被拒（或者被当成文字发出去）。

`dsh-model-metadata` 能缓解一部分，但它查的是 models.dev——那里的千问行是第三方中转抄的：`qwen3.8-max` 被写成 32K 输出（平台是 128K）、`deepseek-v4.1-flash-1017` 被写成 1,048,576 上下文（平台是 1,000,000），有时甚至描述的是另一个部署。

本插件查的是**千问平台自己的模型市场**（公开接口 `ListModelSeries`，无需鉴权），并把结果固化在包里，所以数字不会随第三方目录漂移。

## 两种存在方式

| 场景 | 行为 |
|---|---|
| **只有本插件** | 独立补全：拦截 DSH 的模型解析，给千问路由上的模型写上平台的上下文、输出上限、视觉、推理。 |
| **和 dsh-model-metadata 同时存在** | 只覆盖千问：`dsh-model-metadata` 先按 models.dev 补完，本插件**最后**在千问路由上改写它的值；其它厂商的值原样保留。 |

为什么同时存在时一定是本插件赢：它挂了两层——一层在适配器的模型描述符上（没有 `dsh-model-metadata` 时用这层就够），一层在 `llm` 服务的解析入口上；服务层在所有适配器之上，所以不论两个插件谁先加载，最终答案都来自平台清单。

## 覆盖哪些模型、哪些路由

- **路由**：默认 `qwen`、`qianwen`、`qianwenai`、`bailian`、`dashscope`、`aliyun` 以及 `qwen-token-plan*` 家族。用 `routes` 配置可以加。
- **模型**：只认清单里有的名字；名字写法差一点没关系（`Qwen3.8-Max`、`qwen3-8-max`、带 `-2026-05-17` 的版本行都能对上）。
- **不认的名字不猜**：清单里没有的模型保持 DSH 原来的样子，不会被"借"一个近似值。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `routes` | 见上 | 追加当作千问网关的路由名 |
| `catalogPath` | 包内 `catalog/qianwen-platform.json` | 换成另一份同 schema 的清单 |
| `probe` | `true` | 是否注册只读诊断路由（`probe: false` 关掉） |
| `probeRoute` | `/qwen-metadata/probe` | 诊断路由路径 |
| `diagnosticPath` | 不设 | 设成文件路径时，激活后把"DSH 实际解析出的千问模型元数据"写进去（见下） |

写入你自己在设置里填过的字段不会被覆盖：插件会读 `settings` 服务里 `llm-pi-ai` 那一级的 profile 覆盖项，你写了的字段以你为准。

## 验证

### 看 DSH 实际解析成什么

最直接的是打开 **设置 → 模型**，千问卡片里模型行显示的容量与输入类型就是结果。要一份机器可读的证据，就给这一行加 `diagnosticPath`：

```yaml
# profile 的 cordis.patch.yml（写给本插件的那一行）
- id: dsh-qwen-metadata
  name: dsh-qwen-metadata
  config:
    diagnosticPath: C:/Users/<你>/qwen-metadata-diagnostic.json
```

重新加载插件（插件页里开关一次，或重启 DSH）后，文件里是**宿主进程实际调用 `llm.resolveModelInfo` 得到的结果**——不是插件"打算"设置的值：

```json
{
 "layers": ["descriptor", "service"],
 "descriptor": "patched",
 "probes": [
  {
   "provider": "qwen",
   "model": "deepseek-v4.1-flash-1017",
   "resolved": {
    "contextWindow": 1000000,
    "defaultMaxTokens": 393216,
    "inputModalities": ["text", "image"],
    "reasoningEfforts": ["low", "medium", "high"]
   }
  }
 ]
}
```

`layers` 说明实际挂上了哪几层：`service` 是保底层（一定有），`descriptor` 是描述符层（能读到 pi-ai 适配器时才有；`descriptor` 字段会写明没挂上的原因）。看完把 `diagnosticPath` 删掉即可——插件不会自己往磁盘写东西。

### HTTP 诊断路由

插件还注册了一条只读路由（默认 `/qwen-metadata/probe?provider=qwen&model=<模型名>`，`probe: false` 可关）。它只回答模型名与目录结论，不含地址与密钥；但在这一版 DSH 里它和别的宿主路由一样**在应用鉴权后面**，curl 直连会拿到 401，所以日常验证用上面的 `diagnosticPath` 更省事。

## 更新清单

平台上了新模型时：

```sh
python qwen_models.py --out qianwenai_models.json
node scripts/build-catalog.mjs qianwenai_models.json catalog/qianwen-platform.json
```

构建时丢掉三类行：平台已公告下线的、输出不是文本的、只能当服务端点用的（语音识别/合成、重排、向量化——`fun-asr` 输出是文本，但它不是对话模型）。视觉取的是"输入模态 ∪ 能力码"的并集：只读平台的 TaskTypeV2 会漏掉 `deepseek-v4.1-flash-1017` 这类模型——它在那里只写了文本生成，但能力码带 `VU`、平台描述也写着"原生多模态视觉理解"。

## 已知边界

- **推理等级只有 low / medium / high**：平台只给"会推理"这一位（能力码 `Reasoning`），给不出等级区间。插件提供的是 OpenAI 兼容常用的三档，并在开启推理时把系统提示词的 `role` 保持为 `system`（有些兼容网关拒收 `developer`）。如果某条路由拒收某个等级，在设置里给那一行显式声明等级即可。
- **数字是清单的快照**：平台改窗口/改价后，按上面"更新清单"重建一次才跟上。清单里带 `needApply` 的模型也能用，前提是你的账号已经过审。
- **只管元数据**：请求能否成功还取决于网关本身（额度、模型名、是否支持该参数）。插件只保证 DSH 按平台的事实来决定上下文预算、能不能贴图、发哪个推理等级。
- **诊断路由不鉴权之外还要过应用鉴权**：它不含地址也不含密钥；不需要就 `probe: false`。

数据来源：千问开发者平台模型市场公开接口（`https://platform-home.qianwenai.com/data/api.json?product=AliyunDeliveryService&action=ListModelSeries`）。
