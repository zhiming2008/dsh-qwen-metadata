# dsh-qwen-metadata 0.2.2

千问（Qianwen）开发者平台的提供商预设、模型元数据和多账号切换插件。

装完之后：

- **预设提供商**：设置里直接出现「千问（按量付费）」提供商，端点 `https://maas.qianwenaiapi.com/compatible-mode/v1`、协议 `openai-completions`、模型清单（平台当前 98 个对话模型）都已填好，**只需要填 API Key**。模型页底部还有一张「千问（按量付费）」预设卡片，新用户可以直接在那里填 Key。
- **平台元数据**：模型上下文长度、输出上限、视觉、推理能力来自千问平台自己的模型清单，不是 models.dev 的第三方中转数字。只对千问路由生效，别的厂商一个字节都不动。
- **多账号切换**：设置里新增「千问账号」页，可以保存多个账户的 API Key，点一下切换当前生效的那把。下一次模型请求就生效，不需要重启 DSH。

需要 **DSH 0.3.x**（`engines.dsh: ^0.3.0-rc.2`）。

⚠️**警告**：本插件全程由Deepseek-v4.1-flash-1214编写，未经人类审查。

---

## 安装

### 方式一：直接在 DSH 里填仓库地址（推荐）

打开 DSH → **插件 / Plugins** → **Add plugin**（添加插件），填入：

```text
https://github.com/zhiming2008/dsh-qwen-metadata
```

看到 `dsh-qwen-metadata` 一行是启用状态后，**刷新页面**；桌面版**完全退出再打开**一次最稳。不需要下载压缩包。

Git 安装会记录仓库地址，并按安装时的提交保存；仓库后续更新后，卸载再重新安装即可获取最新版。

命令行等价（`<profile>` 换成 `web` 或 `desktop`）：

```sh
dsh plugin --profile <profile> add https://github.com/zhiming2008/dsh-qwen-metadata
```

### 方式二：本地目录或压缩包

1. **解压到一个固定目录**，例如 `D:\plugins\dsh-qwen-metadata`。
   别放临时目录或下载目录——DSH 记的是这个路径，删了插件就没了。
2. 打开 DSH → **插件 / Plugins** → **Add plugin**（添加插件）→ 选中刚解压的 `dsh-qwen-metadata` 目录。
3. 看到 `dsh-qwen-metadata` 一行是启用状态后，**刷新页面**；桌面版**完全退出再打开**一次最稳。

命令行等价：

```sh
dsh plugin --profile <profile> add <解压目录>
```

> 桌面版（Desktop）用的是它自己的 profile，由应用独占：先用应用菜单里的 **Manage dsh Command…** 装出那条 `dsh`，**完全退出桌面版**再执行，装完重新打开。用 npm 全局装的 `dsh` 改不了这个 profile。

## 第一次使用：填 Key

安装并重启后：

1. 打开 **设置 → 模型**，会看到 **千问（按量付费）** 提供商行，页面底部还有一张同名的预设卡片。
2. 在底部预设卡片的 **API Key** 一栏填上千问开发者平台的 Key，点「保存并启用」；也可以点卡片上的链接前往千问开发者平台获取 Key。端点和模型已经是预设值，不需要点「添加模型提供商」或「自定义模型 API」。
3. 回到模型选择器，选择 `qwen` 提供商下的模型即可。

**多个账号**：打开 **设置 → 千问账号** 页，把不同账号的 Key 分别命名保存；以后点哪一把的「使用」，下一次请求就用哪一把。备注名可以随时点「编辑」修改。已经写在「模型」页里的当前 Key 可以点「收录到列表」纳入管理。

保存的 Key 存在 DSH 本机凭据库（`$DSH_HOME/.credentials.yaml`）的 `qwen-metadata/*` 记录里；设置页只显示掩码，明文不会回到浏览器。

## 装完怎么确认元数据

**设置 → 模型 → 千问（按量付费）卡片**，模型行显示的容量与输入类型就是结果。以 `deepseek-v4.1-flash-1017` 为例，装对了是：

| 项 | 值 |
|---|---|
| 上下文 | 1,000,000 |
| 输出上限 | 393,216 |
| 输入 | 文字 + 图片 |
| 推理等级 | low / medium / high |

## 和 dsh-model-metadata 的关系

| 你装了谁 | 结果 |
|---|---|
| 只有本插件 | 独立补全千问路由上的模型 |
| 两个都装 | 本插件**最后**覆盖千问部分的值；`dsh-model-metadata` 用 models.dev 的第三方数据，千问这一块以平台清单为准；其它厂商原样保留 |
| 两个都没装 | DSH 原样（256K / 纯文字 / 没有推理等级） |

## 预设路由与已有自定义网关

本插件的预设提供商使用路由名 **`qwen`**。如果你之前已经建了一个同名的自定义 `qwen` 提供商，插件这一行会生效并覆盖它；你原来的模型清单会暂时不显示。想保留原来的自定义路由，可以把它改成别的 Provider ID（例如 `qwen-custom`），或者用 profile 的 `cordis.patch.yml` 停用本插件的 `llm-pi-ai-qwen` 行。

默认把 `qwen`、`qianwen`、`qianwenai`、`bailian`、`dashscope`、`aliyun` 以及 `qwen-token-plan*` 当作千问路由；`routes` 配置可以追加。

## 更新

- **Git 安装**：在插件页卸载后，用同一仓库地址重新安装，DSH 会按最新提交安装。
- **本地目录安装**：解压新版**覆盖同一个目录**，然后在插件页把这一行关一次再打开（或重启 DSH）。目录别换，换了会装成两份。

## 卸载

插件页里移除；或：

```sh
dsh plugin --profile <profile> remove dsh-qwen-metadata
```

## 清单数据更新

`catalog/qianwen-platform.json` 是 **2026-12-15** 从千问平台模型市场公开接口抓的快照，98 条对话模型（已剔除公告下线的、非文本输出的、只能当服务端点用的）。平台上了新模型后自己重建一次（在插件目录里跑）：

```sh
python scripts/qwen_models.py --out qianwenai_models.json
node scripts/build-catalog.mjs qianwenai_models.json catalog/qianwen-platform.json cordis.patch.yml
```

第二条命令同时重建目录 JSON 和 `cordis.patch.yml` 里的预设模型清单。

## 已知边界

- **推理等级只有 low / medium / high**：平台只给"会推理"这一位，给不出等级区间；另外平台接受 `reasoning_effort: none`，所以关闭推理会发 `none`。
- **数字是快照**：平台改了窗口要重建清单才跟上。
- **请求能否成功**还取决于网关本身（额度、模型名、参数支持）；插件只管元数据和 Key 切换。
- **只管理一个凭据引用**：默认是 `QWEN_API_KEY`（也就是预设行用的引用）。如果你的路由自己改成了别的 `apiKeyEnv`，把插件行的 `apiKeyRef` 也改成同一个名字。

完整配置、验证方法和实现细节见 GitHub 上的 **[docs/DETAIL.md](https://github.com/zhiming2008/dsh-qwen-metadata/blob/main/docs/DETAIL.md)**。
