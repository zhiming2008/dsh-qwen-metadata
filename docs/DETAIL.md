# 千问提供商与账号 (Qianwen provider and accounts)

**一句话**：把千问开发者平台的按量付费 API 变成 DSH 的预设提供商（端点和模型都已填好，只填 API Key），同时给这些模型补上平台自己的上下文长度、输出上限、视觉与推理能力，并在设置里保存多个 API Key、随时切换。

## 插件做了什么

1. **预设提供商行与模型页卡片**：在 DSH 里加一条普通的 `llm-pi-ai` 提供商行，路由名 `qwen`，显示名「千问（按量付费）」，协议 `openai-completions`，端点 `https://maas.qianwenaiapi.com/compatible-mode/v1`，模型清单来自千问平台清单（当前 98 个对话模型）。设置 → 模型里直接出现这个提供商行；页面底部另有一张「千问（按量付费）」预设卡片（`settings.models.footer` 插槽），没有 Key 时可以直接填 API Key，并链接到千问开发者平台。两者都不需要再从「添加模型提供商」里手填端点、协议和模型。
2. **平台元数据**：模型上下文长度、输出上限、视觉、推理能力来自平台自己的模型清单，不是 models.dev 的第三方中转。它挂两层：适配器模型描述符一层（决定 pi-ai 是否允许把图片序列化、用什么上下文预算），`llm` 服务解析入口一层（在所有适配器之上，因此不论谁先加载，千问路由的最终答案都是平台清单）。
3. **多账号 Key 切换**：设置里有一页「千问账号」。保存的每个 Key 用名称标注，点哪把的「使用」就把哪把写进 `QWEN_API_KEY`；凭据库按请求解析，所以下一次模型请求就使用新 Key，不需要重启或改配置。
4. **不碰别的厂商**：元数据只改千问路由；Key 切换只写 `QWEN_API_KEY` 这一个凭据引用。

## 两种存在方式

| 场景 | 行为 |
|---|---|
| **只有本插件** | 独立补全：预设提供商 + 平台元数据 + 多账号页都可用。 |
| **和 dsh-model-metadata 同时存在** | 只覆盖千问：`dsh-model-metadata` 先按 models.dev 补完，本插件**最后**在千问路由上改写它的值；其它厂商的值原样保留。 |

## 覆盖哪些模型、哪些路由

- **预设路由**：`qwen`（预设提供商行使用它）。
- **元数据路由**：默认 `qwen`、`qianwen`、`qianwenai`、`bailian`、`dashscope`、`aliyun` 以及 `qwen-token-plan*` 家族。用 `routes` 配置可以追加。
- **模型**：只认清单里有的名字；`Qwen3.8-Max`、`qwen3-8-max`、带日期的版本行也能对上。
- **不认的名字不猜**：清单里没有的模型保持 DSH 原来的样子。

## 配置

配置写在 profile 的 `cordis.patch.yml` 里，针对 `dsh-qwen-metadata` 这一行：

| 字段 | 默认 | 说明 |
|---|---|---|
| `routes` | 见上 | 追加当作千问网关的路由名 |
| `catalogPath` | 包内 `catalog/qianwen-platform.json` | 换成另一份同 schema 的清单 |
| `apiKeyRef` | `QWEN_API_KEY` | 「千问账号」页切换的凭据引用；必须和预设提供商行的 `apiKeyEnv` 一致 |
| `probe` | `true` | 是否注册只读诊断路由（`probe: false` 关掉） |
| `probeRoute` | `/qwen-metadata/probe` | 诊断路由路径 |
| `diagnosticPath` | 不设 | 设成文件路径时，激活后把 DSH 实际解析出的千问模型元数据写进去 |

预设提供商行本身由 `cordis.patch.yml` 生成，配置字段包括 `provider: qwen`、`displayName`、`apiKeyEnv: QWEN_API_KEY`、`api`、`baseURL`、`compat` 和 `models`。需要改显示名、端点或模型时，可以在 profile 的 `cordis.patch.yml` 用相同 id（`llm-pi-ai-qwen`）覆盖；但模型清单一改，可能就和本插件的元数据清单脱节，建议直接改生成脚本后重新构建。

写入你自己在设置里填过的模型字段不会被覆盖：插件会读 `settings` 服务里 `llm-pi-ai` 那一级的 profile 覆盖项，你写了的字段以你为准。

## 多账号

