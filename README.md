# Pelican Lab · 鹈鹕实验室

一个可自托管的模型创作实验室。点击顶部“连接模型”，填写 API 地址与密钥，获取模型列表，用相同的提示词生成“鹈鹕骑自行车”SVG，并排比较作品、响应耗时与接口兼容性。

> 初始页面是明确标记的演示工作区。演示模型名称与预置作品不代表真实测试数据。填写连接信息并点击“获取模型”后进入真实模式。真实请求会消耗上游服务额度。

## 功能

- 全宽作品画廊、顶部导航与可展开的连接面板；画廊直接选择模型，随时切换列表查看详细指标。预置示意与实际生成结果明确区分。
- 自动发现 OpenAI 格式 `/models` 列表，去重并展示提供商和模型创建时间。
- 支持基础域名、`/v1` 和自定义 API 前缀；粘贴完整 `/models` 或 `/chat/completions` 地址会自动归一化。
- 模型搜索、状态筛选、分页、跨页选择及失败项重试。
- 1–12 路客户端并发、服务端全局并发队列、30–300 秒总超时、0–3 次重试。
- 流式状态与原始输出、总耗时、首字耗时和服务商返回的 token 用量。服务商未提供用量时显示“—”，不估算为真实值。
- SVG 清理、图片隔离预览、作品对比与 SVG 下载。
- 独立“能力评测”页面：MMLU-Pro、GSM8K、BBH 固定公开小样本，原创指令遵循、代码理解、JSON 与上下文检索速测；本地自动判分、逐题明细、历史回看和导出。
- 本机 IndexedDB 历史记录，最近 30 轮、约 30 MB 上限；JSON 完整报告和 CSV 摘要导出。
- 适配桌面与移动端，中文界面、键盘搜索快捷键 `/`、减少动态效果偏好支持。

## 综合能力评测与开销

顶部切换到“能力评测”，沿用当前连接获取的模型列表。**默认只选第一个模型，知识、数学、逻辑、指令、代码理解各 1 题，共 5 次请求**。判分使用本地确定性规则，不额外调用裁判模型。演示模式完全不请求上游。

| 控制项           | 默认 / 限制                                    |
| ---------------- | ---------------------------------------------- |
| 规模             | 经济速测每维 1 题；手动切换扩展小测为每维 3 题 |
| 单题输出上限     | 512 tokens，可选 256 / 512 / 1024              |
| 单轮调用上限     | 20 次，超过时禁止开始；执行器也独立检查        |
| 自动重试         | 固定 0 次；失败、限流、截断均不追加请求        |
| 并发             | 最多 2 路                                      |
| 单题超时         | 60 秒，可选 30 / 60 / 120 秒                   |
| JSON、上下文检索 | 默认不选；检索题输入约 6K 字符                 |

开始前可查看“模型数 × 题数”的实际调用数量和输出上限合计。默认请求参数对应的输出总上限为 2560 tokens；**这不是总费用或总 token 上限**，输入、隐藏推理 token、服务商的参数实现与计费规则也会影响费用。低输出上限可能不够推理模型作答；收到 `finish_reason: length` 时记录为未通过，并保留原文和截断原因。供应商没有返回结束原因时无法可靠识别这种截断。点击停止会中止当前连接并取消未开始题目，已经产生的用量仍由服务商计费。

| 维度       | 题目来源与判分                                                 |
| ---------- | -------------------------------------------------------------- |
| 知识理解   | MMLU-Pro **validation** 固定子集，选项字母精确匹配             |
| 数学推理   | GSM8K test 固定子集，最终数值匹配                              |
| 逻辑推理   | BBH 部分任务固定子集，最终答案匹配                             |
| 指令遵循   | 原创规则题，参考 IFEval 的可验证约束思路；全部规则通过才计通过 |
| 代码理解   | 原创代码行为题，核对预期值；不执行模型代码                     |
| 结构化输出 | 原创 JSON 题，严格核对字段、类型与值                           |
| 上下文检索 | 原创固定文本检索，答案精确匹配                                 |

公开样本均为零样本、直接回答设置；并非完整官方评测或榜单分数。原创题也不声称是 IFEval、HumanEval、LiveCodeBench 或 RULER 的实现。每维 1–3 题适合观察接口与基本表现，不能代表整体能力或用于可靠排名；页面不计算统一智力指数。完整代码生成/Agent 基准需要独立的隔离执行环境，本项目仅提供相关基准的来源链接。

