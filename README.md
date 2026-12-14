# dsh-qwen-metadata

千问（Qianwen）开发者平台的模型元数据插件。你在 DSH 里接千问网关时，模型往往只写了个名字；这个插件按**模型名**去千问平台自己的模型清单里查一次，把**上下文长度、输出上限、能不能看图、有没有推理等级**补上。

**只对千问路由生效**，别的厂商无影响。

需要 **DSH 0.3.x**（`engines.dsh: ^0.3.0-rc.1`）。

⚠️**警告**：本插件全程由Deepseek-v4.1-flash-1017编写，未经人类审查。

---

## 安装（三步）

1. **解压到一个固定目录**，例如 `D:\plugins\dsh-qwen-metadata`。
2. 打开 DSH → **插件 / Plugins** → **Add plugin**（添加插件）→ 选中刚解压的 `dsh-qwen-metadata` 目录。
3. 看到 `dsh-qwen-metadata`或`千问模型元数据` 一行是启用状态后，**刷新页面**；桌面版可以**完全退出再打开**一次。

命令行等价（`<profile>` 换成 `web` 或 `desktop`）：

```sh
dsh plugin --profile <profile> add <解压目录>
```

> 桌面版（Desktop）用的是应用独占的 profile，先用应用菜单里的 **Manage dsh Command…** 装出那条 `dsh`，**完全退出桌面版**再执行，装完重新打开。用 npm 全局装的 `dsh` 改不了这个 profile。

## 生效确认

**设置 → 模型 → 你的千问网关卡片**，模型行显示的容量与输入类型就是结果。以 `deepseek-v4.1-flash-1017` 为例，装对了会变成：

| 项 | 值 |
|---|---|
| 上下文 | 1,000,000 |
| 输出上限 | 393,216 |
| 输入 | 文字 + 图片 |
| 推理等级 | low / medium / high |

没装插件时它是 256K、纯文字、没有推理等级。

## 和 dsh-model-metadata 的关系

| 安装情况 | 结果 |
|---|---|
| 只有本插件 | 独立补全千问路由上的模型 |
| 两个都装 | 本插件**最后**覆盖千问部分的值；`dsh-model-metadata` 用 models.dev 的第三方数据，千问这一块以平台清单为准；其它厂商原样保留 |
| 两个都没装 | DSH 原样（就是上面说的 256K / 纯文字 / 无推理） |

## 认得哪些路由

默认把这几条当成千问网关：`qwen`、`qianwen`、`qianwenai`、`bailian`、`dashscope`、`aliyun`、`qwen-token-plan`、`qwen-token-plan-cn`、`qwen-token-plan-individual`。

你起的名字不在这张表里？在 profile 的 `cordis.patch.yml` 里加 `routes`（详见 `docs/DETAIL.md`）。

## 更新

解压新版**覆盖同一个目录**，然后在插件页把这一行关一次再打开（或重启 DSH）。目录别换，换了会装成两份。

## 卸载

插件页里移除；或：

```sh
dsh plugin --profile <profile> remove dsh-qwen-metadata
```

## 清单数据

`catalog/qianwen-platform.json` 是 **2026-12-14** 从千问平台模型市场公开接口抓的快照，97 条对话模型（已剔除公告下线的、非文本输出的、只能当服务端点用的）。平台上了新模型后自己重建一次：

```sh
python scripts/qwen_models.py --out qianwenai_models.json
node scripts/build-catalog.mjs qianwenai_models.json catalog/qianwen-platform.json
```

## 已知边界

- **推理等级只有 low / medium / high**：平台只给"会推理"这一位，给不出等级区间。
- **数字是快照**：平台改了窗口要重建清单才跟上。
- **只管元数据**：请求能不能成功还取决于网关本身（额度、模型名、参数支持）。

完整说明（配置项、验证方法、实现细节）见 **[docs/DETAIL.md](docs/DETAIL.md)**。