- 页面位置：**设置 → 千问账号**。
- 保存的 Key 放在 DSH 凭据库的记录区：`qwen-metadata/<id>`，记录内容是 `{ label, apiKey, createdAt }`。
- 「使用中」的判断方式不是保存一个额外指针，而是把当前 `QWEN_API_KEY` 的值和列表比较出来；手改凭据文件也不会出现两边不一致。
- 如果当前生效的 Key 不是在页面里添加的（例如直接在「模型」页填的），会显示为「外部设置」，可以点「收录到列表」。
- 同一把 Key 不能重复保存；使用中的 Key 不能删除，要先切换到别的 Key；最多保存 50 把。
- 备注名可以随时点「编辑」修改，不影响 Key 本身和当前生效状态。
- 浏览器只拿到掩码（例如 `sk-a…599c`），明文在保存之后不会再回到浏览器。
- 这页只改 `QWEN_API_KEY`（或 `apiKeyRef` 配置的引用）；如果预设提供商行的 `apiKeyEnv` 被改成别的名字，请同步改 `apiKeyRef`。

## 预设路由与已有自定义网关

本插件用路由器名 `qwen`。如果你之前已经有一个同名的自定义 `qwen` 提供商，预设行会生效并覆盖它（先声明的用户字典条目会被后声明的提供商行替换，这是 `llm-pi-ai` 的组合规则）。想保留原来的自定义路由，可以：

- 给自己的路由换一个 Provider ID（例如 `qwen-custom`），或
- 在 profile 的 `cordis.patch.yml` 里停用本插件的 `llm-pi-ai-qwen` 行，只保留元数据和账号页。

## 验证

### 看 DSH 实际解析成什么

最直接的是打开 **设置 → 模型**，千问卡片里模型行显示的容量与输入类型就是结果。要一份机器可读的证据，就给 `dsh-qwen-metadata` 这一行加 `diagnosticPath`：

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

`layers` 说明实际挂上了哪几层：`service` 是保底层（一定有），`descriptor` 是描述符层（能读到 pi-ai 适配器时才有；`descriptor` 字段会写明没挂上的原因）。看完把 `diagnosticPath` 删掉即可。

### HTTP 诊断路由

插件还注册了一条只读路由（默认 `/qwen-metadata/probe?provider=qwen&model=<模型名>`，`probe: false` 可关）。它只回答模型名与目录结论，不含地址与密钥；但在这一版 DSH 里它和别的宿主路由一样**在应用鉴权后面**，curl 直连会拿到 401，所以日常验证用上面的 `diagnosticPath` 更省事。

## 更新清单

平台上了新模型时，在插件目录里：

```sh
python scripts/qwen_models.py --out qianwenai_models.json
node scripts/build-catalog.mjs qianwenai_models.json catalog/qianwen-platform.json cordis.patch.yml
```

第二条命令同时重建目录 JSON 和预设提供商行的模型清单。构建时丢掉三类行：平台已公告下线的、输出不是文本的、只能当服务端点用的（语音识别/合成、重排、向量化——`fun-asr` 输出是文本，但它不是对话模型）。视觉取的是"输入模态 ∪ 能力码"的并集：只读平台的 TaskTypeV2 会漏掉 `deepseek-v4.1-flash-1017` 这类模型——它在那里只写了文本生成，但能力码带 `VU`、平台描述也写着"原生多模态视觉理解"。

## 已知边界

- **推理等级只有 low / medium / high**：平台只给"会推理"这一位（能力码 `Reasoning`），给不出等级区间。插件提供 OpenAI 兼容的这三档，并在开启推理时把系统提示词的 `role` 保持为 `system`（有些兼容网关拒收 `developer`）。平台也接受 `reasoning_effort: none`，所以关闭推理会发 `none`。如果某条路由拒收某个等级，在设置里给那一行显式声明等级即可。
- **数字是清单的快照**：平台改窗口/改价后，按"更新清单"重建一次才跟上。清单里带 `needApply` 的模型也能用，前提是你的账号已经过审。
- **只管元数据与 Key 切换**：请求能否成功还取决于网关本身（额度、模型名、是否支持该参数）。
- **诊断路由之外，Key 切换 RPC 需要应用连接**：Web/桌面版有 Connection 服务；没有它的 headless 组合不会显示「千问账号」页，但元数据补全仍然工作。

数据来源：千问开发者平台模型市场公开接口（`https://platform-home.qianwenai.com/data/api.json?product=AliyunDeliveryService&action=ListModelSeries`）。