各模型使用相同题目与调用参数，不向模型发送参考答案或评分规则。服务商默认温度和推理策略仍可能不同。通过率分母为全部计划题数，请求失败和取消不会被悄悄剔除；部分完成的报告明确标记“暂计”。逐题详情保留提示词、原始回答、判分检查、时间、可用的 token 用量和来源 ID。JSON 保存当轮题目快照、版本及设置，CSV 每题一行，历史报告不随未来题库更新而改变。

数据版本为 `pelican-economy-v1`，来源、固定样本索引和许可证见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。上述经济限制适用于能力评测；原有 SVG 生成保留独立参数。

## 开发

需要 Node.js **24 LTS**（最低 22.13）和 pnpm **11.25.0**。

```sh
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm install --frozen-lockfile
pnpm dev
```

前端：<http://127.0.0.1:5173>。API：<http://127.0.0.1:8787>。Windows PowerShell 若执行策略阻止 `.ps1`，使用 `pnpm.cmd`。

```sh
pnpm typecheck       # 严格 TypeScript 检查
pnpm test            # 单元测试和真实 HTTP 模拟服务集成测试
pnpm format          # 统一格式
pnpm format:check    # CI 格式检查
pnpm build           # 前端与后端生产构建
pnpm start           # 同一端口提供静态页面和 API
```

生产模式访问 <http://127.0.0.1:8787>。开发前端代理默认固定连接 API 8787；修改开发端口时同时更新 `vite.config.ts`。

## 连接与兼容性

默认支持 **OpenAI Chat Completions 兼容协议**：`GET /models` 和 `POST /chat/completions`。API Key 可为空，适配无需鉴权的本地服务。模型列表不等于可成功推理：embedding、图像或仅支持其他 API 协议的模型会显示实际错误，工具不会按名字偷偷过滤模型。

默认使用 `max_tokens`。服务商或推理模型要求 `max_completion_tokens` 时，在高级配置切换。对于耗时较长的推理模型，可增加超时和 token 上限。本版本不原生实现 Anthropic Messages、Gemini GenerateContent 或 Responses API；这些服务需要提供 Chat Completions 转换入口。

模型请求使用 `stream: true`，兼容标准 SSE，也接受服务商直接返回 JSON 的情况。未支持流式请求的服务可能报错，错误会直接显示。本版本不自动切换协议，也不隐式发起第二次付费请求。

SVG 有效表示响应包含可解析、可安全预览的 SVG 图形，并不是艺术质量、事实正确性或模型智力评分。需要人工比较作品。JSON 报告保留原始模型输出；下载 SVG 使用清理后的内容。

## 部署

复制 `.env.example` 为 `.env` 并按需配置：

| 环境变量                | 默认值      | 用途                                                 |
| ----------------------- | ----------- | ---------------------------------------------------- |
| `HOST`                  | `127.0.0.1` | 监听地址                                             |
| `PORT`                  | `8787`      | 服务端口                                             |
| `APP_ACCESS_TOKEN`      | 空          | 工作区访问口令；监听外部地址时必须至少 16 字符       |
| `UPSTREAM_ALLOWLIST`    | 空          | 逗号分隔的上游主机名白名单，精确匹配，不含协议或端口 |
| `ALLOW_PRIVATE_NETWORK` | `false`     | 显式允许访问内网 / localhost API                     |
| `MAX_CONCURRENT`        | `12`        | 服务端所有用户共享的并发上限，范围 1–64              |

例如访问本机 Ollama 的 OpenAI 兼容接口：

```dotenv
ALLOW_PRIVATE_NETWORK=true
UPSTREAM_ALLOWLIST=localhost,127.0.0.1
```

连接地址填写 `http://localhost:11434/v1`。Docker 容器内的 `localhost` 是容器本身；访问宿主机时根据部署环境选择宿主机地址并显式加入白名单。

### Docker

在 `.env` 中设置自己的 `APP_ACCESS_TOKEN`（至少 16 字符），然后运行：

```sh
docker compose up -d --build
```

访问 <http://127.0.0.1:8787>，在连接设置输入工作区访问口令。容器以非 root 用户运行，默认仅映射宿主机回环端口。

对外部署请通过 HTTPS 反向代理，保留原始 `Host`，关闭 `/api/test` 的响应缓冲，将代理读取超时设为至少 330 秒。例如 Nginx：

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $http_host;
    proxy_buffering off;
    proxy_read_timeout 330s;
}
```

这是单实例、用户主动发起的测试工具。页面刷新或关闭会取消当前网络请求，队列不会在后台持久运行。多用户大规模部署需要在外层增加用户身份、配额与分布式任务队列。本项目不声称未经压测的吞吐指标。

## 可靠性与数据边界

- API Key 和工作区口令仅在前端内存与当前后端请求生命周期存在，不写入日志、IndexedDB、配置文件或导出字段。刷新页面后需要重新填写。
- 后端不记录请求头和请求体。上游错误中的已知密钥会被脱敏。
- 默认拒绝内网、回环、链路本地和特殊 IP；DNS 在实际连接时校验，不跟随上游重定向。可通过配置显式放行可信本地服务。
- 服务端有共享并发信号量、最多 200 个等待请求；模型发现也占用此并发预算。
- 超时覆盖排队、重试等待和生成；取消会中断上游请求并释放槽位。
- 仅对 429 和 5xx、且没有产生文本的请求做指数退避重试，尊重最多 30 秒的 `Retry-After`。401、403、参数错误和中途断流不自动重试。重试仍可能产生服务商费用。
- 单个请求体限制 64 KB、上游响应限制 2 MB、模型列表最多 5000 条。单轮累计输出超过 1600 万字符时取消剩余请求，保护浏览器内存。
- SVG 通过 XML 验证与 DOMPurify 清理，禁止脚本、事件处理器、外链图像、`foreignObject` 和动画，以 `<img>` 加载；不在应用 DOM 内注入模型内容。保留白名单内的常见 SVG 样式属性、简单 CSS 选择器与本地图形引用；外部资源、CSS 导入和复杂样式被移除，预览可能与未清理版本存在差异。
- 历史报告仅保存在当前浏览器、当前来源。切换端口 / 域名会使用不同存储。超出保留上限时删除最旧记录；存储不可用时提示手动导出。

## 项目结构

```text
src/
  benchmarks/   固定题库、确定性评分和经济模式执行器
  components/   弹窗与结果查看器
  hooks/        前端并发调度器
  lib/          API 客户端、SVG 清理、历史存储、演示数据
  App.tsx       工作台视图与交互
  styles.css    响应式设计
server/
  app.ts        HTTP 路由、鉴权、验证、流式转发
  provider.ts   模型发现、SSE 解析、重试
  queue.ts      可取消的全局并发队列
  security.ts   URL 与 DNS 网络策略、密钥脱敏
  index.ts      配置与服务生命周期
shared/         前后端共享类型
tests/          网络策略、队列、SVG、评分、调用预算、导出与 HTTP 集成测试
licenses/       上游基准数据的许可证和数据卡
```

## GitHub / GitLab

已提供 GitHub Actions 工作流 `.github/workflows/verify.yml` 和 GitLab CI 配置 `.gitlab-ci.yml`，推送后执行依赖锁定安装、格式检查、类型检查、测试和生产构建。GitLab 额外保留 7 天构建产物。CI 使用本地模拟服务，不配置真实 API Key，也不调用付费模型。

```sh
git add .
git commit -m "feat: build Pelican Lab model benchmark console"
git branch -M main
git remote add origin <你的 GitLab 仓库地址>
git push -u origin main
```

`.env`、认证配置、私钥、数据库、本地截图与测试脚本、导出报告、依赖目录、缓存与构建产物均已从 Git 和 Docker 构建上下文排除。`.env.example` 只包含通用配置和空密钥字段。不要把真实 API Key 写入源码；测试文件内的凭据都是明确标注的虚构值。不要将包含真实服务地址或模型输出的报告提交到仓库。

## 开源许可

Pelican Lab 的原创应用代码和素材采用 [MIT License](./LICENSE)，版权归 Dante9k 所有。第三方评测数据与依赖保留各自的许可证和署名；数据来源、适用许可和引用说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 及 `licenses/` 目录。

## 参考

- [Simon Willison 的鹈鹕测试](https://simonwillison.net/tags/pelican-riding-a-bicycle/)
- [OpenAI 模型列表协议](https://developers.openai.com/api/reference/resources/models/methods/list)
- [OpenAI Chat Completions 协议](https://developers.openai.com/api/reference/resources/chat)

应用内插画是项目自身的示例 SVG。演示作品不来自对应名称的真实模型。
